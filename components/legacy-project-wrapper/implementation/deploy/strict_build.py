#!/usr/bin/env python3
"""Build the whole retained graph in isolated owned source copies; never deploy."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import uuid
import subprocess
import sys
import tarfile
import tempfile
import time

# Direct-script invocation also works with Python's isolated mode.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_graph as graph

SCHEMA = 'aviation/strict-build@1'
EXCLUDED = {'.git', '.github', 'node_modules', '_build', 'dist', 'dist-esm',
            'build', 'target', '.vite', '.venv', 'venv', '__pycache__',
            '.pytest_cache', '.mypy_cache', 'coverage', '.coverage', '.keystore'}
SECRET_NAMES = {'aero_key.txt', 'credentials', 'credentials.json', 'settings.xml',
                '.pypirc', '.netrc', 'id_rsa', 'id_ed25519'}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_json(path: Path, value: object) -> None:
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(json.dumps(value, indent=2) + '\n')
    temporary.replace(path)


def inventory(root: Path) -> dict:
    """Bounded source selection, shared by snapshot and later drift observation."""
    root = root.resolve()
    result = {}
    total = 0
    for current, directories, names in os.walk(root, followlinks=False):
        directories[:] = sorted(d for d in directories if d not in EXCLUDED)
        for name in directories + names:
            graph.require(not (Path(current) / name).is_symlink(), 'source_link', name)
        for name in sorted(names):
            path = Path(current) / name
            if name in EXCLUDED or name.endswith(('.pyc', '.pyo', '.tsbuildinfo', '.log')):
                continue
            if name == '.npmrc':
                directives = {line.strip() for line in path.read_text().splitlines() if line.strip() and not line.lstrip().startswith('#')}
                graph.require(directives <= {'trust-lockfile=true', 'prefer-offline=true'},
                              'source_private_data', 'unapproved project npm configuration')
            graph.require(name not in SECRET_NAMES and (not name.startswith('.env') or
                          name in {'.env.example', '.env.sample', '.env.template'}) and
                          not name.endswith(('.db', '.sqlite', '.sqlite3', '.pem', '.key')),
                          'source_private_data', path.relative_to(root).as_posix())
            graph.require(path.is_file(), 'source_special_file', str(path))
            size = path.stat().st_size
            graph.require(size <= 128 * 1024 * 1024, 'source_file_bound', str(path))
            total += size
            graph.require(len(result) < 100000 and total <= 2 * 1024**3,
                          'source_bound', 'source selection exceeds bound')
            data = path.read_bytes()
            graph.require(not data.startswith(b'version https://git-lfs.github.com/spec/v1\n'),
                          'source_lfs_pointer', str(path))
            result[path.relative_to(root).as_posix()] = dict(bytes=len(data), sha256=digest(data),
                                                           executable=bool(path.stat().st_mode & 0o111))
    graph.require(result, 'source_empty', str(root))
    return result


def copy_source(root: Path, destination: Path, records: dict) -> None:
    destination.mkdir(mode=0o700)
    for relative, record in records.items():
        data = (root / relative).read_bytes()
        graph.require(digest(data) == record['sha256'], 'source_drift', relative)
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        target.chmod(0o755 if record['executable'] else 0o644)
    # Container COPY preserves directory modes. Normalize staged descendants
    # so unprivileged image users can traverse them, keeping the enclosing tree private.
    for current, directories, _ in os.walk(destination):
        for directory in directories:
            (Path(current) / directory).chmod(0o755)
    graph.require(inventory(destination) == records, 'source_drift', 'snapshot mismatch')


def verify_selected(root: Path, records: dict) -> None:
    root = root.resolve()
    # Generated files may be added; every admitted source file must remain exact.
    for relative, record in records.items():
        path = root / relative
        graph.require(path.is_file() and not path.is_symlink() and
                      path.resolve().is_relative_to(root) and
                      digest(path.read_bytes()) == record['sha256'], 'source_drift', relative)


def witnesses(root: Path, paths: list[Path], *, allow_empty: bool = False) -> list[dict]:
    root = root.resolve()
    result = {}
    for path in paths:
        graph.require(path.exists() and not path.is_symlink() and
                      path.resolve().is_relative_to(root), 'output_missing', str(path))
        files = [path] if path.is_file() else list(path.rglob('*'))
        before = len(result)
        for child in files:
            graph.require(not child.is_symlink() and child.resolve().is_relative_to(root),
                          'output_boundary', str(child))
            if child.is_file():
                data = child.read_bytes()
                graph.require(allow_empty or len(data) > 0, 'output_empty', str(child))
                result[child.resolve().relative_to(root).as_posix()] = dict(bytes=len(data), sha256=digest(data))
        graph.require(len(result) > before or path.is_file(), 'output_missing', str(path))
        graph.require(len(result) <= 100000, 'output_bound', 'too many output files')
    graph.require(result and any(item['bytes'] > 0 for item in result.values()), 'output_missing', 'no nonempty product witnesses')
    return [dict(path=path, **record) for path, record in sorted(result.items())]


class Builder:
    def __init__(self, root: Path, output: Path, cache: Path, revision: str):
        self.root, self.output, self.cache, self.revision = root.resolve(), output.resolve(), cache.resolve(), revision
        self.report = dict(schema=SCHEMA, complete=False, state='preflight',
                           nativeComponentAcceptance=False, deployedAcceptance=False,
                           releaseAcceptance=False, revisionLabel=revision, products=[], commands=[])
        self.reserved = False
        self.env = {}
        self.work = output / 'workspace'
        self.context = output / 'image-source'

    def record(self) -> None:
        write_json(self.output / 'report.json', self.report)

    def run(self, args: list[str], cwd: Path, *, extra: dict | None = None,
            timeout: int = 3600) -> str:
        number = len(self.report['commands'])
        log = self.output / ('command-%03d.log' % number)
        item = dict(argv=args, cwd=str(cwd), log=log.name, started=time.time(), exitCode=None)
        self.report['commands'].append(item)
        self.record()
        with log.open('w') as stream:
            try:
                process = subprocess.Popen(args, cwd=cwd, env={**self.env, **(extra or {})},
                                           stdin=subprocess.DEVNULL, stdout=stream,
                                           stderr=subprocess.STDOUT, start_new_session=True)
                try:
                    item['exitCode'] = process.wait(timeout=timeout)
                except subprocess.TimeoutExpired:
                    item['timedOut'] = True
                    signal_errors = []
                    try:
                        os.killpg(process.pid, signal.SIGTERM)
                    except ProcessLookupError:
                        pass
                    except OSError as error:
                        signal_errors.append(dict(signal='TERM',errno=error.errno))
                    # Keep the leader PID reserved until the final group signal.
                    # Reaping an exited launcher first could leave its children
                    # alive and let its numeric process-group ID be reused.
                    if hasattr(os, 'waitid') and hasattr(os, 'WNOWAIT'):
                        deadline = time.monotonic() + 5
                        while time.monotonic() < deadline:
                            if os.waitid(os.P_PID, process.pid,
                                         os.WEXITED | os.WNOHANG | os.WNOWAIT) is not None:
                                break
                            time.sleep(.02)
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    except OSError as error:
                        signal_errors.append(dict(signal='KILL',errno=error.errno))
                    if signal_errors:
                        item['settlementErrors'] = signal_errors
                    process.wait(timeout=5)
                    item['exitCode'] = process.returncode
                    if signal_errors:
                        raise graph.Refused('producer_settlement_incomplete',log.name)
                    raise
            except subprocess.TimeoutExpired:
                item['timedOut'] = True
                raise graph.Refused('producer_timeout', log.name)
            finally:
                item['finished'] = time.time()
                self.record()
        graph.require(item['exitCode'] == 0, 'producer_failed', log.name)
        return log.read_text()

    def prepare(self) -> dict:
        graph.require(not self.output.exists() and not self.output.is_symlink(),
                      'output_collision', str(self.output))
        graph.require(not self.output.is_relative_to(self.root) and
                      not self.cache.is_relative_to(self.root),
                      'output_boundary', 'reports/cache must be outside input source')
        self.output.mkdir(parents=True, mode=0o700)
        self.reserved = True
        self.cache.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.record()
        for tool in ('node', 'pnpm', 'docker', 'go', 'make', 'python3', 'java', 'lein', 'git'):
            graph.require(shutil.which(tool), 'tool_missing', tool)
        graph.require(platform.system() == 'Linux' and platform.machine() in {'x86_64', 'amd64'},
                      'target_unsupported', 'native Linux amd64 qualification required')
        graph.require(os.environ.get('DOCKER_HOST', 'unix:///var/run/docker.sock') ==
                      'unix:///var/run/docker.sock', 'engine_boundary', 'local default socket required')
        home = self.cache / 'home'
        home.mkdir(exist_ok=True, mode=0o700)
        docker = self.output / 'docker-config'
        docker.mkdir(mode=0o700)
        write_json(docker / 'config.json', {'auths': {}})
        scratch = self.scratch_directory()
        self.env = dict(PATH=os.environ['PATH'], HOME=str(home), CI='true', LANG='C.UTF-8',
                        TMPDIR=str(scratch), XDG_CONFIG_HOME=str(home/'.config'),
                        XDG_CACHE_HOME=str(self.cache/'xdg-cache'),
                        DOCKER_CONFIG=str(docker), DOCKER_HOST='unix:///var/run/docker.sock',
                        DOCKER_BUILDKIT='1', PNPM_HOME=str(self.cache/'pnpm'),
                        npm_config_store_dir=str(self.cache/'pnpm-store'),
                        GOCACHE=str(self.cache/'go-build'), GOMODCACHE=str(self.cache/'go-mod'),
                        GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull,
                        PIP_CACHE_DIR=str(self.cache/'pip'), PYTHONDONTWRITEBYTECODE='1',
                        KEYSTORE_PATH=str(self.output/'unconfigured.keystore'),
                        KEYSTORE_ENCRYPTION_KEY='synthetic-strict-build-master-key-32-characters')
        records = inventory(self.root)
        identity = 'sha256:' + digest(json.dumps(records, sort_keys=True, separators=(',', ':')).encode())
        self.report.update(sourceIdentity=identity, sourceSelection=records,
                           sourceCustody='sequential selected-file observations',
                           worker=dict(system=platform.system(), machine=platform.machine()))
        copy_source(self.root, self.context, records)
        copy_source(self.context, self.work, records)
        (self.work/'_build').mkdir()
        selected = graph.plan(self.work)
        self.report['graph'] = selected
        self.record()
        actual = self.run(['pnpm', '--version'], self.work).strip()
        graph.require('pnpm@' + actual == selected['packageManager'],
                      'package_manager_mismatch', actual)
        for args in (['node','--version'], ['python3','--version'], ['go','version'], ['java','-version'], ['lein','version']):
            self.run(args, self.work, timeout=120)
        engine = json.loads(self.run(['docker','info','--format','{{json .}}'], self.work, timeout=60))
        graph.require(engine.get('Architecture') in {'x86_64','amd64'} and
                      engine.get('OSType') == 'linux', 'engine_target', 'Linux amd64 engine required')
        self.report['engine'] = {k:engine.get(k) for k in ('ID','ServerVersion','Architecture','OSType')}
        self.seed_git()
        self.run(['pnpm','install','--frozen-lockfile','--store-dir',str(self.cache/'pnpm-store')], self.work)
        self.report['state'] = 'building'
        self.record()
        return selected

    def scratch_directory(self) -> Path:
        # Native consumer fixtures create Unix sockets below TMPDIR. Keep the
        # owned parent short while retaining its path and contents as evidence.
        scratch = Path(tempfile.mkdtemp(prefix='avbuild-',dir='/var/tmp'))
        self.report['scratch'] = dict(path=str(scratch),owned=True,retained=True,
                                      freeBytes=shutil.disk_usage(scratch).free)
        self.record()
        graph.require(self.report['scratch']['freeBytes'] >= 4 * 1024**3,
                      'scratch_pressure','at least 4 GiB scratch headroom required')
        return scratch

    def seed_git(self) -> None:
        # Native consumer tests inspect tracked source. This is a real, isolated
        # flattened source commit, never the authoring revision or its authority.
        hooks = self.output/'empty-git-template'
        hooks.mkdir()
        args = ['git','-c','core.hooksPath='+str(hooks),'-c','commit.gpgsign=false']
        self.run(args+['init','--template='+str(hooks)],self.work)
        self.run(args+['add','--all','--force','--','.'],self.work)
        self.run(args+['-c','user.name=Aviation build snapshot',
                       '-c','user.email=build-snapshot@invalid',
                       'commit','-m','Capture isolated retained build inputs'],self.work)
        head = self.run(['git','rev-parse','HEAD'],self.work).strip()
        self.report['snapshotGit'] = dict(commit=head, purpose='native consumer test source introspection',
                                          authoringRevision=False, remoteConfigured=False)
        self.record()

    def package(self, product: dict, number: int) -> dict:
        owner = self.work / product['path']
        kind = product['kind']
        if kind in {'compiled-package', 'browser-bundle'}:
            if kind == 'browser-bundle':
                script = "import {resolveConfig} from 'vite';const c=await resolveConfig({},'build');console.log(JSON.stringify({root:c.root,outDir:c.build.outDir}));"
                resolved = json.loads(self.run(['pnpm','exec','node','--input-type=module','-e',script], owner).splitlines()[-1])
                output = (Path(resolved['root']) / resolved['outDir']).resolve()
                graph.require(output.is_relative_to(self.work) and output != owner and output != self.work,
                              'output_boundary', 'Vite output must stay inside isolated workspace')
                graph.require(not output.exists(), 'output_stale', str(output))
                paths = [output]
            else:
                paths = []
            self.run(['pnpm','--filter',product['name'],'run','build'], self.work)
            if kind == 'compiled-package':
                for pattern in product['outputs']:
                    matches = list(owner.glob(pattern))
                    graph.require(matches, 'output_missing', pattern)
                    paths.extend(matches)
        elif kind == 'source-python':
            paths = [self.work/relative for relative in self.report['sourceSelection']
                     if relative.startswith(product['path']+'/')]
        else:
            paths = [owner / p for p in product['outputs']]
        observed = witnesses(self.work, paths, allow_empty=kind == 'source-python')
        archive = self.output / ('package-%02d.tar.gz' % number)
        # Source-only packages are explicitly archived, never credited as compilation.
        with tarfile.open(archive, 'w:gz') as bundle:
            for relative in sorted({p['path'] for p in observed} | {product['path']+'/package.json'}):
                bundle.add(self.work/relative, arcname=relative, recursive=False)
        return dict(witnesses=observed, package=dict(path=archive.name, sha256=digest(archive.read_bytes())),
                    compilationPerformed=kind not in {'source-python','source-assets'})

    def maven(self) -> Path:
        backend = self.work/'apps/aviation-missions-app/backend'
        self.run(['lein','deps'], backend, timeout=900)
        self.run(['lein','-o','deps'], backend, extra={'LEIN_OFFLINE':'true'}, timeout=120)
        destination = self.output/'public-maven'
        self.run(['python3','-I','-B',str(self.work/'deploy/export_missions_maven.py'),
                  '--repository',str(self.cache/'home/.m2/repository'),
                  '--destination',str(destination)], self.work)
        return destination

    def execute(self) -> None:
        selected = self.prepare()
        deployment = graph.load_helper('_strict_deploy', self.work/'deploy/deploy.py')
        _, apps = deployment.load_build_catalog(self.work)
        by_name = {a['name']:a for a in apps}
        ordered = [p for p in selected['products'] if p['kind'] != 'image'] + [p for p in selected['products'] if p['kind'] == 'image']
        for number, product in enumerate(ordered):
            print('Building '+product['id'], flush=True)
            entry = dict(product=product, complete=False)
            self.report['products'].append(entry)
            self.record()
            if product['id'].startswith('package:'):
                entry.update(self.package(product, number))
            elif product['kind'] == 'go':
                location = self.output/'go-products'
                location.mkdir()
                self.run(['go','build','-o',str(location)+'/',product['target']], self.work)
                entry['witnesses'] = witnesses(self.output,[location])
            elif product['kind'] == 'native-analyzer':
                owner = self.work/product['path']
                self.run(['make','build','VENV='+str(self.output/'analyzer-venv')], owner,
                         extra={'PYTHONDONTWRITEBYTECODE':'0'})
                compiled = list((owner/'app').rglob('*.pyc'))
                graph.require(compiled, 'output_missing', 'Analyzer bytecode')
                entry['witnesses'] = witnesses(self.work,compiled)
            elif product['kind'] == 'image':
                public = self.maven() if product['application'] == 'aviation-missions-app' else None
                tag = 'aviation-qualification/'+product['application']+':'+self.report['sourceIdentity'][7:19]+'-'+self.output.name
                command = deployment.image_build_command(by_name[product['application']],self.revision,
                          image=tag, public_maven=public, source_identity=self.report['sourceIdentity'])
                self.run(command, self.context)
                image = json.loads(self.run(['docker','image','inspect',tag], self.context))[0]
                graph.require(image.get('Os') == 'linux' and image.get('Architecture') == 'amd64' and
                              image.get('Config',{}).get('Labels',{}).get('io.aviation.build.source') == self.report['sourceIdentity'],
                              'image_identity', tag)
                entry['image'] = dict(tag=tag,id=image['Id'],platform='linux/amd64')
            else:
                raise graph.Refused('product_unsupported', product['id'])
            verify_selected(self.work, self.report['sourceSelection'])
            verify_selected(self.context, self.report['sourceSelection'])
            verify_selected(self.root, self.report['sourceSelection'])
            entry['complete'] = True
            self.record()
        graph.require(len(self.report['products']) == len(selected['products']) and
                      all(p['complete'] for p in self.report['products']), 'products_incomplete','whole graph required')
        self.report.update(state='built', complete=True, finished=time.time())
        self.record()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=graph.IMPLEMENTATION)
    parser.add_argument('--output',type=Path,default=os.environ.get('AVIATION_STRICT_BUILD_OUTPUT'))
    parser.add_argument('--cache',type=Path,default=os.environ.get('AVIATION_STRICT_BUILD_CACHE'))
    parser.add_argument('--revision',default=os.environ.get('AVIATION_BUILD_REVISION'))
    args = parser.parse_args()
    try:
        state = Path.home()/'.cache/aviation/strict-build'
        args.output = args.output or state/'runs'/('run-'+uuid.uuid4().hex[:12])
        args.cache = args.cache or state/'cache'
        if args.revision is None:
            detected = subprocess.run(['git','rev-parse','HEAD'],cwd=args.root,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
            graph.require(detected.returncode == 0,'revision_required','supply --revision for source outside Git')
            args.revision = detected.stdout.strip()
        graph.require(re.fullmatch('[0-9a-f]{40}',args.revision), 'revision_invalid','40-hex label required')
        builder = Builder(args.root.resolve(),args.output.absolute(),args.cache.resolve(),args.revision)
        builder.execute()
    except (graph.Refused,OSError,ValueError,KeyError) as error:
        result = dict(schema=SCHEMA,state='refused',complete=False,
                      error=dict(code=error.code if isinstance(error,graph.Refused) else 'execution_invalid',detail=str(error)))
        if 'builder' in locals() and builder.reserved:
            builder.report.update(result)
            builder.record()
        print(json.dumps(result))
        return 1
    print(json.dumps(dict(schema=SCHEMA,state='built',complete=True,report=str(builder.output/'report.json'))))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
