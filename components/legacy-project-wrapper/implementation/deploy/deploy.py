#!/usr/bin/env python3
"""Build committed Aviation apps and install loopback Docker services on do-host1.

The host runs each container under systemd and publishes it through Caddy. The
flight track analyzer retains its existing native systemd deployment.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shlex
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
IMPLEMENTATION = HERE.parent
REPO = Path(__file__).resolve().parents[4]
MANIFEST = HERE / "apps.json"
IMAGE_PLATFORM = "linux/amd64"
APPLICATION_REVISION_PATHS = {"flight-planner": "/api/meta", "pilot-rides": "/api/health"}
BROWSER_CONTRACT = REPO / "verification" / "deployed-browser.json"
REMOTE_E2E_CONTRACT = REPO / "verification" / "remote-e2e.json"
REMOTE_INSTALL = HERE / "install.sh"
AERO_KEY_CHECK = HERE / "aero-key-check.py"
REMOTE_RETIRE = HERE / "retire.sh"


def retire(config: dict, name: str, ssh_host: str) -> None:
    """Install the owner-approved tombstone and stop only its declared old unit."""
    entry = next((app for app in config.get('retiredApps', []) if app['name'] == name), None)
    if (name != 'flightschool' or entry != dict(name='flightschool', hostname='flightschool', port=18771, status=410)
            or config['domain'] != 'jordanhubbard.net'
            or any(app['name'] == name for app in config['apps'])):
        raise ValueError('Retirement requires the exact declared School disposition')
    revision = committed_revision()
    with tempfile.TemporaryDirectory(prefix='aviation-retirement-') as temp:
        site = Path(temp) / 'site.caddy'
        site.write_text('http://flightschool.jordanhubbard.net, https://flightschool.jordanhubbard.net {\n'
                        '    header Cache-Control "no-store"\n'
                        '    header X-Aviation-Retired "flightschool"\n'
                        '    respond "Flight School has been retired." 410\n}\n')
        stage = output('ssh', ssh_host, 'mktemp', '-d', '/tmp/aviation-flightschool-retire-XXXXXXXX')
        if not re.fullmatch(r'/tmp/aviation-flightschool-retire-[A-Za-z0-9]{8}', stage):
            raise ValueError('Retirement stage identity is invalid')
        run('scp', str(site), str(REMOTE_RETIRE), f'{ssh_host}:{stage}/')
        run('ssh', ssh_host, 'bash', f'{stage}/retire.sh', name, stage, revision)


def run(*argv: str, cwd: Path | None = None, env: dict[str, str] | None = None) -> None:
    subprocess.run(argv, cwd=cwd, env=env, check=True)


def output(*argv: str, cwd: Path | None = None) -> str:
    return subprocess.check_output(argv, cwd=cwd, text=True).strip()


def _validate_build_catalog(config: dict, implementation: Path) -> tuple[dict, list[dict]]:
    apps = config['apps']
    names: set[str] = set()
    hostnames: set[str] = set()
    ports: set[int] = {18778}  # Reserved exclusively for the local credential service.
    images: set[str] = set()
    folders = {p.name for p in (implementation / "apps").iterdir() if p.is_dir()}
    if config["schema"] != 1 or folders != {app["name"] for app in apps}:
        raise ValueError("manifest must cover every app directory exactly once")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", config["registry_owner"]):
        raise ValueError("invalid registry owner")
    for app in apps:
        name = app["name"]
        hostname = app.get("hostname", name)
        registry_image = app.get("registry_image", name)
        port = app["port"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name):
            raise ValueError(f"invalid app name: {name}")
        if not isinstance(app.get("launcher_visible", True), bool):
            raise ValueError(f"invalid launcher visibility for {name}")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", hostname):
            raise ValueError(f"invalid hostname: {hostname}")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", registry_image):
            raise ValueError(f"invalid registry image for {name}")
        if not 1024 <= port <= 65535 or not 1 <= app["container_port"] <= 65535:
            raise ValueError(f"invalid port for {name}")
        if not app["health"].startswith("/") or "\n" in app["health"]:
            raise ValueError(f"invalid health path for {name}")
        if name in names or hostname in hostnames or port in ports or registry_image in images:
            raise ValueError(f"duplicate name, hostname, port or registry image for {name}")
        if not 128 <= app["memory_mb"] <= 8192:
            raise ValueError(f"invalid memory limit for {name}")
        if not (implementation / "apps" / name / "Dockerfile").is_file():
            raise ValueError(f"missing Dockerfile for {name}")
        volumes = app.get("volumes", []) + app.get("readonly_volumes", [])
        destinations = set()
        for volume in volumes:
            source, dest = volume.split(":", 1)
            if not re.fullmatch(r"[a-z0-9-]+", source) or not dest.startswith("/") or ".." in dest:
                raise ValueError(f"unsafe volume for {name}: {volume}")
            if dest in destinations:
                raise ValueError(f"duplicate mount destination for {name}: {dest}")
            destinations.add(dest)
        if ('websocket_port' in app) != ('container_websocket_port' in app):
            raise ValueError('WebSocket publication requires both host and container ports')
        if 'websocket_port' in app:
            ws_port = app['websocket_port']
            if not 1024 <= ws_port <= 65535 or not 1 <= app['container_websocket_port'] <= 65535 or ws_port in ports or ws_port == port:
                raise ValueError('invalid or duplicate WebSocket port')
            ports.add(ws_port)
        names.add(name)
        hostnames.add(hostname)
        ports.add(port)
        images.add(registry_image)
    contract = json.loads((implementation / 'apps/meta-app/gateway-contract.json').read_text())
    services = contract['services']
    native_services = [service for service in services if service.get('nativeHost', True)]
    if {service['app'] for service in native_services} != names - {'meta-app'} or len(native_services) != len(apps) - 1:
        raise ValueError('gateway registry must cover every non-Meta native application exactly once')
    if len({service['namespace'] for service in services}) != len(services):
        raise ValueError('duplicate gateway service namespace')
    for service in services:
        if type(service.get('nativeHost', True)) is not bool:
            raise ValueError('invalid native host ownership')
        app = next((item for item in apps if item['name'] == service['app']), None)
        if app is None:
            raise ValueError('gateway application must exist in deployment manifest')
        prefix = service.get('upstreamBasePath', '')
        if prefix and not re.fullmatch(r'/api/v[1-9][0-9]*/[a-z][a-z0-9-]*', prefix):
            raise ValueError('invalid versioned provider prefix')
        if service.get('nativeHost', True) and prefix:
            raise ValueError('native host ownership must retain the application root')
        if service['direct'] != f"https://{app.get('hostname', app['name'])}.{config['domain']}" + prefix:
            raise ValueError('gateway application host must match deployment manifest')
    return config, apps


def load_build_catalog(implementation: Path) -> tuple[dict, list[dict]]:
    """Read the existing build catalog without outer deployment acceptance IO."""
    root = Path(implementation)
    return _validate_build_catalog(json.loads((root / 'deploy/apps.json').read_text()), root)


def load_manifest() -> tuple[dict, list[dict]]:
    config = json.loads(MANIFEST.read_text())
    apps = config["apps"]
    browser_contract = json.loads(BROWSER_CONTRACT.read_text())
    if browser_contract.get("schema") != "aviation/deployed-browser-smoke@1" or set(browser_contract.get("apps", {})) != {app["name"] for app in apps}:
        raise ValueError("browser acceptance contract must cover every application")
    e2e_contract = json.loads(REMOTE_E2E_CONTRACT.read_text())
    if e2e_contract.get("schema") != "aviation/remote-e2e-inventory@1" or set(e2e_contract.get("apps", {})) != {app["name"] for app in apps}:
        raise ValueError("remote E2E inventory must cover every application")
    for app_name, entry in e2e_contract["apps"].items():
        if (entry.get("kind") not in {"screens", "endpoints"}
              or not isinstance(entry.get("ids"), list) or not entry["ids"]
              or not all(isinstance(item, str) and item for item in entry["ids"])
              or len(entry["ids"]) != len(set(entry["ids"]))
              or "explanation" not in entry["ids"]
              or (entry["kind"] == "screens" and "feedback" not in entry["ids"])):
            raise ValueError(f"invalid remote E2E inventory for {app_name}")
        if app_name == "aviation-chat" and entry.get("sharedFeedback") is not True:
            raise ValueError("Aviation Chat must exercise its shared feedback widget")
    return _validate_build_catalog(config, IMPLEMENTATION)


def selected(apps: list[dict], name: str) -> list[dict]:
    if name == "all":
        return apps
    matches = [app for app in apps if app["name"] == name]
    if not matches:
        raise ValueError(f"unknown app: {name}")
    return matches


def committed_revision() -> str:
    if output("git", "status", "--porcelain", "--untracked-files=all", cwd=REPO):
        raise RuntimeError("commit all source and deployment changes before building or deploying")
    return output("git", "rev-parse", "HEAD", cwd=REPO)


def image_name(app: dict, revision: str) -> str:
    return f"aviation/{app['name']}:{revision[:12]}"


def registry_image_name(config: dict, app: dict, revision: str) -> str:
    registry_image = app.get("registry_image", app["name"])
    return f"ghcr.io/{config['registry_owner']}/{registry_image}:sha-{revision}"


def image_build_command(app: dict, revision: str, *, image: str | None = None,
                        public_maven: Path | None = None,
                        source_identity: str | None = None) -> list[str]:
    """Describe a local image build; never execute, authenticate, push or deploy.

    Qualification callers own source/output admission and the isolated Docker
    environment. Defaults preserve the existing deployment build invocation.
    """
    name = app.get("name") if isinstance(app, dict) else None
    if not isinstance(name, str) or not re.fullmatch(r"[a-z][a-z0-9-]{0,62}", name):
        raise ValueError("invalid image application name")
    if not isinstance(revision, str) or not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("invalid image source revision")
    if image is None:
        image = image_name(app, revision)
    if (not isinstance(image, str) or len(image) > 255 or
            not re.fullmatch(r"[a-z0-9][a-z0-9._/-]*:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}", image)):
        raise ValueError("invalid local image reference")
    repository = image.rsplit(':', 1)[0]
    if any(not re.fullmatch(r"[a-z0-9]+(?:(?:[._]|__|[-]+)[a-z0-9]+)*", part)
           for part in repository.split('/')):
        raise ValueError("invalid local image repository")
    build_args = (["--build-arg", f"GIT_SHA={revision}", "--build-arg",
                   "REPO_URL=https://github.com/jordanhubbard/Aviation"]
                  if name in APPLICATION_REVISION_PATHS else [])
    command = ["docker", "build", "--platform", IMAGE_PLATFORM, "--label",
               f"org.opencontainers.image.revision={revision}", "-f",
               f"apps/{name}/Dockerfile", *build_args]
    if public_maven is not None:
        path = Path(public_maven)
        if (name != 'aviation-missions-app' or not path.is_absolute() or '..' in path.parts
                or any(ord(char) < 32 or ord(char) == 127 for char in str(path))):
            raise ValueError("invalid public Maven build context")
        command.extend(["--build-context", f"public-maven={path}"])
    if source_identity is not None:
        if not isinstance(source_identity, str) or not re.fullmatch(r"sha256:[0-9a-f]{64}", source_identity):
            raise ValueError("invalid build source identity")
        command.extend(["--label", f"io.aviation.build.source={source_identity}"])
    return [*command, "-t", image, "."]


def build(app: dict, revision: str) -> str:
    image = image_name(app, revision)
    print(f"Building {app['name']} from {revision}", flush=True)
    run(*image_build_command(app, revision), cwd=IMPLEMENTATION)
    return image


def fetch_image(config: dict, app: dict, revision: str) -> str:
    source = registry_image_name(config, app, revision)
    target = image_name(app, revision)
    with tempfile.TemporaryDirectory(prefix="aviation-docker-auth-") as config_dir:
        env = {**os.environ, "DOCKER_CONFIG": config_dir}
        token = subprocess.check_output(["gh", "auth", "token"], text=True).strip()
        subprocess.run(
            ["docker", "login", "ghcr.io", "-u", config["registry_owner"], "--password-stdin"],
            input=token + "\n", text=True, env=env, stdout=subprocess.DEVNULL, check=True,
        )
        del token
        subprocess.run(["docker", "pull", "--platform", "linux/amd64", source], env=env, check=True)
    run("docker", "tag", source, target)
    image_revision = output("docker", "image", "inspect", target, "--format", "{{index .Config.Labels \"org.opencontainers.image.revision\"}}")
    if image_revision != revision:
        raise RuntimeError(f"image revision label does not match Git HEAD for {app['name']}")
    return target


def tracking_key_location(host: str) -> dict | None:
    # The SSH connection's user database supplies the deployment account and home.
    # The helper only reads filesystem metadata and returns no credential content.
    with AERO_KEY_CHECK.open("rb") as script:
        result = subprocess.run(["ssh", host, "/usr/bin/python3", "-I", "-"],
                                stdin=script, stdout=subprocess.PIPE, check=True, text=True)
    try:
        state = json.loads(result.stdout)
    except ValueError:
        raise RuntimeError("Invalid AeroAPI key location metadata from the deployment host") from None
    if (not isinstance(state, dict) or set(state) != {"home", "uid", "present"}
            or not isinstance(state["home"], str)
            or not re.fullmatch(r"/(?:[A-Za-z0-9_.-]+/)*[A-Za-z0-9_.-]+", state["home"])
            or any(part in {".", ".."} for part in state["home"].split("/"))
            or type(state["uid"]) is not int or not 0 <= state["uid"] <= 4294967294
            or type(state["present"]) is not bool):
        raise RuntimeError("Invalid AeroAPI key location metadata from the deployment host")
    return state if state["present"] else None


def credential_access_location(host: str, service: str) -> dict | None:
    helper = HERE / 'credential-access-check.py'
    with helper.open('rb') as script:
        result = subprocess.run(['ssh', host, 'sudo', '-n', '/usr/bin/python3', '-I', '-', service], stdin=script,
                                stdout=subprocess.PIPE, check=True, text=True)
    try:
        value = json.loads(result.stdout)
    except (ValueError, TypeError):
        raise RuntimeError('Invalid local credential enrollment metadata') from None
    if value is None:
        return None
    if (not isinstance(value, dict) or set(value) != {'directory', 'group', 'socketGroup', 'uid'}
            or value['directory'] != '/usr/local/lib/aviation/credentials/clients/' + service
            or any(type(value[k]) is not int or not 0 <= value[k] < 2147483647 for k in ('group', 'socketGroup', 'uid'))):
        raise RuntimeError('Invalid local credential enrollment metadata')
    return value


def render(app: dict, revision: str, dest: Path, tracking_key: dict | None = None, credential_access: dict | None = None) -> None:
    if tracking_key is not None and credential_access is not None:
        raise ValueError("Central credentials and legacy key mounts cannot be combined")
    name = app["name"]
    image = image_name(app, revision)
    config = json.loads(MANIFEST.read_text())
    domain = config["domain"]
    hostname = app.get("hostname", name)
    docker_args = [
        "/usr/bin/docker", "run", "--rm", "--name", f"aviation-{name}",
        "--pull", "never", "--memory", f"{app['memory_mb']}m",
        "--memory-swap", f"{app['memory_mb'] * 2}m",
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "-p", f"127.0.0.1:{app['port']}:{app['container_port']}",
        "--env", f"AVIATION_APP_ID={name}",
        "--env", f"AVIATION_EXPLAIN_PUBLIC_URL=https://{hostname}.{domain}",
    ]
    if name == 'meta-app':
        # Host networking is limited to this ingress process, bound to loopback.
        # It must reach native and Docker services on their existing loopback ports.
        publish = docker_args.index('-p')
        del docker_args[publish:publish + 2]
        docker_args += ['--network', 'host', '--env', f"PORT={app['port']}",
                        '--env', 'LISTEN_HOST=127.0.0.1', '--env', 'AVIATION_GATEWAY_APP_HOSTS=1']
        contract = json.loads((IMPLEMENTATION / 'apps/meta-app/gateway-contract.json').read_text())
        by_name = {item['name']: item for item in config['apps']}
        bindings = {service['namespace']: {'origin': f"http://127.0.0.1:{by_name[service['app']]['port']}"}
                    for service in contract['services']}
        for service in contract['services']:
            if service.get('upstreamBasePath'):
                bindings[service['namespace']]['basePath'] = service['upstreamBasePath']
            provider = by_name[service['app']]
            if 'websocket_port' in provider:
                bindings[service['namespace']]['websocketOrigin'] = f"http://127.0.0.1:{provider['websocket_port']}"
        docker_args += ['--env', 'AVIATION_GATEWAY_BINDINGS=' + json.dumps(bindings, separators=(',', ':'))]
    if 'websocket_port' in app:
        docker_args += ['-p', f"127.0.0.1:{app['websocket_port']}:{app['container_websocket_port']}"]
    for key, value in app.get("environment", {}).items():
        if not re.fullmatch(r"[A-Z][A-Z0-9_]*", key) or "\n" in value or " " in value:
            raise ValueError(f"unsafe environment for {name}: {key}")
        docker_args += ["--env", f"{key}={value}"]
    docker_args += ["--env-file", f"/etc/aviation/{name}.env"]
    if name == "flight-planner":
        # The library and charts resolve these only through the enrolled store.
        for key in ("AIRCRAFT_LIBRARY_TOKEN", "AVIATION_CHARTS_TOKEN",
                    "AIRCRAFT_LIBRARY_LLM_API_KEY", "AIRCRAFT_LIBRARY_BRAVE_SEARCH_KEY"):
            docker_args += ["--env", f"{key}="]
    for volume in app.get("volumes", []):
        source, target = volume.split(":", 1)
        docker_args += ["--mount", f"type=bind,src=/var/lib/aviation/{name}/{source},dst={target}"]
    for volume in app.get("readonly_volumes", []):
        source, target = volume.split(":", 1)
        docker_args += ["--mount", f"type=bind,src=/var/lib/aviation/{name}/{source},dst={target},readonly"]
    if credential_access is not None:
        docker_args += ['--mount', f"type=bind,src={credential_access['directory']},dst=/run/aviation/credential-client,readonly",
                        '--mount', 'type=bind,src=/run/aviation-credentials,dst=/run/aviation-credentials,readonly',
                        '--group-add', str(credential_access['group']), '--group-add', str(credential_access['socketGroup']),
                        '--env', 'AVIATION_CREDENTIAL_CLIENT=/run/aviation/credential-client/client',
                        '--env', 'AVIATION_CREDENTIAL_SOCKET=/run/aviation-credentials/store.sock']
        if name == 'flight-tracker':
            docker_args += ['--env', 'AVIATION_TRACKING_BEARER=']
            uid = credential_access['uid']
            docker_args += ['--user', f'{uid}:{uid}']
    credential_dependency = ' aviation-credentials.service' if credential_access is not None else ''
    credential_wants = 'Wants=aviation-credentials.service\n' if credential_access is not None else ''
    tracking_preflight = ""
    command = []
    if name == "flight-tracker":
        # Retire the old variable at the container boundary, leaving the host file intact.
        docker_args += ["--env", "AVIATION_TRACKING_AEROAPI_KEY="]
        mode = "--tracking-container"
        if tracking_key is not None:
            home = tracking_key["home"]
            uid = str(tracking_key["uid"])
            # Dropped capabilities leave root unable to read another UID's 0600 file.
            docker_args += ["--user", f"{uid}:{uid}"]
            source = f"{home}/.config/aviation/aero_key.txt"
            docker_args += ["--mount", f"type=bind,src={source},dst=/run/aviation/aero_key.txt,readonly"]
            helper = f"/usr/local/libexec/aviation/aero-key-check-{revision[:12]}.py"
            check = ["/usr/bin/python3", "-I", helper, home, uid]
            tracking_preflight = f"ExecStartPre={shlex.join(check)}\n"
            mode += f"={uid}"
        command = ["node", "dist/index.js", mode]
    docker_args += [image, *command]
    unit = f"""[Unit]
