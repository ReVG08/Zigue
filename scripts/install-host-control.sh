#!/usr/bin/env bash
# Optional, explicit Linux root installation. Never run by the web application.
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
if [ "$(id -u)" != 0 ] || [ "$(uname -s)" != Linux ]; then
  echo "Run this optional installer as root on the intended Linux host." >&2
  exit 1
fi
compose_file=
env_file=
while [ "$#" -gt 0 ]; do
  case "$1" in
    --compose-file) compose_file="$2"; shift 2 ;;
    --env-file) env_file="$2"; shift 2 ;;
    *) echo "Use --compose-file /opt/zigue/compose.yaml --env-file /opt/zigue/.env" >&2; exit 1 ;;
  esac
done
[ -n "$compose_file" ] && [ -n "$env_file" ]
source_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
node_binary="$(readlink -f -- "$(command -v node)")"
docker_binary="$(readlink -f -- "$(command -v docker)")"
# Verify every deployment parent and file: root-owned, no group/other write, no symlinks.
"$node_binary" --input-type=module - "$source_dir/host-control-service.mjs" "$compose_file" "$env_file" "$node_binary" "$docker_binary" <<'NODE'
import { lstatSync, realpathSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
for (const path of process.argv.slice(2)) {
  let current = resolve(path);
  if (realpathSync(current) !== current) throw Error('Root-trusted canonical paths required.');
  for (;;) {
    const stat = lstatSync(current);
    if (stat.uid !== 0 || (stat.mode & 0o022)) throw Error('Root-owned, non-group-writable deployment required.');
    if (dirname(current) === current) break;
    current = dirname(current);
  }
}
if (Number(process.versions.node.split('.')[0]) !== 24) throw Error('Install supported Node 24 on the host first.');
NODE
chmod 0600 "$env_file"
getent group zigue-host >/dev/null || groupadd --system zigue-host
group_id="$(getent group zigue-host | cut -d: -f3)"
install -d -o root -g root -m 0755 /usr/local/lib/zigue-host
install -o root -g root -m 0755 "$source_dir/host-control-service.mjs" /usr/local/lib/zigue-host/host-control-service.mjs
install -d -o root -g root -m 0700 /etc/zigue-host /var/lib/zigue-host
install -d -o root -g zigue-host -m 0750 /etc/zigue-host/client /run/zigue-host
"$node_binary" --input-type=module - "$compose_file" "$env_file" "$docker_binary" "$group_id" <<'NODE'
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync, readFileSync, chmodSync, chownSync } from 'node:fs';
import { realpathSync } from 'node:fs';
const [composeFile, envFile, dockerBinary, group] = process.argv.slice(2), groupId = Number(group);
const keyFile = '/etc/zigue-host/client/key';
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o640, flag: 'wx' });
chmodSync(keyFile, 0o640); chownSync(keyFile, 0, groupId);
const config = { project: 'zigue', composeFile: realpathSync(composeFile), envFile: realpathSync(envFile), socketPath: '/run/zigue-host/control.sock', keyFile, stateDir: '/var/lib/zigue-host', dockerBinary, groupId };
writeFileSync('/etc/zigue-host/config.json', JSON.stringify(config), { mode: 0o600 });
let env = readFileSync(envFile, 'utf8');
env = /^ZIGUE_HOST_GID=.*$/m.test(env) ? env.replace(/^ZIGUE_HOST_GID=.*$/m, 'ZIGUE_HOST_GID=' + groupId) : env + '\nZIGUE_HOST_GID=' + groupId + '\n';
writeFileSync(envFile, env, { mode: 0o600 });
NODE
cat > /etc/systemd/system/zigue-host-control.service <<SERVICE
[Unit]
Description=Zigue narrow authenticated WAHA host control
After=docker.service
Requires=docker.service

[Service]
Type=simple
User=root
Group=zigue-host
ExecStart=$node_binary /usr/local/lib/zigue-host/host-control-service.mjs --config /etc/zigue-host/config.json
Restart=on-failure
RestartSec=5
RuntimeDirectory=zigue-host
RuntimeDirectoryMode=0750
# Preserve the directory inode mounted by the app across service restarts.
RuntimeDirectoryPreserve=yes
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=/run/zigue-host /var/lib/zigue-host

[Install]
WantedBy=multi-user.target
SERVICE
chmod 0644 /etc/systemd/system/zigue-host-control.service
systemctl daemon-reload
systemctl enable --now zigue-host-control.service
echo "Narrow host control installed; no key was printed."
echo "Recreate only the app with compose.yaml + compose.host.yaml to mount the socket/key."
echo "The initial trusted WAHA installation/image must already exist; ensure-waha never pulls/builds."
