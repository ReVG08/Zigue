<!-- docs-pair: META -->
[English](../en/META.md) · [Português (Brasil)](../pt-BR/META.md)

# Meta WhatsApp Cloud API

This provider uses Meta's hosted Graph API, default **v27.0**. It is separate from WAHA and does not register/migrate a phone number or convert a QR session into a Cloud API identity.

## Required configuration

Provide the authorized Phone Number ID, WABA ID and App ID, an HTTPS callback URL, access token, app secret and verify token. Tokens/secrets are write-only and stored in the encrypted integration vault. Blank secret fields keep saved values; draft changes do not replace the active snapshot.

Meta's current dashboard may call the selected WABA a **Messaging Account**. For an existing WABA, Meta retains the same ID: enter that existing WABA/Messaging Account ID in Zigue's **WABA ID** field, not a new WAAC ID. **Phone Number ID** remains the current selected phone's identifier. This backward-compatible naming does not register or migrate anything automatically. See Meta's [account-model evolution](https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution/) and [send-messages reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages/).

Use the Meta App Dashboard to configure the app webhook callback and verification token. Zigue's public `GET /api/webhooks/meta` verifies the challenge and records a marker for the current draft revision. Changing the draft invalidates that readiness context.

## Validation and subscription

Save and validate Meta checks without sending a message:

- `debug_token`: token belongs to the intended app, is valid/not expired, and has `whatsapp_business_management` and `whatsapp_business_messaging`.
- Phone status is `CONNECTED` and belongs to the configured WABA.
- The app is subscribed to the WABA and the app messages subscription is active.
- The effective callback, considering phone/WABA/app override precedence, is HTTPS and equals the configured URL.
- The local verification marker belongs to the same draft revision.

WABA subscription is a separate explicitly confirmed action. It posts to `WABA_ID/subscribed_apps` only after identity validation. App-level WhatsApp webhook setup remains in the Meta Dashboard; Zigue does not silently register an App subscription, migrate a number or weaken a failed check.

Readiness expires after ten minutes. Activation requires a separate confirmation and revalidation. See [controlled switching](INTEGRATIONS.md).

## Inbound and media

`POST /api/webhooks/meta` authenticates raw bytes with app-secret HMAC SHA-256 (`X-Hub-Signature-256`) before parsing, filters configured phone/WABA identity and processes every supported message in batched entry/change arrays. Captions and provider/message identities are preserved; duplicates do not advance twice.

Media lookup uses the Graph API and bearer authentication, followed only by the documented HTTPS attachment host/path. Downloads have no redirects, a 5 MiB bound and real JPEG/PNG/WEBP/PDF validation. Unavailable media stays pending while text/history remains. The browser never receives a bearer token or provider download URL.

## Outbound service window

Free-form text/media requires a verified customer inbound message less than 24 hours earlier. Outside that window, or without a valid prior inbound time, sending fails before network dispatch. Changing language, retrying or switching providers does not create a new service window.

There is no automatic template fallback. While the Meta conversation is under manual control, use the explicit approved-template composer: enter the exact approved name/language, text-only body parameters and contact opt-in confirmation. Interface language does not translate those authored values. The dedicated request freshly verifies the exact template name/language/WABA as `APPROVED`; failure does not send alternate free text. Do not assume arbitrary content or media templates are supported.

A Graph message ID confirms **API acceptance**, not recipient delivery/read. Uncertain network outcomes are held for review; deliberate retry can duplicate an externally accepted message. Local transitions and configured flow continuation remain idempotent.

## Sources and test boundary

See Meta's [WhatsApp documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/), [token debugging](https://developers.facebook.com/docs/graph-api/reference/debug_token/), [App subscriptions](https://developers.facebook.com/docs/graph-api/reference/app/subscriptions/) and [webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/). Review service/API terms and required permissions for the selected account.

Tests use fake Graph responses and signed fixtures. No real Meta token, account onboarding, callback verification against Meta or delivery has been exercised. UI language support is not a regional service-availability promise.