Description=Aviation {name}
Requires=docker.service
{credential_wants}After=docker.service network-online.target{credential_dependency}

[Service]
Type=simple
{tracking_preflight}ExecStartPre=-/usr/bin/docker rm -f aviation-{name}
ExecStart={shlex.join(docker_args)}
ExecStop=/usr/bin/docker stop -t 15 aviation-{name}
Restart=always
RestartSec=5
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
"""
    gateway_port = next(item['port'] for item in config['apps'] if item['name'] == 'meta-app')
    # The deployed Caddy's HTTP/3 listener can accept QUIC after reload yet stall
    # request streams. Clear its advertisement for our hosts; preserve HTTP/2
    # and avoid changing the protocols of unrelated sites on the shared server.
    caddy = f"{hostname}.{domain} {{\n\tencode zstd gzip\n\theader Alt-Svc clear\n\treverse_proxy 127.0.0.1:{gateway_port}\n}}\n"
    (dest / "service.unit").write_text(unit)
    (dest / "site.caddy").write_text(caddy)
    volumes = app.get("volumes", []) + app.get("readonly_volumes", [])
    (dest / "volumes.txt").write_text("\n".join(sorted({v.split(":", 1)[0] for v in volumes})) + "\n")


def nms_unit_name(environment: str) -> str:
    if environment not in {"production", "staging", "fit"}:
        raise ValueError("select an explicit NMS environment")
    return f"aviation-nms-worker-{environment}"


def render_nms_worker(environment: str, revision: str) -> str:
    name = nms_unit_name(environment)
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("NMS worker requires an immutable Git revision")
    args = [
        "/usr/bin/docker", "run", "--rm", "--name", name,
        "--pull", "never", "--memory", "2048m", "--memory-swap", "4096m",
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,size=32m",
        "--env-file", f"/etc/aviation/nms-{environment}.env",
        "--env", f"FAA_NMS_ENVIRONMENT={environment}",
        "--env", "FAA_NMS_CACHE_DIR=/app/nms",
        "--env", "SQLITE_TMPDIR=/app/nms",
        "--mount", f"type=bind,src=/var/lib/aviation/flight-planner/nms/{environment},dst=/app/nms",
        "--entrypoint", "/opt/venv/bin/python",
        image_name({"name": "flight-planner"}, revision),
        "-m", "app.services.nms_worker",
    ]
    return f"""[Unit]
