#!/usr/bin/env python3
"""Build private deployment identities without secret argv, source or shared cache."""
import argparse
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[3]

def build(secret_file, output, services, platform, allow_dirty=False):
    secret_file = Path(secret_file).absolute()
    output = Path(output).absolute()
    source_root=Path(subprocess.check_output(["git","rev-parse","--show-toplevel"],cwd=ROOT,text=True).strip())
    if secret_file.resolve().is_relative_to(source_root) or output.resolve().is_relative_to(source_root):
        raise ValueError('Identity input/output must be outside the source tree')
    if not allow_dirty and subprocess.check_output(['git','status','--porcelain'],cwd=ROOT):
        raise ValueError('Production identity builds require a clean committed checkout')
    parent=secret_file.parent.lstat()
    if not stat.S_ISDIR(parent.st_mode) or parent.st_uid!=os.geteuid() or stat.S_IMODE(parent.st_mode)!=0o700:
        raise ValueError('Identity input needs an owner-only directory')
    fd=os.open(secret_file,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    try:
        info=os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid() or info.st_nlink!=1 or stat.S_IMODE(info.st_mode)!=0o600 or info.st_size not in (64,65,66):
            raise ValueError('Identity input is not an owner-only regular file')
        seed_text=os.read(fd,128).strip()
    finally:os.close(fd)
    if not re.fullmatch(b'[a-f0-9]{64}',seed_text):raise ValueError('Identity input must contain 32 random bytes as lowercase hex')
    seed=bytes.fromhex(seed_text.decode('ascii'))
    if any(not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}',s) or s.startswith('credential-') for s in services):
        raise ValueError('Invalid service identity')
    goos,goarch=platform.split('/')
    if goos not in ('linux','darwin','freebsd') or goarch not in ('amd64','arm64'):raise ValueError('Unsupported deployment platform')
    output.mkdir(mode=0o700,parents=False,exist_ok=False)
    identity_path=ROOT/'internal/credentialidentity/identity.go'
    with tempfile.TemporaryDirectory(prefix='aviation-private-build-',dir=output) as private:
        private=Path(private);private.chmod(0o700)
        env={**os.environ,'GOCACHE':str(private/'cache'),'GOOS':goos,'GOARCH':goarch,'CGO_ENABLED':'0','GOFLAGS':'','GOWORK':'off','GOENV':'off'}
        for service in ['credential-store','credential-admin',*sorted(set(services))]:
            key=seed if service=='credential-store' else hmac.new(seed,b'aviation-credentials/identity/v1\n'+service.encode(),hashlib.sha256).digest()
            generated=private/'identity.go'
            generated.write_text('package credentialidentity\nconst Service = '+json.dumps(service)+'\nconst KeyHex = '+json.dumps(key.hex())+'\n')
            generated.chmod(0o600)
            overlay=private/'overlay.json';overlay.write_text(json.dumps({'Replace':{str(identity_path):str(generated)}}));overlay.chmod(0o600)
            package='./cmd/aviation-credentials' if service=='credential-store' else './cmd/aviation-credential-client'
            target=output/service
            result=subprocess.run(['go','build','-trimpath','-buildvcs=false','-ldflags=-s -w','-overlay',str(overlay),'-o',str(target),package],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            if result.returncode:
                raise RuntimeError('Private credential build failed for '+service)
            target.chmod(0o750)
    (output/'services.json').write_text(json.dumps(sorted(set(services)))+'\n');(output/'services.json').chmod(0o600)
    (output/'build.json').write_text(json.dumps({'schema':'aviation/credential-build@1','platform':platform,'services':sorted(set(services)),'development':allow_dirty,'files':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in output.iterdir() if p.is_file() and p.name not in ('services.json','build.json')},'revision':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()})+'\n');(output/'build.json').chmod(0o600)
    return {'services':len(set(services)),'platform':platform,'output':str(output)}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--secret-file',required=True)
    parser.add_argument('--output',required=True)
    parser.add_argument('--services-file',default=str(ROOT/'deploy/apps.json'))
    parser.add_argument('--service',action='append')
    parser.add_argument('--platform',default='linux/amd64')
    parser.add_argument('--allow-dirty',action='store_true',help='isolated development qualification only')
    args=parser.parse_args()
    manifest=json.loads(Path(args.services_file).read_text())
    services=args.service or ([x['name'] for x in manifest['apps']] if isinstance(manifest,dict) else manifest)
    print(json.dumps(build(args.secret_file,args.output,services,args.platform,args.allow_dirty)))
if __name__=='__main__':
    try:main()
    except Exception as error:
        # Never dump compiler output, seed material, generated source or environment.
        raise SystemExit(str(error) if isinstance(error,(ValueError,RuntimeError)) else 'Private credential build failed') from None
