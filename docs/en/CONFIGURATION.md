<!-- docs-pair: CONFIGURATION -->
[English](../en/CONFIGURATION.md) · [Português (Brasil)](../pt-BR/CONFIGURATION.md)

# Instance, user and provider configuration

Use the placeholder [environment example](../../.env.example), not another installation's secrets. `scripts/setup-env.mjs` generates a private `.env` without printing values and preserves an existing file. Native startup defaults to mock; the packaged Compose deployment selects WAHA. Use the explicit mock override for tests.

| Setting | Meaning |
| --- | --- |
| `HOST`, `PORT` | Native bind and host-facing port; Compose publishes only loopback. |
| `PUBLIC_ORIGIN` | Exact browser origin allowed for mutations; use the authorized HTTPS origin behind a proxy. |
| `DATA_DIR` | Private complete persistent state directory. |
| `PROVIDER` | Initial transport selection; do not use environment edits as a live cutover mechanism. |
| `WEBHOOK_SECRET`, `WAHA_API_KEY` | Separate webhook/API secrets, never browser-visible values. |
| `WAHA_URL`, `WAHA_SESSION`, `WAHA_IMAGE` | Gateway origin, session and official architecture-specific image. |
| `ZIGUE_HOST_SOCKET`, `ZIGUE_HOST_KEY_FILE`, `ZIGUE_HOST_GID` | Optional narrow host-control bridge, not Docker-socket access. |

## Local accounts

Create the first account with a password of at least 12 characters; there is no default password. Access usernames use 3–40 ASCII letters/digits/dot/hyphen/underscore and are case-normalized.

Every active account has full access, including users, private records and integrations. There is no RBAC or public signup. New team accounts use a locally chosen temporary password that must be replaced at first login. Deactivation revokes sessions; the final active account cannot be deactivated. No SMTP/password-recovery service is provided.

## Language and time

The five UI locales are pt-BR (default), en, es, ru and id. Guest choice belongs to the device; authenticated choice persists per user and is returned in the public user object. `PATCH /api/account/locale` requires a valid session, origin and mutation header and rejects unsupported values/revoked sessions.

Locale does not translate stored names, flow messages, free labels or conversations. `settings.businessTimezone` is independent, default `America/Sao_Paulo`. Stored instants remain UTC; calendar wall times and display use the business zone. A server running in UTC and a Jakarta browser do not move a saved São Paulo appointment.

## Appearance and business values

Glass is the default, with Neobrutalist and Classic alternatives. Preview is browser-local; saving applies name/logo/theme/font/palette to the instance. Reset preserves business and integration data. Only current public branding is exposed before login. Uploads accept validated PNG/JPEG/WEBP up to 512 KiB, not SVG/HTML/arbitrary CSS.

The platform name is separate from `empresa.nome`. Business variables are literal values with units/fallbacks; order delivery estimates capture a snapshot rather than silently adopting later defaults.

## Protected integration settings

Use Settings → WhatsApp for provider setup, validation and explicit activation. Secrets are write-only; blank secret inputs retain the saved value. Meta draft credentials are separate from the active snapshot. Saving a draft does not switch traffic. Readiness is revision-bound and expires; activation revalidates and requires confirmation.

Integration secrets use an encrypted local vault. Back up its database and key with the complete data directory; losing the key is not solved by silently resetting the store. See [integrations](INTEGRATIONS.md), [security](SECURITY.md) and [operations](OPERATIONS.md).
