<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/lockup-dark.svg">
    <img src="public/brand/lockup-light.svg" alt="Zigue" width="240">
  </picture>
  <h1>Conversation flows. Predictable outcomes.</h1>
  <p>Open source, self-hosted conversation automation with a visual editor, an inbox and optional business modules. No AI.</p>
  <p><a href="docs/README.pt-BR.md">Guia em português</a> · <a href="#quick-start">Quick start</a> · <a href="docs/OPERATIONS.md">Operations</a> · <a href="https://github.com/ReVG08/Zigue/actions/workflows/ci.yml">CI</a> · <a href="LICENSE">MIT license</a></p>
</div>

![Zigue inbox with synthetic conversations](docs/screenshots/inbox-en.png)

Zigue runs explicit, versioned conversation graphs: send a message, ask a question, match a response and follow a visible connection. An operator can take over at any point. The built-in simulator works without a phone, a WhatsApp account or an external service.

The current release uses a local mock transport. The optional WAHA adapter is isolated behind a provider interface; real WAHA outbound delivery and account pairing remain blocked. There are no campaigns or bulk-message features.

## What you can do

| Area | Included |
| --- | --- |
| Flow editor and runtime | Draft/publish, visible edge conditions, numeric text menus, typed questions, global triggers, variables, persistent sessions and event deduplication. |
| Inbox | One conversation per contact/provider, history, tags, manual takeover and explicit continue/restart when returning control. |
| Orders — optional | A single **Create order** card collects a sequence of messages, photos and documents into one versioned record. FIFO numbers are reserved on entry; waiting customers do not block ready orders. |
| Order operations | Private media and original downloads, structured labels, clarification cycles, assignments and a human-written finalization message. Collection complete and order finalized have separate flow outputs. |
| Internal calendar — optional | Delivery, pickup and deadline events linked to orders, conflict checks for overlapping resource slots and cancellation without deletion. |
| Scheduled messages | Persistent delays, controlled cancellation and pause during manual control. An idempotent dispatch does not run twice after a restart. |
| Instance and team | Individual local accounts, session revocation, white-label branding and Glass, Neobrutalist and Classic themes. |
| Mobile operation | Searchable conversation list, full-screen chat, order and calendar details, and basic flow authoring under **More → Flows**. The advanced map remains optional. |

Catalog, support tickets and quotations are extension proposals, not implemented modules.

### Interface languages

The interface supports **Português (Brasil)** — the default — **English, Español, Русский and Bahasa Indonesia**. Choose a language on login/setup for that device or while signed in for your account.

Language affects interface text, date/number formatting and plurals. It does **not** translate business names, custom field labels, flow messages, entered content or conversation history. These are interface languages, not promises of regional service availability.

