<!-- docs-pair: OPERATIONS -->
[English](../en/OPERATIONS.md) · [Português (Brasil)](../pt-BR/OPERATIONS.md)

# Backups, upgrades and troubleshooting

Run one application instance per complete local data directory. SQLite, media, accounts, branding and integration state belong to the same installation. Do not share that directory between replicas/network filesystems.

## Consistent private backup

Stop the app before copying the complete `DATA_DIR`, not one live SQLite file. Include runtime/authentication/appearance databases, media, logos, integration database **and matching key**. Save `.env` separately as a secret. Example for the default Compose deployment:

```sh
umask 077
backup_dir="$HOME/zigue-backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup_dir"
docker compose stop app
docker compose cp app:/app/data "$backup_dir/data"
cp .env "$backup_dir/.env"
docker compose start app
```

Keep the backup outside the checkout with restricted access. It can contain personal data, hashes, sessions and credentials. Do not publish it or remove `integrations.key`; an encrypted database without its key is not recoverable by resetting the app.

Restore while stopped, preserve current data separately first, copy the full matching backup/configuration and restore correct ownership (`uid 1000` for the packaged app). Verify login, records, original media, encrypted provider settings and active-provider state before discarding the old copy. Test recovery on synthetic data.

## WAHA and host-control backup

WAHA session volumes can contain authentication material. If a WAHA container exists and is in use, stop it before taking a consistent private copy; keep its sessions/media separately from the app data. For an existing default sidecar, after creating the private backup directory above:

```sh
docker compose stop waha
docker compose cp waha:/app/.sessions "$backup_dir/waha-sessions"
docker compose cp waha:/app/.media "$backup_dir/waha-media"
docker compose start waha
```

For a retired/removed sidecar the volumes remain, but `compose cp` needs an existing container. Use a reviewed offline volume export/restore procedure rather than starting, deleting or recreating a gateway automatically. External WAHA deployments need their own backup. Protect optional host-controller configuration/client keys and state separately; never put them in the repository.

## Upgrade

Choose a reviewed commit/release, back up first and update without overwriting unrelated local work. Keep persistent volumes:

```sh
docker compose build app
docker compose up -d --wait app
docker compose ps
docker compose logs --tail=50 app
```

For a mock-only installation, use the same `compose.mock.yaml` override used at creation. For a managed host bridge, retain its reviewed host override/client configuration. Never use `down -v` for an upgrade, reset Docker or delete another project's storage.

Verify health, login, published versions, saved orders, language/zone and provider readiness. Do not assume an older binary can open an upgraded schema; rollback may need the matching complete backup.

## Provider changes are not data migrations

Use the confirmed readiness workflow, not an environment edit or service restart, to change the active provider. Integration drafts are separate from active credentials. Meta commit precedes managed WAHA cleanup; missing host control leaves cleanup pending/manual. Preserve volumes/images and external gateways.

API acceptance is not delivery. Review uncertain sends before retrying; changing locale/restarting must not replay them or old provider work. Manual pause holds automation, including scheduled output.

## Time

UTC instants remain fixed. UI formatting and calendar wall-time input use the business IANA zone, default `America/Sao_Paulo`, independently of locale/browser/server `TZ`. `2026-12-17 23:55 America/Sao_Paulo` is `2026-12-18T02:55:00.000Z` even after switching to Indonesian in Jakarta. A controlled-clock test verifies one dispatch, not a real-time wait.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| App not reachable | Container health, loopback port and frontend network; Compose parse alone is not runtime proof. |
| Origin error | Match browser origin and `PUBLIC_ORIGIN`; keep validation enabled. |
| Revoked/temporary user blocked | Use an active account and complete required password change. |
| Required photo/PDF stays pending | Supply the real expected type; unavailable download/text is not an attachment. |
| WAHA QR/session unavailable | Gateway health, documented API key/webhook settings and session state; never expose its dashboard as a shortcut. |
| Meta not ready | Token/scopes/expiry, phone/WABA/app bindings, effective HTTPS callback and current local handshake revision. |
| Meta send blocked outside window | A verified recent inbound is required; do not bypass it with free text or an unapproved template. |
| Cleanup pending | Inspect optional host bridge ownership/service; retry controlled cleanup or retire external WAHA manually. |
| Send uncertain | Inspect provider acceptance before a deliberate retry; no automatic exactly-once promise. |
| Scheduled job waits | Human takeover pauses it; return control explicitly. |
| Old installed logo | Browser/OS shortcut metadata may require refresh/reinstallation; no offline worker is shipped. |

Review logs before sharing; do not include tokens, webhook bodies, cookies, challenge queries or actual contact media. See [installation](INSTALL.md), [security](SECURITY.md) and [verification](VERIFICATION.md).
