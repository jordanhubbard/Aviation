#!/usr/bin/env python3
"""Real private-build, server, SDK, encrypted persistence and container qualification."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import shutil
import signal
import socket
import subprocess
import tempfile
import time
import urllib.request
import uuid

ROOT=Path(__file__).resolve().parents[3]

CLOJURE_PROBE_TIMEOUT=90
CLOJURE_CLEANUP_TIMEOUT=5


def clojure_probe(code, env, phase):
    """Own a no-input process group; retain safe evidence without child values."""
    if phase not in ('get-record', 'aliases-and-metadata'):
        raise ValueError('Invalid Clojure probe phase')
    command=['lein','run','-m','clojure.main','-e',code]
    process=subprocess.Popen(command,cwd=ROOT/'packages/shared-sdk/clojure',env=env,
        stdout=subprocess.PIPE,stderr=subprocess.PIPE,stdin=subprocess.DEVNULL,start_new_session=True)
    cleanup_deadline=None

    def stop_group():
        nonlocal cleanup_deadline
        if cleanup_deadline is not None:return
        cleanup_deadline=time.monotonic()+CLOJURE_CLEANUP_TIMEOUT
        try:
            os.killpg(process.pid,signal.SIGKILL)
        except ProcessLookupError:
            pass

    try:
        try:
            output,diagnostic=process.communicate(timeout=CLOJURE_PROBE_TIMEOUT)
        except subprocess.TimeoutExpired as error:
            stop_group()
            try:
                output,diagnostic=process.communicate(timeout=max(.001,cleanup_deadline-time.monotonic()))
            except subprocess.TimeoutExpired:
                output=error.stdout if isinstance(error.stdout,(str,bytes)) else b''
                diagnostic=error.stderr if isinstance(error.stderr,(str,bytes)) else b''
            observed=False
            for line in output[-262144:].splitlines():
                if len(line)>262144:continue
                try:
                    reply=json.loads(line)
                except (ValueError,UnicodeError,RecursionError):
                    continue
                if (isinstance(reply,dict) and reply.get('schema')=='aviation/credential-response@1'
                        and isinstance(reply.get('data'),dict)
                        and reply['data'].get('service')=='aviation-missions-app'):
                    observed=True
            evidence={'phase':phase,'timeoutSeconds':CLOJURE_PROBE_TIMEOUT,
                      'stdoutLength':len(output),'stderrLength':len(diagnostic),
                      'serviceReplyObserved':observed}
            raise RuntimeError('Clojure credential probe timed out: '+json.dumps(evidence,sort_keys=True)) from None
        return subprocess.CompletedProcess(command,process.returncode,
            stdout=output.decode('utf-8',errors='replace'),stderr=diagnostic.decode('utf-8',errors='replace'))
    finally:
        stop_group()
        try:
            process.wait(timeout=max(.001,cleanup_deadline-time.monotonic()))
        except subprocess.TimeoutExpired:
            raise RuntimeError('Clojure credential probe cleanup failed') from None
        finally:
            for stream in (process.stdout,process.stderr):
                if stream is not None:stream.close()

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--docker',action='store_true');parser.add_argument('--clojure',action='store_true');args=parser.parse_args()
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix='av-cred-int-') as temp:
        temp=Path(temp);(temp/'seed').write_text(os.urandom(32).hex()+'\n');(temp/'seed').chmod(0o600)
        spec=importlib.util.spec_from_file_location('credential_private_build',Path(__file__).with_name('build.py'));builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
        target=('darwin' if platform.system()=='Darwin' else 'linux')+'/'+('arm64' if platform.machine() in ('arm64','aarch64') else 'amd64')
        services=['flight-tracker','flight-planner','aviation-missions-app']
        output=temp/'identities';builder.build(temp/'seed',output,services,target,allow_dirty=True)
        assert (ROOT/'internal/credentialidentity/identity.go').read_text().find('const KeyHex = ""')>=0
        assert not any(p.name.startswith('aviation-private-build-') for p in output.iterdir())
        info=json.loads((output/'build.json').read_text());assert info['development'] and set(info['files'])==set(services+['credential-store','credential-admin'])
        for name,digest in info['files'].items():assert hashlib.sha256((output/name).read_bytes()).hexdigest()==digest
        (temp/'socket').mkdir(mode=0o750);(temp/'socket').chmod(0o750);sock=temp/'socket/store.sock'
        probe=socket.socket();probe.bind(('127.0.0.1',0));port=probe.getsockname()[1];probe.close()
        endpoint='http://127.0.0.1:'+str(port)
        hub=subprocess.Popen([str(output/'credential-store'),'--state-dir',str(temp/'state'),'--listen','127.0.0.1:'+str(port),'--socket',str(sock),'--services-file',str(output/'services.json')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,env={k:v for k,v in os.environ.items() if k!='NOTIFY_SOCKET'})
        def call(service,request,socket_transport=False):
            env={**os.environ,'AVIATION_CREDENTIAL_ENDPOINT':endpoint,'AVIATION_CREDENTIAL_SOCKET':str(sock) if socket_transport else ''}
            p=subprocess.run([str(output/service)],input=json.dumps(request),text=True,capture_output=True,env=env,timeout=5)
            assert p.returncode==0,('helper request failed',service,p.returncode)
            return json.loads(p.stdout)['data']
        image='aviation/credential-fixture:'+uuid.uuid4().hex
        try:
            for _ in range(100):
                try:
                    with urllib.request.urlopen(endpoint+'/health',timeout=.2) as response:assert response.status==200
                    break
                except OSError:
                    if hub.poll() is not None:raise AssertionError('credential server exited')
                    time.sleep(.05)
            else:raise AssertionError('credential server did not start')
            for service in services:assert call(service,{'operation':'check-in'},True)['service']==service
            for service in services:
                data=call('credential-admin',{'operation':'put','namespace':service,'key':'TOKEN','value':'fixture-only-value-'+service,'expectedRevision':0})
                assert data['found'] and data['revision']>0
            env={**{key:value for key,value in os.environ.items() if not key.startswith('AVIATION_E2E_')},'KEYSTORE_PATH':str(temp/'legacy.keystore'),'KEYSTORE_ENCRYPTION_KEY':'disposable-interop-master-key-32-characters','AVIATION_KEYSTORE_BRIDGE':str(ROOT/'packages/keystore/dist/bridge.js'),'AVIATION_APP_ID':'flight-tracker','AVIATION_CREDENTIAL_CLIENT':str(output/'flight-tracker'),'AVIATION_CREDENTIAL_ENDPOINT':endpoint,'AVIATION_CREDENTIAL_SOCKET':str(sock)}
            node="const {CredentialStoreClient}=require('./packages/shared-sdk/dist/credentials');const {createSecretLoader}=require('./packages/keystore/dist');if(new CredentialStoreClient({expectedService:'flight-tracker'}).getSecret('TOKEN')!=='fixture-only-value-flight-tracker'||createSecretLoader('flight-tracker').get('TOKEN')!=='fixture-only-value-flight-tracker')process.exit(1);"
            subprocess.run(['node','-e',node],cwd=ROOT,env=env,check=True,timeout=10)
            python="from aviation.credentials import CredentialStoreClient;from keystore import SecretLoader;assert CredentialStoreClient(expected_service='flight-planner').get_secret('TOKEN')=='fixture-only-value-flight-planner';assert SecretLoader('flight-planner').get('TOKEN')=='fixture-only-value-flight-planner'"
            pyenv={**env,'AVIATION_APP_ID':'flight-planner','AVIATION_CREDENTIAL_CLIENT':str(output/'flight-planner'),'PYTHONPATH':os.pathsep.join([str(ROOT/'packages/shared-sdk/python'),str(ROOT/'packages/keystore/python'),str(ROOT/'packages/aviation-config/python')])}
            subprocess.run(['python3','-c',python],cwd=ROOT,env=pyenv,check=True,timeout=10)
            # Cross-language callers must use the same atomic alias/CAS authority.
            node_authority = """
