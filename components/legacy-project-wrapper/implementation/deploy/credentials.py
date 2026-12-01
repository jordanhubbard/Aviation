#!/usr/bin/env python3
"""Provision private local credential binaries using existing SSH deploy authority."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import tempfile
import uuid

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
HOST_SCRIPT=HERE/'credential-host.py'

def remote(host,arguments,*,capture=False):
    command=['ssh',host,shlex.join(['sudo','-n','python3','-',*arguments])]
    return subprocess.run(command,input=HOST_SCRIPT.read_bytes(),check=True,stdout=subprocess.PIPE if capture else None)

def provision(host,output):
    if not re.fullmatch(r'[A-Za-z0-9_.@-]+',host) or host.startswith('-'):raise ValueError('Invalid SSH host')
    if subprocess.check_output(['git','status','--porcelain'],cwd=ROOT):raise ValueError('Provision from a clean committed checkout')
    revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    services=sorted(app['name'] for app in json.loads((HERE/'apps.json').read_text())['apps'])
    uid=int(subprocess.check_output(['ssh',host,'id','-u'],text=True).strip())
    # SSH stdout containing seed material is captured, never forwarded to logs.
    seed=remote(host,['provision','--services-json',json.dumps(services,separators=(',',':')),'--uid',str(uid)],capture=True).stdout
    spec=importlib.util.spec_from_file_location('private_credential_build',ROOT/'packages/shared-sdk/credentials/build.py')
    builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix='aviation-seed-input-') as temp:
        secret=Path(temp)/'seed';secret.write_bytes(seed);secret.chmod(0o600)
        builder.build(secret,output,services,'linux/amd64')
    stage='/tmp/avcred-'+uuid.uuid4().hex
    subprocess.run(['ssh',host,'mkdir','-m','700',stage],check=True)
    try:
        files=[str(path) for path in Path(output).iterdir() if path.is_file()]
        subprocess.run(['scp',*files,host+':'+stage+'/'],check=True,stdout=subprocess.DEVNULL)
        remote(host,['install','--stage',stage,'--revision',revision])
        remote(host,['activate'])
    finally:
        # The stage is generated and owned by this invocation; contains private binaries.
        subprocess.run(['ssh',host,'rm','-rf','--',stage],check=True)
    print(json.dumps({'schema':'aviation/credential-provision@1','revision':revision,'clients':len(services),'provisioned':True,'consumerDeploymentRequired':True}))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--ssh-host',required=True);parser.add_argument('--output',required=True);a=parser.parse_args()
    try:provision(a.ssh_host,a.output)
    except Exception as error:
        raise SystemExit(str(error) if isinstance(error,ValueError) else 'Credential provisioning failed; private operator state retained') from None
