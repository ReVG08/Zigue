<!-- docs-pair: CONTRIBUTING -->
[English](../en/CONTRIBUTING.md) · [Português (Brasil)](../pt-BR/CONTRIBUTING.md)

# Contributing

Use a reviewed local branch and synthetic fixtures. Preserve deterministic behavior, user data, the approved brand, white-label overrides and the distinction between the core and optional modules.

## Development

Node.js 24 is required. Production has no npm dependencies; development installs provide Playwright. Keep browser/npm caches outside tracked files.

```sh
npm ci
npm run check
npm run check:docs
npm test
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

Use the explicit mock Compose override for no-phone work; never pair an account or send a real message just to validate a patch. Provider tests should inject fake HTTP services and controlled clocks. Do not alter another project's containers, keys or volumes.

## Changes and tests

Give a concrete trigger and before/after behavior. Add meaningful tests for state transitions, security or persistence; do not mirror trivial implementation details. Preserve deduplication, human pause, flow/model snapshots and provider-epoch checks.

Localization must use explicit UI calls with complete pt-BR/en/es/ru/id catalogs and compatible named placeholders/plurals. Never scan/translate arbitrary user data. Business IANA zone is independent of UI locale. Browser tests at 360/390/430 and desktop must consider Cyrillic expansion and all themes; do not claim real-device coverage from a viewport.

For provider changes, verify the exact upstream release/engine and source API. Keep credentials write-only, preserve raw-body signature checks and distinguish accepted/failed/uncertain sends. Do not add silent retries, fallback providers, account migration or destructive cleanup.

## Documentation and flows

Every full guide has an EN/PT counterpart with reciprocal top links. Update both with equivalent behavior, limits and shell commands. Run the doc checker for local links, anchors and command parity. Main README links English guides; Portuguese remains a full product/operator path, not only an index.

Flow import/export must stay declarative, versioned and whitelist-based. No eval, fetched URLs, secrets, recipient/customer/order/media export or automatic activation. Imported triggers stay disabled; authored text must be reviewed before sharing.

## Pull request checklist

Explain what changed, why and which checks actually ran. List unverified Docker/live-provider/device/systemd behavior honestly. Include only synthetic screenshots. Do not commit `.env`, databases, integration keys, sessions, media, dumps, caches, backups or private traces; review the full staged tree.

Contribute only code/content you have rights to provide. Zigue's own contributions use the existing [MIT license](../../LICENSE), **Copyright (c) 2026 Grupo RG Innovation Team**. Preserve third-party copyright/license notices; WAHA remains a separate upstream Apache-2.0 service. No contributor agreement or additional patent/ownership promise is introduced here.

Do not post secrets or customer records in public issues. Arrange a private maintainer channel for sensitive reports. See [security](SECURITY.md), [architecture](ARCHITECTURE.md) and [verification](VERIFICATION.md).
