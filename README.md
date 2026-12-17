[English](docs/en/README.md) · [Português (Brasil)](docs/pt-BR/README.md)

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/lockup-dark.svg">
  <img src="public/brand/lockup-light.svg" alt="Zigue" width="240">
</picture>
<h1>Deterministic conversations. Under your control.</h1>
<p>Open source, self-hosted conversation flows, an operator inbox and optional business modules. No AI.</p>
</div>

![Zigue conversations with synthetic contacts](docs/screenshots/inbox-en.png)

Zigue follows an explicit, versioned graph: send, ask, match a condition and follow a visible connection. Operators can take over and return control. Orders and the internal calendar are optional; the conversation editor/runtime is the core.

## Capabilities

| Area | Included |
| --- | --- |
| Flows | Draft/publication, visible edge conditions, numeric menus, typed questions, global triggers, literal variables and persistent progress/deduplication. |
| Inbox/mobile | One history per provider/contact, tags, manual takeover, explicit continue/restart, searchable mobile lists and full-screen chat. |
| Orders | Grouped labeled text/photo/PDF collection, FIFO reserved on entry, clarifications, private originals and human-written finalization. |
| Calendar | Internal order delivery/pickup/deadline events and resource conflict checks. |
| Providers | Local mock, official WAHA Core with authenticated in-app QR, and Meta Cloud API with protected validation and confirmed switching. |
| Instance | Individual full-access accounts, encrypted integration secrets, white-label identity and Glass/Neobrutalist/Classic themes. |
| Flow files | Previewed UTF-8 versioned JSON export/import as independent drafts, without customer records, media or configuration secrets. |

Catalog, support tickets and quotations remain proposals. No campaigns, AI service or automatic number migration is provided.

## Quick start

Requires Node.js 24 and Docker Engine/Compose v2. Check image architecture and free space first.

```sh
git clone https://github.com/ReVG08/Zigue.git
cd Zigue
node scripts/setup-env.mjs
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

Open [http://localhost:3210](http://localhost:3210), choose a language and create the first local account. There is no default password. Compose starts official WAHA Core empty; authenticated Settings → WhatsApp prepares/reuses the session and shows its private QR. Pair only an authorized account. The gateway API/dashboard is not publicly exposed.

For tests **without a phone or WAHA**, use the explicit mock override:

```sh
docker compose -f compose.yaml -f compose.mock.yaml config --quiet
docker compose -f compose.yaml -f compose.mock.yaml up --build -d --wait app
```

Native `npm start` defaults to mock and needs no frontend build/production npm dependencies. The setup generator creates private random secrets without printing them and preserves existing `.env`. Publish only the placeholder [environment example](.env.example).

See [installation](docs/en/INSTALL.md) for official amd64/arm64 images, HTTPS and the optional Linux host bridge. The app never gets Docker's socket. A provider's acceptance ID is not a delivery receipt; uncertain sends require controlled review, not automatic retry.

## Provider switching

WAHA uses its documented Core API and WEBJS. Meta has separate write-only settings, token/scopes/phone/WABA/app/callback checks and a same-revision verified HTTPS handshake. Readiness expires; a separate confirmation revalidates before activating Meta.

Only after that commit may a narrow optional host bridge retire this installation's managed WAHA container. Images, volumes, conversations and orders are preserved. External WAHA is untouched; unavailable cleanup stays pending/manual. Returning to WAHA is explicit and requires a working authorized session. No historical replay or silent fallback occurs.

Free-form Meta sends require a verified inbound within the 24-hour window; no automatic template bypass exists. See [provider operations](docs/en/INTEGRATIONS.md), [WAHA](docs/en/WAHA.md) and [Meta](docs/en/META.md). Implemented adapters/fake tests do not prove a live account's delivery or regional availability.

## Language, identity and time

The UI supports **Português (Brasil)** by default, **English, Español, Русский and Bahasa Indonesia**. The choice persists per user; login/setup can save a device preference. These are interface languages, not service-coverage promises. Stored messages, names, custom labels and conversations remain untouched.

Dates use the configured business IANA zone, default `America/Sao_Paulo`, with UTC instants stored independently. Changing language or browser/server zone does not reschedule anything. **17 December 2026, 23:55 São Paulo** remains **18 December 2026, 02:55 UTC**.

![Visual editor with synthetic content](docs/screenshots/editor-en.png)

<p align="center">
  <img src="docs/screenshots/mobile-en.png" alt="Mobile synthetic conversation list" width="260">
  <img src="docs/screenshots/mobile-chat-en.png" alt="Full-screen synthetic conversation" width="260">
</p>

## Security and operation

All active users have full access; no RBAC/public signup exists. Sessions, raw-body webhook signatures, upload types/sizes and private downloads are validated. Provider secrets are write-only and encrypted locally; back up the matching integration database/key with the complete stopped data directory.

Before upgrades, take a private complete backup and preserve volumes. Never use `down -v` as an upgrade step. See [backups/upgrades/troubleshooting](docs/en/OPERATIONS.md), [security](docs/en/SECURITY.md) and [configuration](docs/en/CONFIGURATION.md). Publishing source does not deploy a VPS, reverse proxy, certificate or real account.

![Structured order with a synthetic photo](docs/screenshots/order-en.png)

## Guides in English

[Product](docs/en/PRODUCT.md) · [Install](docs/en/INSTALL.md) · [Operators](docs/en/OPERATORS.md) · [Architecture](docs/en/ARCHITECTURE.md) · [Modules](docs/en/MODULES.md) · [Runtime/API contract](docs/en/CONTRACT.md) · [Integrations](docs/en/INTEGRATIONS.md) · [Security](docs/en/SECURITY.md) · [Operations](docs/en/OPERATIONS.md) · [Configuration](docs/en/CONFIGURATION.md) · [WAHA](docs/en/WAHA.md) · [Meta](docs/en/META.md) · [Flow/mobile behavior](docs/en/MOBILE.md) · [Design](docs/en/DESIGN.md) · [Brand](docs/en/BRAND.md) · [Verification](docs/en/VERIFICATION.md) · [Dependencies](docs/en/DEPENDENCIES.md) · [Contributing](docs/en/CONTRIBUTING.md).

Every guide has a full Portuguese counterpart linked at the top.

## Checks and license

```sh
npm ci
npm run check
npm run check:docs
npm test
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

Use the [CI run for the exact commit](https://github.com/ReVG08/Zigue/actions/workflows/ci.yml). Compose parsing/native tests do not prove container execution or VPS readiness. Chromium viewports do not prove Safari/iPhone, installed PWA or live provider behavior. Screenshots above use English UI, a fresh mock instance and generated synthetic people/files.

Own code/assets use [MIT](LICENSE), **Copyright (c) 2026 Grupo RG Innovation Team**. WAHA remains a separate official upstream Apache-2.0 service; other software/services retain their [licenses and terms](docs/en/DEPENDENCIES.md).
