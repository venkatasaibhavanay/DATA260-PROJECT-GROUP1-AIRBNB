"""Generate distinct credentials once and reuse them on bootstrap retries."""
import base64
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import sys
p=Path(sys.argv[1]).absolute()
context=sys.argv[2]
kubectl=['kubectl','--context',context,'-n','staynest']
names=('app-secrets','mysql-secrets','mongo-secrets','redis-secrets','kafka-secrets')
if not p.exists():
    present=subprocess.run(kubectl+['get','secret',*names,'--ignore-not-found','-o','name'],capture_output=True,check=True,text=True)
    if present.stdout.strip():
        raise SystemExit('Kubernetes already contains deployment secrets. Use the original protected file.')
    mysql,root,mongo,madmin,redis,jwt=(secrets.token_hex(32) for _ in range(6))
    values={
        'app-secrets': {'MYSQL_PASSWORD':mysql,'MONGO_ROOT_PASSWORD':mongo,'REDIS_PASSWORD':redis,'JWT_SECRET':jwt},
        'mysql-secrets': {'MYSQL_PASSWORD':mysql,'MYSQL_ROOT_PASSWORD':root},
        'mongo-secrets': {'MONGO_APP_PASSWORD':mongo,'MONGO_INITDB_ROOT_PASSWORD':madmin},
        'redis-secrets': {'REDIS_PASSWORD':redis},
        'kafka-secrets': {'CLUSTER_ID':base64.urlsafe_b64encode(os.urandom(16)).decode().rstrip('=')},
    }
    with os.fdopen(os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w') as f:json.dump(values,f)
if p.is_symlink() or stat.S_IMODE(p.stat().st_mode)&0o077:
    raise SystemExit('The existing secrets file must be a private regular file.')
values=json.loads(p.read_text())
assert sorted(values)==sorted(names)
for name in names:
    item={'apiVersion':'v1','kind':'Secret','metadata':{'name':name,'namespace':'staynest'},
          'type':'Opaque','data':{k:base64.b64encode(v.encode()).decode() for k,v in values[name].items()}}
    existing=subprocess.run(kubectl+['get','secret',name,'--ignore-not-found','-o','json'],capture_output=True,check=True,text=True)
    if existing.stdout.strip():
        if json.loads(existing.stdout)['data']!=item['data']:
            raise SystemExit(f'{name} differs from the local bootstrap file')
    else:
        created=subprocess.run(kubectl+['create','-f','-'],input=json.dumps(item),text=True,capture_output=True)
        if created.returncode:
            raise SystemExit(f'Could not create {name}; inspect Kubernetes authorization.')
    print(f'{name} configured')
