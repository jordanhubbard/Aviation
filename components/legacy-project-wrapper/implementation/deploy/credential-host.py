#!/usr/bin/env python3
"""Root-only local provisioning; never print credential values except private seed export."""
import argparse
import grp
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import stat
import subprocess
import tempfile
import time

BASE=Path('/usr/local/lib/aviation/credentials')
CONFIG=Path('/etc/aviation/credentials')
SOCKET='/run/aviation-credentials/store.sock'
ACCOUNT='aviation-credential-store'
SOCKET_GROUP='aviation-credential-clients'
UNIT=Path('/etc/systemd/system/aviation-credentials.service')
IDENTIFIER=re.compile(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,127}')

def group(name):
    try:return grp.getgrnam(name).gr_gid
    except KeyError:
        subprocess.run(['groupadd','--system',name],check=True)
        return grp.getgrnam(name).gr_gid

def mkdir(path,mode,uid=0,gid=0):
    path=Path(path)
    if path.is_symlink():raise ValueError('Unsafe credential directory')
    path.mkdir(parents=True,exist_ok=True)
    info=path.stat()
    if info.st_uid not in (0,uid) or not path.is_dir():raise ValueError('Unsafe credential directory ownership')
    os.chown(path,uid,gid);path.chmod(mode)

def private_read(path,uid=0,max_bytes=4096):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    try:
        info=os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=uid or info.st_nlink!=1 or stat.S_IMODE(info.st_mode)!=0o600 or info.st_size>max_bytes:raise ValueError('Unsafe private credential file')
        return os.read(fd,max_bytes+1)
    finally:os.close(fd)

def atomic_file(path,data,mode,uid=0,gid=0):
    path=Path(path)
    fd,tmp=tempfile.mkstemp(prefix='.credential-',dir=path.parent)
    try:
        os.fchmod(fd,mode);os.fchown(fd,uid,gid)
        with os.fdopen(fd,'wb') as f:f.write(data);f.flush();os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)

def provision(services,uid):
    private_group=group(ACCOUNT);socket_group=group(SOCKET_GROUP)
    try:account=pwd.getpwnam(ACCOUNT)
    except KeyError:
        subprocess.run(['useradd','--system','--no-create-home','--gid',str(private_group),'--home-dir','/var/lib/aviation-credentials','--shell','/usr/sbin/nologin',ACCOUNT],check=True)
        account=pwd.getpwnam(ACCOUNT)
    if account.pw_dir!='/var/lib/aviation-credentials' or account.pw_uid==0:raise ValueError('Unexpected credential service account')
    mkdir(CONFIG,0o700)
    seed=CONFIG/'build-seed'
    if not seed.exists():
        fd=os.open(seed,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,'wb') as f:f.write(os.urandom(32).hex().encode()+b'\n');f.flush();os.fsync(f.fileno())
    material=private_read(seed)
    if not re.fullmatch(b'[a-f0-9]{64}\n?',material):raise ValueError('Invalid build identity seed')
    clients={}
    for service in services:
        if not IDENTIFIER.fullmatch(service) or service.startswith('credential-'):raise ValueError('Invalid service identity')
        name='avcred-'+service[:16]+'-'+hashlib.sha256(service.encode()).hexdigest()[:6]
        clients[service]={'directory':str(BASE/'clients'/service),'group':group(name)}
    profile={'schema':'aviation/credential-enrollment@1','uid':uid,'socketGroup':socket_group,'clients':clients}
    atomic_file(CONFIG/'pending-clients.json',json.dumps(profile).encode(),0o600)
    return material

