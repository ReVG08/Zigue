<!-- docs-pair: VERIFICATION -->
[English](../en/VERIFICATION.md) · [Português (Brasil)](../pt-BR/VERIFICATION.md)

# Verification contract and limits

Use the [CI run](https://github.com/ReVG08/Zigue/actions/workflows/ci.yml) whose head SHA matches the commit being reviewed. A green run for another branch/commit is not evidence for this version. Publishing code is separate from deploying a service.

## Reproduce local checks

```sh
npm ci
npm run check
npm run check:docs
npm test
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

CI runs native/API/localization tests, Chromium journeys and isolated Linux x64 Compose/mock restart checks. Additional provider/image/host-control fixtures validate their declared boundaries. Inspect actual job results; a Compose parse, successful fake response or registry manifest is not a running-container/live-account proof.

Local preparation did not run a real WhatsApp account, Meta account/token, number migration or systemd-managed production host. Actual host installation, authorized pairing and end-to-end delivery remain separate tests. No Safari/iPhone hardware, installed PWA or native-tab favicon claim is made.

## Required acceptance areas

| Area | Assert |
| --- | --- |
| Core/Orders | Four visible edge choices; grouped collection/labels; invalid types, photo/PDF/captions, refresh/re-delivery, FIFO and clarification cycles; module off still supports conversations. |
| Human control | Takeover stops collection/triggers/scheduled output; continue/restart are explicit; finalization failure stays open, success follows only its configured edge once. |
| Localization/time | Complete five-locale keys/placeholders/plurals; user/device persistence; custom content unchanged; business zone independent of locale/browser/server. |
| Zone regression | 23:55 on 17 Dec 2026 São Paulo remains `2026-12-18T02:55:00.000Z` after pt-BR→id, Jakarta browser and UTC server; controlled-clock dispatch runs once. |
| UI/brand | Chromium 360/390/430 and desktop, Cyrillic expansion, all three themes, white-label persistence and approved single-Z wordmark. |
| Accounts/security | Temporary password, full-access notice, revocation including late request bodies, last active-user protection, private files and strict uploads. |
| WAHA | Official Core/version/engine provenance, empty/bootstrap-safe session, private QR, signed events, scoped media, real types/captions and uncertain-send handling with fake services. |
| Meta | Raw HMAC, phone/WABA filtering, batched messages, token/scopes/expiry/binding/callback/handshake checks, 24-hour window, approved-template constraints and no automatic registration. |
| Switching/outbox | Same-revision readiness/expiry, serialized revalidation/confirmation, one epoch commit, no historical replay, old pending work cancelled and external WAHA untouched. |
| Host bridge | Fixed managed service, authenticated Unix client, root-owned configuration, no Docker socket/arbitrary commands; no image/volume deletion and honest pending cleanup. |
| Flow files | UTF-8/version/whitelist/limits, private-data exclusion, full preview, independent draft/ID mapping, disabled triggers and no activation side effects. |
| Docs/license | Equivalent EN/PT guides, reciprocal links/anchors and identical shell commands; own MIT copyright and separate third-party notices. |

## Safe evidence

Only synthetic people, credentials, files and fake provider responses belong in tests. README screenshots use a fresh mock instance, not a customer's data. Keep private traces, data directories, outbox state, tokens, key files and session volumes out of public artifacts.

Review the complete intended tree/history before publication. Confirm the repository owner/remote, avoid force/overwriting unrelated work, then verify public commit, README, license, documentation and CI. Source availability alone does not establish VPS readiness or live-provider reliability.

See [contributing](CONTRIBUTING.md), [security](SECURITY.md), [installation](INSTALL.md) and [provider limits](INTEGRATIONS.md).