Description=Aviation NMS {environment} ingestion worker
Requires=docker.service
After=docker.service network-online.target
StartLimitIntervalSec=300
StartLimitBurst=3

[Service]
Type=simple
ExecStartPre=/usr/bin/test -s /etc/aviation/nms-{environment}.env
ExecStartPre=-/usr/bin/docker rm -f {name}
ExecStart={shlex.join(args)}
ExecStop=/usr/bin/docker stop -t 15 {name}
Restart=on-failure
RestartSec=15
TimeoutStartSec=0
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
"""


def nms_host_script(action: str, environment: str, unit: str = "") -> str:
    """Root-only operator script; never embeds or prints credential values."""
    name = nms_unit_name(environment)
    if action not in {"install", "start", "stop", "status"}:
        raise ValueError("invalid NMS worker action")
    # Values are data literals in Python, not interpolated shell fragments.
    return f"""import os,stat,subprocess,tempfile
from pathlib import Path
action={action!r}
name={name!r}
environment={environment!r}
unit={unit!r}
def run(*argv):
    return subprocess.run(argv,check=True)
target=Path('/etc/systemd/system')/(name+'.service')
if action=='install':
    if not unit:
        raise RuntimeError('Missing worker unit')
    state=subprocess.run(['systemctl','is-active',name],capture_output=True,text=True).stdout.strip()
    if state not in {{'inactive','failed','unknown'}}:
        raise RuntimeError('Stop the owned worker before replacing its unit')
    root=Path('/var/lib/aviation/flight-planner/nms')
    cache=root/environment
    for path in [root.parent,root,cache]:
        if path.is_symlink():
            raise RuntimeError('NMS cache directories must not be symlinks')
        path.mkdir(parents=True,exist_ok=True,mode=0o700)
    cache.chmod(0o700)
    if target.is_symlink():
        raise RuntimeError('Preserve unexpected worker unit symlink')
    previous=target.read_bytes() if target.exists() else None
    previous_mode=target.stat().st_mode & 0o777 if previous is not None else None
    def replace(data,mode=0o644):
        fd,temp=tempfile.mkstemp(prefix='.'+name,dir=target.parent)
        try:
            with os.fdopen(fd,'wb') as stream:
                stream.write(data);stream.flush();os.fsync(stream.fileno())
            os.chmod(temp,mode)
            os.replace(temp,target)
        finally:
            if os.path.exists(temp):os.unlink(temp)
    try:
        replace(unit.encode())
        run('systemctl','daemon-reload')
    except BaseException:
        if previous is None:target.unlink(missing_ok=True)
        else:replace(previous,previous_mode)
        subprocess.run(['systemctl','daemon-reload'])
        raise
    print('Installed '+name+'; no worker was started or newly enabled')
