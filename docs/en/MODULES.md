<!-- docs-pair: MODULES -->
[English](../en/MODULES.md) · [Português (Brasil)](../pt-BR/MODULES.md)

# Core and optional modules

The core is the deterministic conversation editor/runtime, inbox and simulator. An order queue is not the product's mandatory home screen. Disabling Orders leaves complete price/support/information flows and manual handling usable.

| Boundary | Implemented behavior |
| --- | --- |
| Core | Versioned graphs, explicit conditions, triggers, variables, typed input, persistent progress, deduplication, history and human pause/return. |
| Orders | Grouped collection, structured replies/media, immutable FIFO reservation, clarifications, responsible person, statuses and explicit human finalization. |
| Internal calendar | Per-order delivery/pickup/deadline events, resource conflict checks, editing and cancellation. |
| Catalog, support tickets, quotations | Proposals only; not available modules. |

## Orders

`settings.ordersEnabled` gates new automatic creation without deleting history. With it off, order-specific actions do not create/write orders; normal questions and other nodes continue. A ready order must have all active required fields.

The grouped `order` node contains stable step IDs, prompt, response type and free label. Internal IDs are hidden from simple authoring. Each order captures its flow/model version and labels; later edits do not rewrite active collection.

Legacy `order_start`, `order_save`, `order_finish` and advanced order templates remain compatible, but are not prerequisites for simple grouped collection. Conditional/required fields and authorized/sensitive-output rules belong to that advanced contract.

States are collecting, waiting for customer, ready, processing, done and cancelled. Waiting preserves FIFO order without blocking ready records. Cancellation preserves records. A contact can create a later order in a new execution; duplicates cannot reserve another one.

`next` follows collection completion. `afterFinish` follows a confirmed human finalization and is separate. No connection means no invented follow-up. Pause holds continuation; repeated confirmation must not repeat it.

## Internal calendar

`settings.agendaEnabled` controls new calendar operations. Disabling it preserves records and does not disable default delivery variables or the order record.

Each order has at most one active event of each kind; re-saving the same order/kind updates the link instead of duplicating it. Overlapping times on the same resource are rejected. Event instants use UTC with an IANA zone; UI policy uses the business zone independently of language.

## Extension contracts

Keep module configuration explicit, validate references at publication, snapshot the used versions and avoid cross-module side effects. Providers deliver normalized events and accept dispatches; they do not change the module schema or bypass human pause.

A future Catalog may expose items/variants/prices/availability; support tickets need a queue separate from sales; quotations need human review/versioned amounts; a full appointment module needs resource/slot rules. These are design directions, not current capabilities.

See [runtime contract](CONTRACT.md), [architecture](ARCHITECTURE.md) and [operator actions](OPERATORS.md).