const assert=require('node:assert/strict');
const {CredentialStoreClient}=require('./packages/shared-sdk/dist/credentials');
const {createSecretLoader}=require('./packages/keystore/dist');
const client=new CredentialStoreClient({expectedService:'flight-tracker'});
const loader=createSecretLoader('provider',{useLegacyStore:false});
process.env.ALIAS='stale-environment';
client.put('ALIAS','first',0);
assert.equal(loader.getWithAliases('token',['ALIAS']),'first');
const alias=client.get('ALIAS');client.put('ALIAS','rotated',alias.revision);
assert.equal(loader.getWithAliases('token',['ALIAS']),'rotated');
loader.set('token','canonical');
assert.equal(loader.getWithAliases('token',['ALIAS']),'canonical');
assert.equal(loader.delete('token'),true);
assert.deepEqual(loader.resolve('token',['ALIAS']),{managed:true});
assert.throws(()=>loader.getWithDefault('token','unsafe-default'));
assert.equal(loader.delete('never-managed'),false);
assert.deepEqual(loader.resolve('never-managed'),{managed:true});
const entries=client.entries();
assert(entries.some(e=>e.key==='provider.token'&&!e.found&&e.revision>0));
assert(entries.every(e=>Object.keys(e).sort().join(',')==='found,key,revision'));
assert(loader.entries().every(e=>!('value' in e)&&!('createdAt' in e)));
"""
            subprocess.run(['node','-e',node_authority],cwd=ROOT,env=env,check=True,timeout=15)
            python_authority = """