def install(stage,revision):
    stage=Path(stage)
    if not str(stage).startswith('/tmp/avcred-') or stage.is_symlink() or stat.S_IMODE(stage.stat().st_mode)!=0o700:raise ValueError('Unsafe staging directory')
    meta=json.loads((stage/'build.json').read_text())
    profile=json.loads(private_read(CONFIG/'pending-clients.json'))
    services=sorted(profile['clients'])
    if meta['schema']!='aviation/credential-build@1' or meta['development'] or meta['revision']!=revision or meta['platform']!='linux/amd64' or meta['services']!=services:raise ValueError('Credential build identity mismatch')
    if set(meta['files'])!=set(services+['credential-admin','credential-store']):raise ValueError('Incomplete credential build')
    for name,digest in meta['files'].items():
        f=stage/name;info=f.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink!=1 or info.st_size>20000000 or hashlib.sha256(f.read_bytes()).hexdigest()!=digest:raise ValueError('Credential build artifact mismatch')
    account=pwd.getpwnam(ACCOUNT);private_group=grp.getgrnam(ACCOUNT).gr_gid
    mkdir(BASE,0o711);mkdir(BASE/'server',0o750,0,private_group);mkdir(BASE/'admin',0o700)
    mkdir(BASE/'clients',0o711)
    backup=Path('/var/lib/aviation-credential-deploy')/('backup-'+str(time.time_ns()));mkdir(backup,0o700)
    destinations={BASE/'server/credential-store':(stage/'credential-store',0o750,private_group),BASE/'admin/client':(stage/'credential-admin',0o700,0)}
    for service,client in profile['clients'].items():
        mkdir(client['directory'],0o750,0,client['group']);destinations[Path(client['directory'])/'client']=(stage/service,0o750,client['group'])
    unit='''[Unit]
Description=Aviation local credential service
After=network.target

[Service]
Type=notify
NotifyAccess=main
TimeoutStartSec=15
User=aviation-credential-store
Group=aviation-credential-clients
SupplementaryGroups=aviation-credential-store
StateDirectory=aviation-credentials
StateDirectoryMode=0700
RuntimeDirectory=aviation-credentials
RuntimeDirectoryMode=2750
RuntimeDirectoryPreserve=yes
ExecStart=/usr/local/lib/aviation/credentials/server/credential-store --state-dir /var/lib/aviation-credentials/state --listen 127.0.0.1:18778 --socket /run/aviation-credentials/store.sock --services-file /usr/local/lib/aviation/credentials/server/services.json
Restart=on-failure
RestartSec=2
UMask=0077
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ProtectProc=invisible
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
IPAddressDeny=any
IPAddressAllow=localhost
MemoryMax=192M
TasksMax=64
LimitCORE=0

[Install]
WantedBy=multi-user.target
'''
    active_consumers=[]
    for service in services:
        unit_name='kmlab' if service=='flight-track-analyzer' else 'aviation-'+service
        if subprocess.run(['systemctl','is-active','--quiet',unit_name]).returncode==0:
            active_consumers.append(unit_name)
    previous={}
    for i,path in enumerate([*destinations,BASE/'server/services.json',UNIT]):
        if path.exists():
            info=path.stat();saved=backup/str(i);shutil.copyfile(path,saved);saved.chmod(0o600);previous[path]=(saved,stat.S_IMODE(info.st_mode),info.st_uid,info.st_gid)
        else:previous[path]=None
    try:
        subprocess.run(['systemctl','stop','aviation-credentials.service'],check=False,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        for dest,(source,mode,gid) in destinations.items():atomic_file(dest,source.read_bytes(),mode,0,gid)
        atomic_file(BASE/'server/services.json',json.dumps(services).encode(),0o640,0,private_group)
        atomic_file(UNIT,unit.encode(),0o644)
        subprocess.run(['systemd-analyze','verify',str(UNIT)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        subprocess.run(['systemctl','daemon-reload'],check=True)
        subprocess.run(['systemctl','enable','--now','aviation-credentials.service'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        for _ in range(40):
            try:invoke({'operation':'check-in'});break
            except RuntimeError:time.sleep(.1)
        else:raise RuntimeError('Credential service did not authenticate')
        verify_client_access(profile)
    except BaseException:
        subprocess.run(['systemctl','stop','aviation-credentials.service'],check=False,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        for path,old in previous.items():
            if old:atomic_file(path,old[0].read_bytes(),old[1],old[2],old[3])
            elif path.exists():path.unlink()
        subprocess.run(['systemctl','daemon-reload'],check=True)
        if previous[UNIT]:subprocess.run(['systemctl','start','aviation-credentials.service'],check=False)
        if active_consumers:subprocess.run(['systemctl','start',*active_consumers],check=False)
        raise
    if active_consumers:subprocess.run(['systemctl','start',*active_consumers],check=True)
    return {'installed':True,'revision':revision,'backup':str(backup),'clients':len(services)}

def verify_client_access(profile):
    """Check real IPC as an ordinary client, without root's DAC override.

    systemd applies RuntimeDirectory ownership for each Exec command. The daemon's
    primary group must therefore be the socket group; ExecStartPre chgrp is lost.
    Private state stays mode 0700/0600, and the server binary uses a separate group.
    """
    service=sorted(profile['clients'])[0]
    client=profile['clients'][service]
    account=pwd.getpwnam('nobody')
    if account.pw_uid==0:raise RuntimeError('Credential readiness requires an unprivileged account')
    def client_identity():
        os.setgroups([profile['socketGroup'],client['group']])
        os.setgid(account.pw_gid)
        os.setuid(account.pw_uid)
    result=subprocess.run([client['directory']+'/client','check-in'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=5,
                          env={'AVIATION_CREDENTIAL_SOCKET':SOCKET},preexec_fn=client_identity)
    try:
        reply=json.loads(result.stdout)
        if result.returncode or reply['schema']!='aviation/credential-response@1' or reply['data']['service']!=service:
            raise ValueError()
    except (ValueError,KeyError,TypeError):
        raise RuntimeError('Ordinary credential client could not authenticate') from None

def invoke(request):
    result=subprocess.run([str(BASE/'admin/client')],input=json.dumps(request).encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=5,env={'AVIATION_CREDENTIAL_SOCKET':SOCKET})
    if result.returncode:raise RuntimeError('Credential administration request failed')
    reply=json.loads(result.stdout)
    if reply['schema']!='aviation/credential-response@1' or reply['data']['service']!='credential-admin':raise RuntimeError('Credential administration identity mismatch')
    return reply['data']

def migrate_and_activate():
    profile=json.loads(private_read(CONFIG/'pending-clients.json'));counts={'created':0,'preserved':0,'revoked':0}
    def put(service,key,value):
        record=invoke({'operation':'get','namespace':service,'key':key})
        if record['found']:
            # Existing central values are authoritative, including subsequent rotations.
            counts['preserved']+=1;return
        if record['revision']>0:counts['revoked']+=1;return
        invoke({'operation':'put','namespace':service,'key':key,'value':value,'expectedRevision':0});counts['created']+=1
    for service in profile['clients']:
        envfile=Path('/etc/aviation')/(service+'.env')
        if not envfile.exists():continue
        for line in private_read(envfile,max_bytes=262144).decode().splitlines():
            if not line or line.startswith('#') or '=' not in line:continue
            key,value=line.split('=',1)
            if key=='AVIATION_TRACKING_AEROAPI_KEY' or not IDENTIFIER.fullmatch(key):continue
            if value and re.search(r'(?:API_KEY|TOKEN|SECRET|PASSWORD|BEARER)$',key):put(service,key,value)
    home=Path(pwd.getpwuid(profile['uid']).pw_dir);keyfile=home/'.config/aviation/aero_key.txt'
    if keyfile.exists():
        value=private_read(keyfile,uid=profile['uid']).decode().rstrip('\r\n')
        if not re.fullmatch(r'[!-~]{1,4096}',value):raise ValueError('Invalid existing AeroAPI credential')
        put('flight-tracker','AEROAPI_KEY',value)
    for key in ('AEROAPI_KEY','AVIATION_TRACKING_BEARER'):
        record=invoke({'operation':'get','namespace':'flight-tracker','key':key})
        if not record['found'] or not isinstance(record.get('value'),str):raise RuntimeError('Flight Tracker credentials are not provisioned')
    atomic_file('/etc/aviation/credential-clients.json',json.dumps(profile).encode(),0o644)
    native=profile['clients'].get('flight-track-analyzer')
    if native:
        drop=Path('/etc/systemd/system/kmlab.service.d');mkdir(drop,0o755)
        content='[Unit]\nWants=aviation-credentials.service\nAfter=aviation-credentials.service\n[Service]\nSupplementaryGroups='+str(profile['socketGroup'])+' '+str(native['group'])+'\nEnvironment=AVIATION_APP_ID=flight-track-analyzer\nEnvironment=AVIATION_CREDENTIAL_CLIENT='+native['directory']+'/client\nEnvironment=AVIATION_CREDENTIAL_SOCKET='+SOCKET+'\n'
        atomic_file(drop/'credentials.conf',content.encode(),0o644)
    subprocess.run(['systemctl','daemon-reload'],check=True)
    return {'activated':True,'clients':len(profile['clients']),'migration':counts}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('operation',choices=['provision','install','activate']);parser.add_argument('--services-json');parser.add_argument('--uid',type=int);parser.add_argument('--stage');parser.add_argument('--revision');a=parser.parse_args()
    if os.geteuid()!=0:raise SystemExit('Credential provisioning requires local deployment authority')
    try:
        if a.operation=='provision':
            seed=provision(json.loads(a.services_json),a.uid)
            # Caller MUST capture this private SSH stdout; it is never a tool/log output.
            os.write(1,seed)
        elif a.operation=='install':print(json.dumps(install(a.stage,a.revision)))
        else:print(json.dumps(migrate_and_activate()))
    except Exception:
        raise SystemExit('Local credential provisioning failed; existing state is retained') from None
