"""Backend-only binding to an operator-compiled, service-scoped credential client."""
import json
import re
import os
from pathlib import Path
import selectors
import signal
import stat
import subprocess
import time

class CredentialError(RuntimeError):
    pass

class CredentialStoreClient:
    def __init__(self, executable=None, endpoint=None, socket=None, expected_service=None):
        self.expected_service=expected_service
        self.executable=os.environ.get('AVIATION_CREDENTIAL_CLIENT') if executable is None else executable
        self.endpoint=os.environ.get('AVIATION_CREDENTIAL_ENDPOINT','') if endpoint is None else endpoint
        self.socket=os.environ.get('AVIATION_CREDENTIAL_SOCKET','') if socket is None else socket

    def request(self, request):
        path=Path(self.executable or '')
        try:
            info=path.lstat()
            if not path.is_absolute() or not stat.S_ISREG(info.st_mode) or info.st_mode & 0o022 or info.st_nlink!=1 or info.st_uid not in (0,os.geteuid()):
                raise ValueError()
            payload=json.dumps(request,allow_nan=False,separators=(',',':')).encode('utf8')
            if len(payload)>65536:raise ValueError()
        except (OSError,ValueError,TypeError):
            raise CredentialError('Credential client is not configured or request is invalid.') from None
        process=subprocess.Popen([str(path)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
            start_new_session=True,env={'PATH':os.environ.get('PATH',''),'AVIATION_CREDENTIAL_ENDPOINT':self.endpoint,'AVIATION_CREDENTIAL_SOCKET':self.socket})
        output=bytearray();offset=0;deadline=time.monotonic()+4
        try:
            with selectors.DefaultSelector() as selector:
                os.set_blocking(process.stdin.fileno(),False);os.set_blocking(process.stdout.fileno(),False)
                selector.register(process.stdin,selectors.EVENT_WRITE)
                selector.register(process.stdout,selectors.EVENT_READ)
                while selector.get_map():
                    remaining=deadline-time.monotonic()
                    if remaining<=0:raise CredentialError('Credential service request timed out.')
                    for key,_ in selector.select(remaining):
                        if key.fileobj is process.stdin:
                            try:offset+=os.write(process.stdin.fileno(),payload[offset:offset+8192])
                            except BrokenPipeError:offset=len(payload)
                            if offset==len(payload):selector.unregister(process.stdin);process.stdin.close()
                        else:
                            chunk=os.read(process.stdout.fileno(),8192)
                            if not chunk:selector.unregister(process.stdout);process.stdout.close()
                            else:
                                output.extend(chunk)
                                if len(output)>262144:raise CredentialError('Credential response exceeds limit.')
                code=process.wait(timeout=max(0.01,deadline-time.monotonic()))
                if code!=0:raise CredentialError('Credential revision conflict.' if code==3 else 'Credential service request failed.')
            reply=json.loads(output)
            data=reply.get('data') if isinstance(reply,dict) else None
            if not isinstance(reply,dict) or reply.get('schema')!='aviation/credential-response@1' or not isinstance(data,dict):raise ValueError()
            if self.expected_service and data.get('service')!=self.expected_service:raise ValueError()
            if type(data.get('found')) is not bool or type(data.get('revision')) is not int or not 0<=data['revision']<=9007199254740991 or data.get('error'):raise ValueError()
            if data['found'] and (data['revision']==0 or 'value' not in data):raise ValueError()
            return data
        except (ValueError,KeyError,TypeError,json.JSONDecodeError):
            raise CredentialError('Invalid credential service response.') from None
        except (OSError,subprocess.TimeoutExpired):
            raise CredentialError('Credential service request failed.') from None
        finally:
            if process.poll() is None:
                os.killpg(process.pid,signal.SIGKILL)
            process.wait()
            for pipe in (process.stdin,process.stdout):
                if not pipe.closed:pipe.close()

    def check_in(self):
        value=self.request({'operation':'check-in'}).get('service')
        if not isinstance(value,str) or not value:raise CredentialError('Invalid credential identity.')
        return value
    def get(self,key):return self.request({'operation':'get','key':key})
    def resolve(self,keys):
        if (not isinstance(keys,(list,tuple)) or not 1<=len(keys)<=17
                or any(not isinstance(key,str) or re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,127}',key) is None for key in keys)):
            raise CredentialError('Invalid credential alias group.')
        record=self.request({'operation':'resolve','keys':list(keys)})
        if ((record['revision']>0 and record.get('key') not in keys)
                or (record['revision']==0 and 'key' in record)):
            raise CredentialError('Invalid credential selection.')
        return record
    def put(self,key,value,expected_revision):return self.request({'operation':'put','key':key,'value':value,'expectedRevision':expected_revision})
    def delete(self,key,expected_revision):return self.request({'operation':'delete','key':key,'expectedRevision':expected_revision})
    def keys(self):return self.request({'operation':'keys'}).get('keys',[])
    def entries(self):
        entries=self.request({'operation':'entries'}).get('entries')
        if (not isinstance(entries,list) or len(entries)>512
                or any(not isinstance(entry,dict) or not isinstance(entry.get('key'),str)
                    or re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,127}',entry['key']) is None
                    or type(entry.get('found')) is not bool or type(entry.get('revision')) is not int
                    or not 1<=entry['revision']<=9007199254740991 or 'value' in entry for entry in entries)
                or len({entry['key'] for entry in entries})!=len(entries)):
            raise CredentialError('Invalid credential metadata.')
        return entries
    def get_secret(self,key):
        record=self.get(key)
        if not record['found']:return None
        if not isinstance(record.get('value'),str):raise CredentialError('Credential value must be a string.')
        return record['value']