from aviation.credentials import CredentialStoreClient
from keystore import SecretLoader, KeystoreError
import os
client=CredentialStoreClient(expected_service='flight-planner')
loader=SecretLoader('provider',keystore_path=os.environ['KEYSTORE_PATH'],bridge_path=os.environ['AVIATION_KEYSTORE_BRIDGE'])
os.environ['ALIAS']='stale-environment'
client.put('ALIAS','first',0)
assert loader.resolve('token',['ALIAS'])=={'managed':True,'value':'first'}
alias=client.get('ALIAS');client.put('ALIAS','rotated',alias['revision'])
assert loader.get('token') is None
assert loader.resolve('token',['ALIAS'])['value']=='rotated'
loader.set('token','canonical')
assert loader.resolve('token',['ALIAS'])['value']=='canonical'
assert loader.delete('token') is True
assert loader.resolve('token',['ALIAS'])=={'managed':True}
try:
    loader.get_with_default('token','unsafe-default')
except KeystoreError:
    pass
else:
    raise AssertionError('revocation used a default')
assert loader.delete('never-managed') is False
assert loader.resolve('never-managed')=={'managed':True}
entries=client.entries()
assert any(e['key']=='provider.token' and not e['found'] and e['revision']>0 for e in entries)
assert all(set(e)=={'key','found','revision'} for e in entries)
assert all('value' not in e and 'createdAt' not in e for e in loader.entries())
"""
            subprocess.run(['python3','-c',python_authority],cwd=ROOT,env=pyenv,check=True,timeout=15)
            if args.clojure:
                cljenv={**env,'AVIATION_APP_ID':'aviation-missions-app','AVIATION_CREDENTIAL_CLIENT':str(output/'aviation-missions-app')}
                code='(require (quote aviation.credentials)) (print (aviation.credentials/get-record "TOKEN"))'
                result=clojure_probe(code,cljenv,'get-record')
                assert result.returncode==0,('clojure binding failed',result.stderr[-1000:])
                assert json.loads(result.stdout)['data']['value']=='fixture-only-value-aviation-missions-app'
                assert json.loads(result.stdout)['data']['service']=='aviation-missions-app'
                code='(require (quote aviation.credentials)) (println (aviation.credentials/resolve-record ["UNKNOWN" "TOKEN"])) (println (aviation.credentials/entries)) (shutdown-agents)'
                result=clojure_probe(code,cljenv,'aliases-and-metadata')
                assert result.returncode==0,('clojure alias binding failed',result.stderr[-1000:])
                resolved,metadata=map(json.loads,filter(str.strip,result.stdout.splitlines()))
                assert resolved['data']['value']=='fixture-only-value-aviation-missions-app'
                entry,=metadata['data']['entries']
                assert set(entry)=={'key','found','revision'} and entry['key']=='TOKEN' and entry['found'] and entry['revision']>0
            if args.docker:
                subprocess.run(['docker','build','--label','aviation.credentials.fixture='+image.split(':')[1],'-t',image,'-'],input='FROM scratch\nCMD ["/client"]\n',text=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True,timeout=60)
                cmd=['docker','run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--user','65534:65534','--group-add',str(os.getgid()),'--mount','type=bind,src='+str(output/'flight-tracker')+',dst=/client,readonly','--mount','type=bind,src='+str(temp/'socket')+',dst=/socket,readonly','--env','AVIATION_CREDENTIAL_SOCKET=/socket/store.sock',image,'/client','check-in']
                result=subprocess.run(cmd,capture_output=True,text=True,timeout=20,check=True)
                assert json.loads(result.stdout)['data']['service']=='flight-tracker'
            # A tombstone prevents a stale environment value from reappearing.
            record=call('flight-tracker',{'operation':'get','key':'TOKEN'})
            call('credential-admin',{'operation':'delete','namespace':'flight-tracker','key':'TOKEN','expectedRevision':record['revision']})
            env['TOKEN']='fixture-stale-environment'
            subprocess.run(['node','-e',"if(require('./packages/keystore/dist').createSecretLoader('flight-tracker').get('TOKEN')!==undefined)process.exit(1)"],cwd=ROOT,env=env,timeout=10,check=True)
            assert b'fixture-only-value' not in (temp/'state/store.enc').read_bytes()
            hub.terminate();hub.wait(timeout=10)
            failed=subprocess.run(['node','-e',"try{require('./packages/keystore/dist').createSecretLoader('flight-tracker').get('TOKEN');process.exitCode=2}catch(e){}"],cwd=ROOT,env=env,timeout=10)
            assert failed.returncode==0
            print(json.dumps({'schema':'aviation/credential-integration@1','compiledIdentities':len(services),'node':True,'python':True,'clojure':args.clojure,'containerNetworkNone':args.docker,'socket':True,'encryptedState':True,'atomicAliases':True,'centralWrites':True,'redactedMetadata':True,'tombstoneRevocation':True,'outageFailsClosed':True,'externalProviderReads':0,'passed':True}))
        finally:
            if hub.poll() is None:hub.terminate();hub.wait(timeout=10)
            if args.docker:subprocess.run(['docker','image','rm',image],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

if __name__=='__main__':main()
