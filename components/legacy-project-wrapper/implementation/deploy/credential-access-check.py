"""Read non-secret local credential enrollment metadata for one service."""
import json,os,re,stat,sys
from pathlib import Path
try:
    service=sys.argv[1]
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}',service):raise ValueError()
    path=Path('/etc/aviation/credential-clients.json')
    if not path.exists():print('null');raise SystemExit(0)
    info=path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid!=0 or stat.S_IMODE(info.st_mode)!=0o644 or info.st_nlink!=1:raise ValueError()
    profile=json.loads(path.read_text())
    if profile.get('schema')!='aviation/credential-enrollment@1':raise ValueError()
    client=profile['clients'][service]
    directory='/usr/local/lib/aviation/credentials/clients/'+service
    if client['directory']!=directory or type(client['group']) is not int or type(profile['socketGroup']) is not int or type(profile['uid']) is not int:raise ValueError()
    if any(not 0<=x<2147483647 for x in (client['group'],profile['socketGroup'],profile['uid'])):raise ValueError()
    for item,mode in ((Path(directory),0o750),(Path(directory)/'client',0o750)):
        info=item.lstat()
        if info.st_uid!=0 or info.st_gid!=client['group'] or stat.S_IMODE(info.st_mode)!=mode or (item.name=='client' and not stat.S_ISREG(info.st_mode)):raise ValueError()
    print(json.dumps({'directory':directory,'group':client['group'],'socketGroup':profile['socketGroup'],'uid':profile['uid']}))
except (KeyError,ValueError,OSError,IndexError):
    raise SystemExit('Local credential enrollment is invalid or inaccessible.') from None