elif action=='start':
    path=Path('/etc/aviation')/('nms-'+environment+'.env')
    metadata=path.lstat()
    if not stat.S_ISREG(metadata.st_mode) or metadata.st_uid!=0 or stat.S_IMODE(metadata.st_mode)!=0o600:
        raise RuntimeError('Worker credential file must be a root-owned regular file with mode 0600')
    values={{}}
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith('#'):continue
        key,separator,value=line.partition('=')
        if not separator or key not in {{'FAA_NMS_CLIENT_ID','FAA_NMS_CLIENT_SECRET'}} or key in values or not value or any(c.isspace() or ord(c)<32 for c in value) or value[0] in {{chr(34),chr(39)}}:
            raise RuntimeError('Invalid worker credential file; use only the two unquoted credential assignments')
        values[key]=value
    if set(values)!={{'FAA_NMS_CLIENT_ID','FAA_NMS_CLIENT_SECRET'}}:
        raise RuntimeError('Both distinct FAA worker credentials are required')
    run('systemctl','enable','--now',name)
    run('systemctl','is-active',name)
elif action=='stop':
    run('systemctl','disable','--now',name)
else:
    run('systemctl','show',name,'--property=LoadState,ActiveState,SubState,UnitFileState,FragmentPath')
"""


def nms_worker(config: dict, apps: list[dict], action: str, environment: str, host: str) -> None:
    nms_unit_name(environment)
    unit = ""
    if action == "install":
        revision = committed_revision()
        app = next(item for item in apps if item["name"] == "flight-planner")
        prepare_remote_image(config, app, revision, host)
        unit = render_nms_worker(environment, revision)
    script = nms_host_script(action, environment, unit)
    subprocess.run(["ssh", host, "sudo", "-n", "python3", "-"], input=script, text=True, check=True)


def ship_image(host: str, image: str) -> None:
    print(f"Shipping {image} to {host}", flush=True)
    saver = subprocess.Popen(["docker", "save", image], stdout=subprocess.PIPE)
    assert saver.stdout is not None
    loader = subprocess.run(["ssh", host, "docker", "load"], stdin=saver.stdout)
    saver.stdout.close()
    if saver.wait() or loader.returncode:
        raise RuntimeError(f"failed to transfer {image}")


def prepare_remote_image(config: dict, app: dict, revision: str, host: str) -> None:
    source = registry_image_name(config, app, revision)
    target = image_name(app, revision)
    try:
        run("ssh", host, "docker", "pull", "--platform", "linux/amd64", source)
    except subprocess.CalledProcessError:
        print(f"Remote pull failed for {app['name']}; transferring the exact image instead", flush=True)
        try:
            image = fetch_image(config, app, revision)
        except subprocess.CalledProcessError:
            image = build(app, revision)
        ship_image(host, image)
    else:
        run("ssh", host, "docker", "tag", source, target)
    image_revision = output(
        "ssh", host, "docker", "image", "inspect", target,
        "--format", shlex.quote('{{index .Config.Labels "org.opencontainers.image.revision"}}'),
    )
    if image_revision != revision:
        raise RuntimeError(f"remote image revision label does not match Git HEAD for {app['name']}")


def deploy(config: dict, app: dict, revision: str, host: str) -> None:
    if app.get("runtime") == "native":
        run("make", "-C", str(IMPLEMENTATION / "apps" / app["name"]), "deploy", f"DEPLOY_HOST={host}")
        configure_ingress(config, [app], host)
        return
    credential_access = credential_access_location(host, app['name'])
    tracking_key = tracking_key_location(host) if app["name"] == "flight-tracker" and credential_access is None else None
    prepare_remote_image(config, app, revision, host)
    with tempfile.TemporaryDirectory(prefix="aviation-deploy-") as temp:
        stage = Path(temp)
        render(app, revision, stage, tracking_key, credential_access)
        remote = f"/tmp/aviation-{app['name']}-{revision[:12]}"
        run("ssh", host, "mkdir", "-p", remote)
        files = [stage / name for name in ("service.unit", "site.caddy", "volumes.txt")]
        helper_revision = ""
        if tracking_key is not None:
            files.append(AERO_KEY_CHECK)
            helper_revision = revision[:12]
        run("scp", *(str(file) for file in files), f"{host}:{remote}/")
        with REMOTE_INSTALL.open("rb") as script:
            gateway_port = next(item['port'] for item in config['apps'] if item['name'] == 'meta-app')
            subprocess.run(["ssh", host, "bash", "-s", "--", app["name"], str(app["port"]), app["health"], remote, str(gateway_port), helper_revision or "-"],
                           stdin=script, check=True)


def configure_ingress(config: dict, apps: list[dict], host: str) -> None:
    committed_revision()
    services = json.loads((IMPLEMENTATION / 'apps/meta-app/gateway-contract.json').read_text())['services']
    namespaces = {service['app']: service['namespace'] for service in services if service.get('nativeHost', True)}
    payload = {
        'gateway_port': next(app['port'] for app in config['apps'] if app['name'] == 'meta-app'),
        'apps': [{'name': app['name'], 'host': f"{app.get('hostname', app['name'])}.{config['domain']}",
                  'port': app['port'], 'health': app['health'], 'namespace': namespaces[app['name']],
                  'native': app.get('runtime') == 'native'} for app in apps if app['name'] != 'meta-app'],
    }
    helper = (HERE / 'ingress.py').read_text()
    # Future imports must precede the injected data.
    script = helper.replace('from __future__ import annotations', 'from __future__ import annotations\nCONFIG = ' + repr(payload))
    subprocess.run(['ssh', host, 'sudo', '-n', 'python3', '-'], input=script, text=True, check=True)


def do_request(token: str, method: str, path: str, data: dict | None = None) -> dict:
    body = json.dumps(data).encode() if data is not None else None
    request = urllib.request.Request(
        "https://api.digitalocean.com/v2" + path, data=body, method=method,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)


def register_dns(config: dict, apps: list[dict], token_file: Path) -> None:
    token = token_file.read_text().strip()
    domain = config["domain"]
    response = do_request(token, "GET", f"/domains/{domain}/records?per_page=200")
    if response.get("meta", {}).get("total", 0) > len(response["domain_records"]):
        raise RuntimeError("DNS record list is paginated; refusing to create ambiguous names")
    existing = response["domain_records"]
    for app in apps:
        hostname = app.get("hostname", app["name"])
        records = [record for record in existing if record["name"] == hostname and record["type"] in ("A", "CNAME")]
        if records:
            if len(records) != 1 or records[0]["type"] != "A" or records[0]["data"] != config["host"]:
                raise RuntimeError(f"DNS name {hostname}.{domain} already has a different record")
            print(f"DNS present: {hostname}.{domain} -> {config['host']}")
            continue
        do_request(token, "POST", f"/domains/{domain}/records", {
            "type": "A", "name": hostname, "data": config["host"], "ttl": 300,
        })
        print(f"DNS created: {hostname}.{domain} -> {config['host']}")


def verify(config: dict, apps: list[dict], host: str) -> None:
    revision = committed_revision()
    for app in apps:
        name = app.get("hostname", app["name"])
        url = f"https://{name}.{config['domain']}{app['health']}"
        expected_ip = config["host"]
        last_error: Exception | None = None
        for attempt in range(24):
            try:
                resolved = {entry[4][0] for entry in socket.getaddrinfo(f"{name}.{config['domain']}", 443, family=socket.AF_INET)}
                if resolved != {expected_ip}:
                    raise RuntimeError(f"{name}.{config['domain']} resolves to {resolved}, expected {expected_ip}")
                with urllib.request.urlopen(url, timeout=10) as response:
                    if 200 <= response.status < 400:
                        print(f"healthy: {url} ({response.status})")
                        break
            except (urllib.error.URLError, TimeoutError, RuntimeError, socket.gaierror) as error:
                last_error = error
            if attempt == 23:
                raise RuntimeError(f"public health check failed: {url}: {last_error}")
            time.sleep(5)
        run("ssh", host, "systemctl", "is-active", "kmlab" if app.get("runtime") == "native" else f"aviation-{app['name']}")
        if app.get("runtime") == "native":
            running_revision = output("ssh", host, "cat", "/opt/kmlab/revision")
        else:
            running_revision = output(
                "docker", "-H", f"ssh://{host}", "inspect", "--type", "container",
                f"aviation-{app['name']}", "--format",
                '{{index .Config.Labels "org.opencontainers.image.revision"}}',
            )
        if running_revision != revision:
            raise RuntimeError(f"{app['name']} runs {running_revision}, expected {revision}")
        metadata_path = APPLICATION_REVISION_PATHS.get(app['name'])
        if metadata_path is not None:
            metadata_url = f"https://{name}.{config['domain']}{metadata_path}"
            with urllib.request.urlopen(metadata_url, timeout=10) as response:
                metadata = json.load(response)
            if metadata.get('revision') != revision:
                raise RuntimeError(f"{app['name']} application metadata revision {metadata.get('revision')!r}, expected {revision}")
    run("node", str(HERE / "browser-smoke.mjs"), apps[0]["name"] if len(apps) == 1 else "all", cwd=IMPLEMENTATION)
    for app in apps:
        name = app["name"]
        if app.get("runtime") == "native":
            script = "isolated-native-e2e.mjs"
            env = {**os.environ, "AVIATION_E2E_SSH_HOST": host, "AVIATION_E2E_REVISION": revision}
        else:
            script = "isolated-e2e.mjs"
            env = {**os.environ, "AVIATION_E2E_SSH_HOST": host, "AVIATION_E2E_REVISION": revision,
                   "AVIATION_E2E_IMAGE": image_name(app, revision)}
        run("node", str(HERE / script), name, cwd=IMPLEMENTATION, env=env)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("list", "check", "matrix", "build", "dns", "deploy", "verify", "ingress", "retire",
                                          "nms-worker-install", "nms-worker-start", "nms-worker-stop", "nms-worker-status"))
    parser.add_argument("--app", default="all")
    parser.add_argument("--environment", choices=("production", "staging", "fit"))
    parser.add_argument("--ssh-host", default="jkh@146.190.134.110")
    parser.add_argument("--token-file", type=Path, default=Path(os.environ.get("DIGITALOCEAN_TOKEN_FILE", "")))
    args = parser.parse_args()
    config, all_apps = load_manifest()
    if args.command == 'retire':
        retire(config, args.app, args.ssh_host)
        return
    apps = selected(all_apps, args.app)
    if args.command.startswith('nms-worker-'):
        if not args.environment or args.app not in {'all', 'flight-planner'}:
            parser.error('NMS worker commands require --environment and apply only to Flight Planner')
        nms_worker(config, all_apps, args.command.removeprefix('nms-worker-'), args.environment, args.ssh_host)
    elif args.command == "list":
        for app in apps:
            print(f"{app['name']:28} {app.get('hostname', app['name'])}.{config['domain']:20} {app['port']} {app['health']}")
    elif args.command == "check":
        print(f"validated {len(all_apps)} applications, unique hostnames and loopback ports")
    elif args.command == "matrix":
        print("matrix=" + json.dumps({"include": [
            {"app": app["name"], "image": app.get("registry_image", app["name"])} for app in apps
        ]}, separators=(",", ":")))
    elif args.command == "dns":
        if not args.token_file.is_file():
            parser.error("--token-file must name a readable DigitalOcean token file")
        register_dns(config, apps, args.token_file)
    elif args.command == "verify":
        verify(config, apps, args.ssh_host)
    elif args.command == 'ingress':
        configure_ingress(config, apps, args.ssh_host)
    else:
        revision = committed_revision()
        deployment_apps = (sorted(apps, key=lambda app: app["name"] != "meta-app")
                           if args.command == "deploy" else apps)
        for app in deployment_apps:
            if args.command == "build":
                build(app, revision)
            else:
                deploy(config, app, revision, args.ssh_host)
                verify(config, [app], args.ssh_host)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, subprocess.CalledProcessError, urllib.error.URLError) as error:
        print(f"deployment failed: {error}", file=sys.stderr)
        sys.exit(1)
