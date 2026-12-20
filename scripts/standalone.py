"""Own one ephemeral Linux xahaud. Standard input is a lifetime lease."""
import hashlib
import json
import os
import select
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

CONFIG = """[server]
port_rpc
port_ws
[port_rpc]
ip = 127.0.0.1
port = 18274
admin = 127.0.0.1
protocol = http
[port_ws]
ip = 127.0.0.1
port = 18275
admin = 127.0.0.1
protocol = ws
[network_id]
2133900
[node_size]
tiny
[node_db]
type=NuDB
path={root}/DB
[database_path]
{root}/DB
[debug_logfile]
{root}/debug.log
[features]
HooksUpdate2
HookCanEmit
fixGuardDepth32
fix20250131
"""

def notify(**data):
    print(json.dumps(data), flush=True)

def main():
    if sys.platform != 'linux' or os.uname().machine != 'x86_64':
        raise RuntimeError('The pinned node needs Linux x86_64 or WSL Ubuntu x86_64')
    for port in (18274, 18275):
        with socket.socket() as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(('127.0.0.1', port))
    with tempfile.TemporaryDirectory(prefix='hooks-', dir='/tmp') as root:
        binary = root + '/xahaud'
        shutil.copyfile(sys.argv[1], binary)
        digest = hashlib.sha256()
        with open(binary, 'rb') as source:
            for block in iter(lambda: source.read(1048576), b''):
                digest.update(block)
        if digest.hexdigest() != sys.argv[2]:
            raise RuntimeError('Standalone binary digest mismatch')
        os.chmod(binary, 0o700)
        config = root + '/standalone.cfg'
        with open(config, 'w') as f:
            f.write(CONFIG.format(root=root))
            if sys.argv[3:] == ['--remit']:
                f.write('Remit\n')
        with open(root + '/node.log', 'w+') as log:
            proc = subprocess.Popen([binary, '--standalone', '--start', '--conf', config],
                                    cwd=root, stdin=subprocess.DEVNULL, stdout=log, stderr=log)
            try:
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                started = time.monotonic()
                ready = False
                while True:
                    if proc.poll() is not None:
                        log.seek(0)
                        raise RuntimeError('Standalone ended unexpectedly ' + log.read()[-1200:])
                    elapsed = time.monotonic() - started
                    if elapsed > 900 or (not ready and elapsed > 45):
                        raise RuntimeError('Standalone time limit reached')
                    if select.select([sys.stdin], [], [], 0.2)[0]:
                        break
                    if ready:
                        continue
                    try:
                        req = urllib.request.Request('http://127.0.0.1:18274/',
                            b'{"method":"server_info","params":[{}]}', {'Content-Type':'application/json'})
                        with opener.open(req, timeout=1) as response:
                            info = json.load(response)['result']['info']
                    except (OSError, KeyError, ValueError):
                        continue
                    if info.get('network_id') != 2133900 or not info.get('pubkey_node'):
                        raise RuntimeError('Unexpected local server identity')
                    with open(root + '/node.log') as reader:
                        text = reader.read()
                    if "Opened 'port_ws'" not in text or "Opened 'port_rpc'" not in text:
                        continue
                    notify(status='READY', key=info['pubkey_node'], version=info['build_version'])
                    ready = True
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(12)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()
    notify(status='STOPPED')

if __name__ == '__main__':
    main()
