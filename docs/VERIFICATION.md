# Release verification

This file separates the tests a release must pass from behavior that has not been exercised. Test data must be synthetic, the provider must be `mock`, and no real WhatsApp account may be paired.

## Current release status

For the exact release result, open the [CI runs](https://github.com/ReVG08/Zigue/actions/workflows/ci.yml) and select the run whose head SHA matches the commit being reviewed. A green result for another commit or branch is not evidence for this version.

| Check | Status for this release |
| --- | --- |
| Syntax and native/API suites | Run `npm run check` and `npm test`; see the matching CI run for the result. |
| Five-language catalog, placeholders, plurals and persistence checks | Included in the native/browser tests; see the matching CI run. |
| Browser journeys and visual review | Chromium journeys run in CI. Visual scope and limits are listed below; browser tests are not a hardware claim. |
| Linux x64 Compose build, health and persistence after container restart | Established only by a successful `compose-smoke` job for this commit. A Compose parse alone does not satisfy it. |
| Real WhatsApp pairing or delivery | Not enabled or tested; outside this release's mock validation. |
| Safari/iPhone hardware, installed PWA and native-tab favicon | No claim of coverage. |

The [Ubuntu CI workflow](../.github/workflows/ci.yml) runs the native tests, Chromium journeys and an isolated Compose smoke using synthetic data. Its actual result is the source of truth for that runner and commit. Local preparation did not execute Docker Compose; configuration parsing and a native two-phase restart smoke do not prove container execution. Source publication is separate from deploying a service.

## Reproduce

```sh
npm ci
npm run check
npm test
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

The Compose smoke uses `scripts/smoke-compose.mjs` in before/after phases around a controlled restart of the application container. The workflow contains the complete invocation and generates its own ephemeral configuration without printing secrets. It starts only this test project's mock application.

## Acceptance coverage

| Area | Behavior to assert |
| --- | --- |
| Localization | pt-BR is the default; en/es/ru/id have complete message keys and compatible placeholders. User preference persists through reload and separate sessions. Login/setup device choice works before authentication. |
| Data boundaries | Changing language leaves custom names, labels, prompts, entered content, attachments and conversation text untouched. White-label identity still applies in all themes. |
| Dates and schedules | UI language changes formatting only. Business IANA time zone, stored UTC instants and existing scheduled jobs remain unchanged. |
| Time-zone regression | Schedule at 23:55 on 17 December 2026 in `America/Sao_Paulo` = `2026-12-18T02:55:00.000Z`; switch pt-BR to id, reload with browser `Asia/Jakarta` and server UTC; display according to business-zone policy and dispatch once using a controlled clock. |
| Editor | Visible edge conditions, draft/publication isolation, global-trigger priority, basic mobile authoring and selection without a false dirty flag. |
| Order collection | One grouped card, typed sequential steps, stable labels and a single FIFO record; invalid text does not satisfy photo/PDF, and originals require authentication. |
| Example journeys | Pet and flower flows, optional text/media, invalid responses, refresh, repeated events, preserved entry order and clarification cycles. |
| Finalization | Human-written message; failure leaves the order open; success follows only the configured finalization output and only once; manual pause holds the continuation. |
| Human control | Takeover prevents collection from advancing and holds scheduled output. Return may continue or deliberately restart, preserving history and cancelling obsolete work. |
| Users | Individual login, temporary-password change, full-access warning, deactivation revoking sessions and final active-user protection. |
| Calendar | Internal links to the correct order, UTC persistence, resource collision checks, editing/cancellation and no external calendar creation. |
| Visual review | Real screenshots at 360/390/430 CSS px and desktop, Cyrillic overflow checks, inbox/editor/order/settings, all three themes, approved wordmark and reduced motion. |

Screenshots published in [the main README](../README.md) are generated from a fresh, isolated mock instance. They contain synthetic people, content and files. Browser test traces and private local execution artifacts are not public product assets.

## Security and publication review

Before public publication, review the complete intended tree and history, not only the latest diff:

- Preserve MIT and dependency notices.
- Keep only placeholder values in `.env.example`; exclude real `.env`, sessions, databases, dumps, uploads, private media, caches and backups.
- Use only generated synthetic fixtures and screenshot data.
- Confirm the intended repository owner, remote and branch. Do not force-push or overwrite unrelated remote work.
- Verify the public commit, README, license, documentation and CI result after a successful push.

HTTP coverage should include HMAC over raw webhook bytes, private media authentication, type/size validation, URL/traversal rejection, photo captions, unavailable media and re-delivery after restart. Session revocation must also reject a request whose body only finishes after deactivation.

## Scope limits

WAHA/WEBJS fixtures and documentation checks do not prove delivery through a connected engine. The optional gateway profile has no paired account, published gateway port or Internet route. Real outbound operations remain blocked.

The calendar covers internal delivery/pickup/deadline events, not a full booking product or an external integration. Catalog, support tickets and quotations remain proposals. There is no separate referenced subflow call/return stack.

The app uses a single local SQLite data directory. All active users have full access. The app does not provide RBAC, disk encryption, automatic media expiry or a storage recovery guarantee. A green CI run does not establish production readiness for a specific VPS.
