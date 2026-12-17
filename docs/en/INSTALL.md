<!-- docs-pair: INSTALL -->
[English](../en/INSTALL.md) · [Português (Brasil)](../pt-BR/INSTALL.md)

# Installation and first connection

Use an authorized host with Node.js 24, Docker Engine/Compose v2, sufficient disk/RAM and a reviewed checkout. The packaged app is one local SQLite instance; do not share its data directory between replicas. A source push does not deploy this service.

## Default Compose: WAHA Core

```sh
git clone https://github.com/ReVG08/Zigue.git
cd Zigue
node scripts/setup-env.mjs
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

This composition selects WAHA and starts the official Core sidecar **empty**, without automatically creating a session, printing QR or publishing its API/dashboard. App HTTP is bound to `127.0.0.1:3210`; update `PUBLIC_ORIGIN` if the browser origin changes. The setup script creates a private `.env` with new random secrets and preserves an existing file.

Open the app, choose a UI language and create the first local account; there is no default password. Use Settings → WhatsApp → Prepare WAHA Core and explicitly confirm ownership/management. Show pairing QR displays it inside authenticated Zigue. Pair only an account you are authorized to use; activation requires session `WORKING`. No live pairing was performed by automated tests.

The default gateway image is the official amd64 2026.11.1 release. On arm64, configure the official arm image/tag/digest before starting; see [dependencies](DEPENDENCIES.md). Do not assume emulation or change only a tag.

## No-phone mock installation

Use the explicit override consistently for development/CI; it disables WAHA startup/pull and selects mock:

```sh
node scripts/setup-env.mjs
docker compose -f compose.yaml -f compose.mock.yaml config --quiet
docker compose -f compose.yaml -f compose.mock.yaml up --build -d --wait app
```

Open Simulator and use only synthetic contacts/files. Native development also defaults to mock:

```sh
node scripts/setup-env.mjs
npm start
```

The native UI needs no frontend build or production npm dependency installation. Do not point test scripts at an existing real-data instance.

## Optional managed host control

This is a separate **Linux root/systemd/rootful-Docker** installation, not a web-app privilege. Node 24, Docker and the initial trusted WAHA image/installation must already exist; ensure operations never pull/build.

Place the reviewed checkout/configuration under a canonical root-owned path such as `/opt/zigue`. Deployment files and every parent must be root-owned and not group/other-writable; symlinks are rejected. Run on the intended host only:

```sh
sudo bash /opt/zigue/scripts/install-host-control.sh --compose-file /opt/zigue/compose.yaml --env-file /opt/zigue/.env
cd /opt/zigue
sudo docker compose -f compose.yaml -f compose.host.yaml up -d app
```

The installer creates `zigue-host-control.service`, a root-owned fixed configuration, a private client key and `ZIGUE_HOST_GID` in the selected env file without printing the key. The app receives read-only mounts for the narrow Unix socket/client key, never Docker's socket or sudo. Only the fixed `zigue` project/`waha` service is manageable.

After confirmed Meta activation, managed cleanup may stop/remove that sidecar while preserving images/volumes. Without a working bridge, cleanup stays pending/manual. An external WAHA is never removed by this helper. Actual systemd installation and a production host are separate validation steps; do not weaken ownership checks.

## HTTPS, Meta and readiness

Meta needs an authorized public HTTPS callback to `/api/webhooks/meta`, protected account settings and explicit validation/subscription/activation. Configure a reviewed reverse proxy and matching `PUBLIC_ORIGIN`; do not expose WAHA as a shortcut. Zigue does not provision DNS, certificates, a VPS or Meta account/number migration.

Check actual CI for the selected commit, including Linux Compose health/restart and official Core-image checks. A successful configuration parse or native test alone does not establish container/live-provider readiness. See [integrations](INTEGRATIONS.md), [operations](OPERATIONS.md), [security](SECURITY.md) and [verification](VERIFICATION.md).
