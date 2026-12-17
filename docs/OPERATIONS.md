# Operating a Zigue instance

This guide covers the packaged application and its local mock provider. It does not deploy an instance or pair a WhatsApp account.

## Prerequisites and first run

Use Docker Engine/Desktop with Compose v2. Check free disk space before downloading or building images. The application image is pinned by version and digest in `Dockerfile`; changing the runtime should be a reviewed upgrade.

Generate configuration once with Node.js 24:

```sh
node scripts/setup-env.mjs
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

The generator creates a new `.env` with restrictive permissions, random values and no secret output. It never replaces an existing file. The public `.env.example` contains placeholders, not usable credentials.

Open the configured `PUBLIC_ORIGIN` and create the initial account. The default listen address is loopback; source publication does not expose the app to the Internet.

## Configuration and access

Keep `PUBLIC_ORIGIN` equal to the origin used in the browser, including a non-default port. If an authorized deployment uses an HTTPS reverse proxy, configure that HTTPS origin. Keep the app and optional gateway behind the intended private boundary.

Compose connects `app` to a standard `frontend` bridge so its HTTP port can be published on host loopback, and to the internal `backend` network. The optional WAHA service connects only to `backend`, with no published port or outbound Internet route. The host binding remains loopback; the frontend bridge does not make the app a public deployment.

Every active account has full access to all modules, users and private files. There is no RBAC. A temporary password is changed at first login. Disabling an account revokes its sessions; the final active account is protected from deactivation. There is no public signup, SMTP dependency or email password recovery.

Uploaded conversation media requires an authenticated session, including original downloads. The instance's current name, theme, palette and logo are public so the login page can display them. Use only public branding assets there.

## Persistence

One application process owns one private `DATA_DIR`. Compose mounts the `zigue_data` named volume at `/app/data`; the actual Docker volume name also includes the Compose project name. Inspect this installation's volume rather than assuming a name from another project.

```sh
docker compose ps
docker compose config --volumes
```

State includes SQLite files for runtime/authentication/appearance, private media and uploaded branding. Back up the whole data directory. Do not copy only one `.sqlite` file or copy live WAL files independently. Do not share the directory between replicas or put it on a network filesystem.

## Private backup

For a consistent backup, stop the app and copy all data to a private location outside the checkout. Save `.env` separately with the same care as credentials. Example for a local Compose installation:

```sh
umask 077
backup_dir="$HOME/zigue-backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup_dir"
docker compose stop app
docker compose cp app:/app/data "$backup_dir/data"
cp .env "$backup_dir/.env"
docker compose start app
```

Check the backup files and protect access to that directory. Backups can contain personal information, password hashes, sessions and media; do not attach them to issues or commit them.

To restore, stop the app, preserve its current data separately, restore the full saved directory to the correct volume and restore its configuration. Ensure the container's user can read and write the restored directory (`uid 1000` in the current Dockerfile). Start the app and verify login, a saved conversation/order and an authenticated original download before discarding the previous copy.

Test recovery with synthetic data first. The app does not provide encrypted backups, an automatic retention policy or a recovery guarantee for a particular storage system.

## Upgrade

1. Choose a reviewed commit/release and read its changes.
2. Take a complete private backup with the app stopped.
3. Update the checkout without overwriting unrelated local changes.
4. Rebuild and recreate the app, keeping the data volume.
5. Verify health, login, the published flow version and saved records.

```sh
docker compose build app
docker compose up -d --wait app
docker compose ps
docker compose logs --tail=50 app
```

Never use `docker compose down -v` as an upgrade step. Do not reset Docker or remove another project's images/volumes to free space.

If an upgrade fails, stop the app. Restore the previous reviewed code/image and its matching complete backup if needed; do not assume an older binary can safely open an upgraded schema.

## Language, time and scheduled work

The UI language is a user preference; the unauthenticated language choice belongs to the device. Portuguese (Brazil) is the default. English, Spanish, Russian and Indonesian describe interface localization, not service availability in countries or regions.

Stored instants use UTC. Operational date display and calendar wall-time entry use the configured business IANA time zone, default `America/Sao_Paulo`. Changing language, browser time zone or server `TZ` does not change that setting or rewrite existing timestamps.

For a concrete check: `2026-12-17 23:55 America/Sao_Paulo` is `2026-12-18T02:55:00.000Z`. An Indonesian UI in a Jakarta browser displays it using the business-zone policy and Indonesian formatting. The instant and dispatch identity stay the same.

A scheduled message is persistent. Manual takeover holds automatic dispatches. Returning control may continue the existing execution or deliberately restart it; restarting cancels the old execution's pending work. Locale changes do neither.

## Health and the Linux smoke

The health endpoint is `GET /health`. The image and Compose file have healthchecks. A successful `docker compose config --quiet` validates configuration syntax; it does not run the app.

The Ubuntu x64 [CI workflow](../.github/workflows/ci.yml) builds the app, waits for a healthy container and runs the synthetic smoke in two phases around a controlled restart. The smoke preserves its verification state only in an ignored local artifact; it does not use a real account or a repository secret.

A green run is evidence for that runner/build. Before a VPS trial, verify its actual result and the intended host's requirements. Do not infer Docker readiness from native tests alone.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Browser cannot connect | Verify `docker compose ps`, health and the host port. Loopback binding is intentional; it is not a public URL. |
| Origin/security error on save | Check that `PUBLIC_ORIGIN` matches the browser's scheme, host and port. Do not disable origin validation. |
| Login rejected after a team account was disabled | Sessions were revoked intentionally. Use another active account; the final active account cannot be disabled. |
| Temporary account cannot access modules | Complete the required password change first. |
| A response does not advance collection | Confirm the expected type. Text or a “yes” answer does not satisfy a Photo or Document step. |
| Order remains open after finalization | A failed/pending send must not conclude it. Review the error and retry the same operation deliberately. |
| Scheduled work does not run during takeover | Manual control pauses automation. Return control explicitly; changing language does not resume it. |
| Dates look different after changing language | Formatting changes; the business time zone and stored instant must not. Check the visible business zone. |
| Old logo remains in an installed shortcut | Browser/OS install caches can outlive a page reload. Reinstall/update the shortcut if needed. No offline service worker is provided. |
| WAHA fails or a capability is absent | Check the exact Core release, engine and image architecture in [WAHA notes](WAHA.md). The shipped mock tests do not validate real delivery. |
| Docker cannot start or build due to storage | Check free space and Docker's storage location. Do not prune, reset or move unrelated data as an installation shortcut. |

Before sharing logs, review them for private content. Do not publish `.env`, cookies, credentials, dumps, actual contact messages or media.

## Boundaries

The optional WAHA profile is a lab definition with no paired account and no published gateway port. Current real outbound/pairing operations are blocked. WAHA is unofficial, and upstream changes or number restrictions remain possible.

No VPS, external calendar, payment service, AI model or live WhatsApp connection is provisioned by these instructions. See the [main README](../README.md), [Portuguese usage guide](README.pt-BR.md), [access configuration](CONFIGURATION.md) and [dependency notices](DEPENDENCIES.md).
