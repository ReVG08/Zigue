<!-- docs-pair: ARCHITECTURE -->
[English](../en/ARCHITECTURE.md) · [Português (Brasil)](../pt-BR/ARCHITECTURE.md)

# Architecture and boundaries

Zigue is a single Node.js HTTP application with a local SQLite runtime, private files and a browser UI. It has no AI service or production npm dependencies.

```mermaid
flowchart LR
  UI["Authenticated UI"] --> HTTP["HTTP API"]
  HTTP --> Core["Versioned deterministic runtime"]
  Core --> State["Private state / accounts / media"]
  Core --> Outbox["Persistent dispatch outbox"]
  Outbox --> Router["Active provider + epoch"]
  Router --> Mock["Local mock"]
  Router --> WAHA["Official WAHA Core sidecar"]
  Router --> Meta["Meta Graph API"]
  HTTP --> Vault["Encrypted integration vault"]
  HTTP -. fixed local operations .-> Host["Optional Unix host bridge"]
```

## Runtime

Graphs compile explicit edges to deterministic choices. Ask waits; messages act; global triggers are evaluated before local choices while automation is active. Published snapshots remain fixed for started executions. Conversation progress and event deduplication are committed together. Orders/calendar are optional modules, not prerequisites for a complete conversation.

A conversation is scoped by provider/account/contact and retains run history. Provider changes do not rewrite identifiers or merge unrelated records. Media is normalized and copied to private storage; captions remain separate from the next collected field.

## Transport and dispatch

Providers normalize inbound messages and accept explicit outbound jobs. The persistent outbox binds work to a provider epoch and deterministic dispatch identity. Active-provider checks, pause and cancellation are applied before sending. Cutover cancels obsolete pending work rather than replaying history through another provider.

An external acceptance ID is not proof of recipient delivery. Ambiguous network results remain uncertain and require controlled review/retry. The app does not invent an external idempotency guarantee.

## Integration state

The integration store separates Meta draft and active snapshots. AES-256-GCM protects secrets using a local key; status APIs return redacted flags/safe identifiers. Revision-bound readiness, expiry, serialized revalidation and confirmation gate activation. The active snapshot/epoch is committed before managed WAHA cleanup; cleanup failure remains retryable/pending without rolling back a confirmed provider switch.

## Host/network boundary

The app has no Docker socket, arbitrary command runner or writable host-control configuration. An optional authenticated Unix bridge permits only fixed operations against this installation's managed WAHA service. It preserves volumes/images and never controls an external gateway.

Compose publishes the app on host loopback through its frontend bridge. App/WAHA share an internal backend; WAHA uses a separate egress bridge for its authorized WhatsApp connection and publishes no dashboard/API port. Meta uses outbound HTTPS and a public HTTPS webhook, independently authenticated.

## Persistence and scaling

Use one application process per local data directory. Do not share SQLite snapshots between replicas or use network filesystems. Back up all state, media, branding and the matching integration database/key while stopped. No automatic number migration, live infrastructure deployment or external calendar is part of the architecture.

See [contracts](CONTRACT.md), [security](SECURITY.md), [modules](MODULES.md) and [operations](OPERATIONS.md).
