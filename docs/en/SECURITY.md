<!-- docs-pair: SECURITY -->
[English](../en/SECURITY.md) · [Português (Brasil)](../pt-BR/SECURITY.md)

# Security and data handling

The app assumes a trusted host and authorized operators. Every active local user has full access; there is no RBAC, public signup or email recovery. Do not treat instance-level access as separation between departments. All active users can replace integration credentials and manage provider activation; saved secret values are never read back to them.

## Accounts and API

Passwords use salted hashes and authenticated cookies are HttpOnly. Temporary team passwords must change at first login. Deactivation revokes sessions, including requests whose bodies finish after revocation; the last active account is protected.

Mutations validate origin, JSON and the application header. Set `PUBLIC_ORIGIN` to the actual browser origin. Webhooks do not use UI cookies: WAHA validates raw-body HMAC SHA-512, Meta raw-body HMAC SHA-256 plus configured phone/WABA identity. Meta's GET challenge validates the verify token and marks only the current configuration revision.

Do not log credentials, cookies, full webhook bodies or challenge query strings. The verify token may appear in Meta's verification query; configure reverse-proxy logging accordingly. Zigue does not log the full request URL, headers or body for this protocol. At the HTTPS proxy, redact or disable access-log query strings for `/api/webhooks/meta`.

## Secrets and files

Integration secrets are write-only to the UI and AES-256-GCM encrypted in `integrations.sqlite`. The random local `integrations.key` is mode 0600; database/key live in the private data directory. Preserve them together. A missing key with an existing encrypted database fails closed rather than silently resetting credentials.

This protects stored integration values but is not a guarantee against a host/app compromise that can read the key. Other state/media are private filesystem data, not application-encrypted customer archives. Protect the host, volume and backups.

Conversation uploads allow real JPEG/PNG/WEBP/PDF up to 5 MiB. Branding accepts validated raster files up to 512 KiB; no arbitrary SVG/HTML/CSS upload. Provider downloads use exact origin/host/path rules, timeouts and no redirects; never send a gateway/bearer secret to the browser. Originals and private QR images require authentication; QR responses are not cached.

Current instance branding is intentionally public for login. It must contain no private image, token or customer record.

## Provider and host boundaries

Meta activation requires token/app/WABA/phone/callback checks, a same-revision local handshake, unexpired readiness, revalidation and explicit confirmation. Saving a draft is not activation. Free-form Meta output outside the verified 24-hour window is blocked; no template bypass is automatic.

WAHA is unofficial and may trigger number restrictions. Use only its documented API and official upstream image. No anti-protection modification, bulk campaign or evasion is provided.

The optional host bridge uses a Unix socket and a separate client key. Its root-owned configuration fixes the Compose project/service; the app gets no Docker socket, sudo or arbitrary command capability. Removing a managed sidecar preserves volumes/images; external deployments remain manual. Do not weaken file ownership checks to make installation pass.

## Flow sharing

Portable JSON excludes settings, credential stores, recipients, customers, orders and media. Authored text can still contain pasted tokens, numbers or private URLs. Review the full preview before exporting or attaching a file. Import validates the version/whitelist/limits, fetches no URLs, remaps IDs, disables triggers and creates only a draft.

## Publication and reporting

Keep `.env`, databases, keys, session files, uploads, private media, dumps, caches and backups outside Git and container build context. Publish only reviewed code and synthetic screenshots/fixtures. Review the intended history as well as the final tree.

Do not put private records or secrets in public issues. Agree a private reporting channel with the maintainer for sensitive findings. Tests with fakes are not proof of live-provider delivery or production readiness. See [operations](OPERATIONS.md), [provider setup](INTEGRATIONS.md) and [verification](VERIFICATION.md).
