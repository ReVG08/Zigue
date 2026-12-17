<!-- docs-pair: INTEGRATIONS -->
[English](../en/INTEGRATIONS.md) · [Português (Brasil)](../pt-BR/INTEGRATIONS.md)

# Provider setup, validation and controlled switching

Settings → WhatsApp shows the active provider and separate WAHA/Meta configuration. Provider setup is authenticated; public webhook endpoints are independently authenticated. The simulator uses mock transport and needs no phone.

The packaged Compose installation starts WAHA Core without an automatically created session. Native development defaults to mock. Live setup requires an authorized account and an explicit operator action; automated tests use fake gateways/Graph responses and never pair a real number.

## Prepare WAHA

Choose Prepare WAHA Core and confirm ownership/management. Zigue creates or reuses the configured `default` session through WAHA's documented API. It does not log out, delete or restart an existing session. Show pairing QR proxies a private PNG inside Zigue; there is no need to expose the WAHA dashboard/API to a browser.

A session must be `WORKING` before WAHA activation. Existing authorized session volumes may be reused; a QR session is not a Meta registration. See [WAHA](WAHA.md) and [installation](INSTALL.md).

## Prepare Meta independently

Enter Phone Number ID, WABA ID, App ID, an HTTPS webhook URL and the protected access token/app secret/verify token. Blank secret fields retain saved values. Save and validate checks the draft; it does not change the active provider.

Configure the callback and verification token in the Meta App Dashboard. Zigue records the successful local verification for that exact draft revision. If an app must be subscribed to the WABA, use the explicitly authorized Subscribe app action. Zigue does not silently create Meta App subscriptions, register a phone or migrate a number.

Validation checks token identity/expiry/scopes, connected phone/WABA binding, WABA subscription, app messages subscription and the effective callback including phone/WABA overrides. The effective HTTPS URL must match the configured one. See [Meta](META.md).

## Activate only after readiness

Readiness belongs to the validated revision and expires after ten minutes. Switch to Meta Cloud API requires a separate confirmation and revalidates while serialized. Failed validation preserves WAHA and does not invoke host cleanup.

Success commits the active Meta snapshot and a new provider epoch once, before attempting WAHA retirement. Future dispatches use that active provider; old pending work is cancelled, not replayed through the new provider. Flow definitions, conversations, orders, media and history are retained; provider identities are not automatically merged.

If the narrow host bridge owns this installation's WAHA sidecar, it can stop/remove only that managed container after the commit. It never deletes images, volumes or Zigue data. If the bridge is absent or fails, cleanup stays honestly pending/manual and can be retried. An external/unmanaged WAHA is never stopped automatically.

Returning to WAHA is also explicit: confirm ownership, prepare/reuse the session and require `WORKING` before activation. There is no silent fallback if Meta becomes unavailable.

## Outbox and uncertainty

A provider acceptance ID confirms API acceptance, not delivery/read by the contact. Deterministic local dispatch keys prevent double-clicks/re-deliveries from advancing twice. A timeout, broken network, 5xx or ambiguous response can leave delivery uncertain. Such work is held; no automatic retry assumes WAHA/Meta has the same idempotency contract.

External delayed messages stay dispatching until provider acceptance; only then do they follow the flow output. Provider account binding uses the Meta Phone Number ID or WAHA session. A changed account cannot fill/send through an old account's conversation/order; its history remains viewable. Cutover or active identity rotation cancels old external pending jobs immediately; returning later does not revive them. Switching cannot retract a request already accepted externally.

Review the provider before a controlled retry. Revalidation, active epoch and human pause still apply. Never promise exactly-once external delivery after an uncertain send.

See [security](SECURITY.md), [operations](OPERATIONS.md), [architecture](ARCHITECTURE.md) and [verification limits](VERIFICATION.md).
