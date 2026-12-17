<!-- docs-pair: CONTRACT -->
[English](../en/CONTRACT.md) · [Português (Brasil)](../pt-BR/CONTRACT.md)

# Runtime, provider and transfer contract

## Engine and graph

`createEngine({dbPath, now?})` owns a local state snapshot. `getState()` returns a copy containing flows, templates, conversations, orders, settings, variables, calendar, scheduled work and audit events. State/event identities commit together; duplicate provider/event IDs cannot advance twice.

A graph has `start`, nodes and edges. An edge has `id/source/target/condition` (`exact` or `always`) and optional `sourcePort:'afterFinish'`. Conditions live on edges; Ask waits for a new input. Publication validates targets, reachability, trigger conflicts and automatic cycles. Published snapshots stay fixed for active runs.

Core node types include `message`, `ask`, `trigger`, `resume`, `human`, `end`; legacy menu/yesno/text/number/image/attachment and advanced order nodes remain supported. Triggers have no input, stable priority/tie order and explicit enablement. No implicit global `0` command exists.

## Grouped orders, clarification and control

`order` contains stable ordered step IDs with prompt, `responseType:message|image|document` and free label, plus `next` and separate `afterFinish`. Entry reserves one FIFO record and asks the first step. A valid input fills only that step; a wrong type does not advance. Captions remain separate; unavailable media preserves text and does not fill a required attachment. Completion marks ready and follows `next`.

Orders retain flow/model/label versions. Advanced templates may include required/conditional fields, sensitivity and explicit output authorization. Ready/processing requires active required fields; done is not a generic status bypass.

Clarification stores one typed pending question and the previous collection point. Invalid answers keep the wait; valid answers preserve previous items and resume. Explicit resume cancels the clarification. Human takeover pauses triggers/collection/scheduled output; continue preserves state, restart cancels old continuations/jobs without deleting history.

Finalization prepares a keyed human message. Failed or uncertain send leaves the order open. Confirmed provider acceptance completes it and follows only `afterFinish`, once, or holds continuation during pause. Provider acceptance is not a delivery receipt.

## Public and authenticated provider routes

| Route | Boundary |
| --- | --- |
| `POST /api/conversations/:id/messages` | Paused manual text/private media, current provider/account binding and stable dispatch key |
| `POST /api/conversations/:id/template` | Paused active Meta only, explicit opt-in, approved exact text template and stable key |
| `POST /api/flows/export/preview`, `/api/flows/export` | Draft/publication preview then confirmed matching preview hash |
| `POST /api/flows/import/preview`, `/api/flows/import` | Validated JSON preview then confirmed matching hash/new draft |
| `GET /api/integrations` | Authenticated redacted status, never saved secret values |
| `PUT /api/integrations/meta` | Save protected draft |
| `POST /api/integrations/meta/validate` | Read-only upstream/local readiness checks |
| `POST /api/integrations/meta/subscribe` | Explicitly confirmed WABA subscription |
| `POST /api/integrations/meta/activate` | Confirm, revalidate same revision and commit epoch |
| `POST /api/integrations/waha/bootstrap` | Confirmed ownership/session preparation |
| `GET /api/integrations/waha/session`, `GET /api/integrations/waha/qr` | Authenticated status/private non-cacheable QR |
| `POST /api/integrations/waha/prepare`, `POST /api/integrations/waha/activate` | Explicit return/preparation and WORKING-gated activation |
| `POST /api/integrations/cleanup/retry` | Controlled pending managed-sidecar cleanup |
| `POST /api/integrations/dispatches/retry`, `POST /api/integrations/media/retry` | Controlled recovery, not automatic replay |
| `GET /api/webhooks/meta` | Public verify-token challenge for current draft |
| `POST /api/webhooks/meta` | Raw HMAC SHA-256 plus configured phone/WABA identity |
| `POST /api/webhooks/waha` | Raw HMAC SHA-512 plus normalized session/message identity |

Authenticated mutations retain session/origin/header validation and revocation checks. The integration store owns encrypted secrets, draft/active snapshots, ten-minute revision readiness and serialized activation. The outbox binds jobs to active provider/epoch, holds uncertain sends and cancels obsolete work on cutover. Managed cleanup follows commit; external WAHA is untouched.

## Time and localization

Scheduled jobs persist UTC instants and dispatch identity; `processScheduled({now})` supplies a controlled test clock. Pause holds due work; invalid/restarted runs cancel it. UI locale affects formatting, not stored content, business zone or job time. Calendar wall-time input uses the configured IANA business zone and rejects ambiguous/nonexistent times.

## Portable flow schema

Files are UTF-8 JSON with `format:'zigue-flow'`, `schemaVersion:1`, `flow:{name,graph:{start,nodes,edges}}` and references containing variable **keys only**, module names and external template IDs **only**. No settings/secret values, recipients, contacts, actual orders, media, history or template contents are exported.

Draft or latest published content is previewed before explicit export. Authored text is not redacted automatically and may contain private pasted values. Import rejects unknown properties/versions/types/references and fetches no URL. New draft IDs remap nodes/edges/steps consistently; triggers are disabled and retained delays cannot run before deliberate publication. It never changes default flow, provider, modules or existing records.

Transfer safety limits are 1 MiB, depth 16, 500 nodes, 2,000 edges and 5,000 total questions. These protect file parsing; they are not a five-question authoring limit. Missing variables/modules/external templates produce review warnings, not silent activation.

See [architecture](ARCHITECTURE.md), [provider behavior](INTEGRATIONS.md), [operators](OPERATORS.md) and [security](SECURITY.md).
