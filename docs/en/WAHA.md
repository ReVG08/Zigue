<!-- docs-pair: WAHA -->
[English](../en/WAHA.md) · [Português (Brasil)](../pt-BR/WAHA.md)

# WAHA Core integration

WAHA is an unofficial WhatsApp HTTP API, not a Meta service. Use only authorized accounts/data. Upstream changes or number restrictions can interrupt it; Zigue adds no protection bypass, evasion or bulk campaigns.

## Selected upstream and free capabilities

The packaged gateway uses official WAHA **2026.11.1**, engine **WEBJS**, upstream revision `985aa2de9cadd2eb9320418b669da98ed69fba30`. It is a separate [Apache-2.0](https://github.com/devlikeapro/waha/blob/core/LICENSE) dependency, not vendored source or a Zigue-branded fork.

The [FAQ](https://waha.devlike.pro/docs/overview/faq/) states that former Plus features became free Core from 2026.6.1, with no separate paid image. The [engine matrix](https://waha.devlike.pro/docs/how-to/engines/) and selected source provide WEBJS message events, `sendText`, `sendImage` and `sendFile`. [Receive-message documentation](https://waha.devlike.pro/docs/how-to/receive-messages/) covers photo/file downloads and PDF metadata. This is version/engine-qualified, not a promise about older Core releases or every WAHA feature.

Zigue accepts JPEG/PNG/WEBP and PDF up to 5 MiB. It uses numbered text menus and does not require interactive lists/buttons. Audio, video, stickers, groups and campaigns are outside this integration contract.

## Session preparation inside Zigue

Use authenticated Settings → WhatsApp → Prepare WAHA Core, confirm management/ownership, then Show pairing QR. The browser receives an authenticated, non-cacheable PNG from Zigue; no API key or public gateway port is needed.

The adapter checks `GET /api/sessions/default`. If missing, it creates `POST /api/sessions` with `start:false` and a signed message webhook. It updates only changed webhook configuration while preserving other settings, starts only a stopped session and never calls logout/delete/restart for preparation. QR uses `GET /api/default/auth/qr` with `Accept: image/png`. Activation requires `WORKING`. Use Check WAHA status to refresh the state after authorized pairing. Opening settings does not automatically request a QR or query a session.

## Webhooks, downloads and sends

Subscribe to `message`, ignore `fromMe`, preserve session/message ID for deduplication and normalize only documented fields. `message.any` also includes own messages and is not the chosen subscription.

Validate raw-body HMAC SHA-512 using `X-Webhook-Hmac` and `X-Webhook-Hmac-Algorithm` before parsing. WAHA's timestamp header is not signed into that HMAC; durable event deduplication remains necessary. Use a separate random webhook secret and API key.

`media.url` can be null even when media metadata exists. Download only the configured gateway origin and `/api/files/`, with `X-Api-Key`, timeout, size/type validation and no redirects. Preserve captions separately. Failed/unavailable media remains pending; it must not satisfy a required photo/PDF step or lose text. Originals are copied to Zigue's private storage and served only through authenticated URLs.

Outbound calls use `POST /api/sendText`, `/api/sendImage` or `/api/sendFile`, with private bytes/base64 for media. A returned message ID means API acceptance. Timeout/network/5xx or a response without a usable ID is uncertain, held without automatic retry; no undocumented provider idempotency is assumed.

## Deployment and limits

The official gateway has no published port or enabled dashboard. It uses the internal backend plus its controlled egress network for WhatsApp access. The app never receives a Docker socket. Optional host control can retire only its managed sidecar after confirmed Meta activation and preserves all volumes/images. External gateways remain manual.

Automated tests use fake HTTP services, QR bytes and signed events. No real pairing, account-connected media transfer or end-to-end WhatsApp delivery has been verified by those tests. See [installation](INSTALL.md), [switching providers](INTEGRATIONS.md), [security](SECURITY.md) and [upstream sessions](https://waha.devlike.pro/docs/how-to/sessions/).