The business time zone is separate from language and browser/server time zones. See [time and scheduling](#time-and-scheduling).

## Quick start

Requirements: Docker Engine or Docker Desktop with Docker Compose v2, and Node.js 24 for the one-time local configuration script. The application image includes its own Node runtime.

```sh
git clone https://github.com/ReVG08/Zigue.git
cd Zigue
node scripts/setup-env.mjs
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

Open **[http://localhost:3210](http://localhost:3210)**. Choose the interface language and create the first local account. There is no default password; use at least 12 characters.

The setup script creates a private `.env` with new random secrets, without printing their values. It preserves an existing file. Commit only the placeholder [.env.example](.env.example).

Only `app` starts by default. Its port is bound to loopback, and its data is kept in a named volume. The image runs as an unprivileged user with a read-only image filesystem, a writable data volume and a healthcheck.

```sh
docker compose logs --tail=50 app
docker compose stop app
docker compose start app
```

Stopping or recreating the container preserves data. **Do not use `docker compose down -v` to upgrade or stop an installation you want to keep.**

For a first experiment, use only the simulator and synthetic files. The mock provider needs no WhatsApp number, WAHA session or network access.

> **Verification boundary:** a successful Compose parse is not a container smoke test. The Ubuntu x64 CI workflow builds the app, checks health and verifies order persistence across a container restart with the mock provider. Check its actual result before a server trial; local native tests alone do not establish Docker or VPS readiness.

### Run directly with Node

No frontend build or production npm dependencies are required.

```sh
node scripts/setup-env.mjs
npm start
```

The server listens on `127.0.0.1:3210` by default. Node.js 24 is required for `node:sqlite`. Development/browser-test dependencies are separate.

## A first flow

1. Open **Flows**, choose an example or create a flow.
2. Add **Send message**, **Ask**, **Create order**, human handoff or other supported cards.
3. Connect outputs to destinations. An **Ask** card waits for a new input; click an edge to set its condition, such as exact response `1` or `2`.
4. Save a draft, publish it and test with a synthetic contact in **Simulator**.

A message card sends and follows its automatic connection; an ask card waits. Without a matching edge or configured fallback, invalid input does not advance. Global triggers run before local options only while automation is active. There are no mandatory shortcuts.

Published versions are fixed for conversations that have already started. Editing a draft does not rewrite an active session, an existing order or its field labels. Flow content and response matching are authored by the business and are independent of the interface language.

![Visual flow editor with synthetic content](docs/screenshots/editor-en.png)

<p align="center">
  <img src="docs/screenshots/mobile-en.png" alt="Mobile conversation list with synthetic contacts" width="260">
  <img src="docs/screenshots/mobile-chat-en.png" alt="Full-screen mobile conversation with synthetic content" width="260">
</p>

### Orders are an optional module

The flow editor and runtime are the core. Switch Orders off and you can still run complete price, support or information flows, use the inbox and test in the simulator. Existing orders remain available in storage; automatic creation stops.

One **Create order** card holds an ordered list of collection steps. Each step has exactly three authoring fields: the message to send, the expected type (**Message**, **Photo** or **Document/PDF**) and a free label for the order record. A wrong type neither advances nor overwrites a previous answer. Connect the card's **After collection** and **After finalization** outputs independently.

The order number is reserved when collection begins. It stays predictable while another, later order becomes ready first. Operators can inspect all answers and media, request clarifications and explicitly finalize an order with a message they write. A failed send leaves the order open; repeating the same confirmed operation does not duplicate it.

![Order detail with a labeled synthetic photo and original download](docs/screenshots/order-en.png)

## Configuration

Copy no real credentials into the repository. [`.env.example`](.env.example) documents the supported environment settings; [the operations guide](docs/OPERATIONS.md) explains backups, upgrades and access boundaries.

| Setting | Purpose |
| --- | --- |
| `HOST`, `PORT` | Native listen address and host-facing port. Compose keeps the application port internal and binds the host port to loopback. |
| `PUBLIC_ORIGIN` | Exact browser origin allowed for mutations. Update it when changing the port or placing the app behind HTTPS. |
| `DATA_DIR` | Private persistent directory; Compose uses `/app/data` on a named volume. |
| `PROVIDER` | Defaults to `mock`. Keep this for tests without a number. |
| `WEBHOOK_SECRET` | Random webhook authentication secret generated locally. |
| `WAHA_URL`, `WAHA_API_KEY`, `WAHA_SESSION`, `WAHA_IMAGE` | Optional gateway settings. They are unused by the mock provider. |

All active users have **full access**, including users, private media and instance settings. There is no role-based access control or public signup. New team accounts receive a locally chosen temporary password and must replace it on first login; SMTP is not required. Deactivation revokes sessions, and the last active user cannot be deactivated.

Business variables such as `{{empresa.nome}}` and `{{entrega.prazo_estimado}}` can be inserted into flow messages. Values are literal data, not executable code. Missing variables require a configured fallback or produce a readable error. Orders preserve the delivery estimate captured when they were opened; changing the current business default does not silently change old commitments.

### Time and scheduling

Instants are stored as UTC timestamps. Operational dates and calendar input use the configured business IANA time zone, defaulting to **`America/Sao_Paulo`**. The interface language changes formatting, not the business time zone or the stored instant.

For example, **17 December 2026 at 23:55 in São Paulo** is **18 December 2026 at 02:55 UTC**. Switching the UI from Portuguese to Indonesian, reloading in a Jakarta browser or running the server in UTC must preserve that instant and display it according to the same business-zone policy. A due synthetic dispatch still runs once. Ambiguous or nonexistent daylight-saving wall times are rejected rather than silently shifted.

The calendar is internal. There is no Google Calendar, Outlook or regional service integration.

## Architecture

```mermaid
flowchart LR
    UI["Web UI · desktop and mobile"] --> API["Node HTTP API"]
    API --> Runtime["Versioned deterministic runtime"]
    Runtime --> SQLite["Private SQLite state"]
    API --> Files["Private media and branding"]
    Runtime --> Provider["Provider interface"]
    Provider --> Mock["Local mock transport"]
    Provider -. optional adapter .-> WAHA["WAHA gateway"]
```

A single Node process owns a local SQLite data directory. Conversation progress, flow/model versions, deduplication, order collection, sessions and scheduled work persist locally. Media originals stay private and require an authenticated download. Do not share one data directory between replicas or use a network filesystem.

There is no AI model, inference service, prompt interpretation or AI API key in the product. Conditions are explicit rules.

### WAHA is optional and unofficial

WAHA is an unofficial WhatsApp HTTP API, not a Meta service. Its capabilities vary by release and engine; changes upstream can break behavior or restrict a number. Use only authorized accounts and data. Zigue does not provide protection bypasses or evasion mechanisms.

The app joins the standard `frontend` bridge for its loopback-published HTTP port and the internal `backend` network for the optional provider. The WAHA gateway joins **only `backend`**: no gateway port is published, no real session is created and that network has no outbound Internet route. This is a lab definition, not an operational connected WhatsApp deployment. The current app blocks real WAHA outbound finalization and pairing; mock tests are not proof of delivery through WhatsApp.

Review [WAHA capabilities and limits](docs/WAHA.md) before changing the provider. Choose an official image for the host architecture and verify its tag/digest. Do not assume a paid, engine-specific or version-specific feature is available in every Core installation.

## Security and operations

- Local passwords use salted hashes; authenticated cookies are not readable by JavaScript.
- Mutations validate origin and use an application header. WAHA webhooks require an independent HMAC signature.
- Uploads have a size limit, a type allowlist and content validation. Conversation attachments and their original downloads remain private.
- Name/logo/theme information is intentionally public for the login screen. Do not upload private content as instance branding.
- `.env`, data directories, session files, media, dumps, caches and backups must stay outside Git and public image assets.

An Internet-facing trial needs an explicitly authorized host, HTTPS, a correct `PUBLIC_ORIGIN`, private backups and reviewed access. Publishing source does not deploy a service. See [operations](docs/OPERATIONS.md) for upgrade and recovery steps.

### Backups and upgrades

Stop the application before copying **all** of `DATA_DIR` to a private location outside the checkout, including authentication, state, media and branding. Protect `.env` separately. A single live SQLite file is not a complete backup.

Before an upgrade, take a consistent backup and select a reviewed commit/release. Rebuild and recreate the app while keeping its volume:

```sh
docker compose build app
docker compose up -d --wait app
docker compose ps
```

Verify login, a saved order/conversation and an authenticated original download. Do not run `down -v` or restore only part of an instance. See [backup, restore and upgrade procedures](docs/OPERATIONS.md#private-backup).

### Troubleshooting

| Symptom | First check |
| --- | --- |
| Cannot open the app | Check `docker compose ps`, its health and the loopback host port. A local binding is not a public URL. |
| Saving fails with an origin error | Match `PUBLIC_ORIGIN` to the browser's exact origin; keep validation enabled. |
| A photo/PDF step does not advance | Supply the expected file type. Text or “yes” is not an attachment. |
| Order remains open after sending | A failed/pending finalization must preserve it. Review the error before retrying. |
| Scheduled message waits during takeover | Return control explicitly; changing language does not resume automation. |
| Different date formatting | Check the business time zone; locale must not move the stored instant. |
| Container build or WAHA fails | Review [operations](docs/OPERATIONS.md#troubleshooting), image architecture and [provider limits](docs/WAHA.md). |

## Tests and CI

```sh
npm ci
npm test
npm run check
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

The [CI workflow](.github/workflows/ci.yml) runs on Ubuntu x64 with the mock transport and synthetic data. It covers native/API tests, browser tests and a Compose build/health/restart smoke. The smoke runs `scripts/smoke-compose.mjs` before and after a controlled `docker compose restart app`; no WhatsApp account or repository secret is needed.

To regenerate the documentation images after installing the browser, run `PLAYWRIGHT_BROWSERS_PATH=.cache/playwright node scripts/capture-readme.mjs`. The script creates a fresh mock instance, generates its own synthetic media and removes its temporary data after capture.

Local checks and a green workflow only cover the tested environment. They do not prove real WhatsApp delivery, Safari/iPhone behavior or production readiness for a particular VPS.

## Documentation

| Guide | Language |
| --- | --- |
| [Complete usage guide](docs/README.pt-BR.md) | Português (Brasil) |
| [Operations, backups and troubleshooting](docs/OPERATIONS.md) | English |
| [Runtime and flow contract](docs/CONTRACT.md) | Português (Brasil) |
| [Modules and extension boundaries](docs/MODULES.md) | Português (Brasil) |
| [Accounts and configuration](docs/CONFIGURATION.md) | Português (Brasil) |
| [Mobile behavior](docs/MOBILE.md) | Português (Brasil) |
| [Brand kit](docs/BRAND.md) | Português (Brasil) |
| [WAHA capabilities](docs/WAHA.md) | Português (Brasil) |
| [Dependencies and licenses](docs/DEPENDENCIES.md) | Português (Brasil) |
| [Release verification](docs/VERIFICATION.md) | English |

## License

Zigue's own code, vector assets and synthetic examples are licensed under [MIT](LICENSE). Dependencies and the separate WAHA service retain their own licenses and terms; see [dependency notices](docs/DEPENDENCIES.md).

The screenshots above are captured from the running application with synthetic names, files and conversations. They contain no customer records, real WhatsApp sessions or private instance data.
