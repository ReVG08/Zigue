<!-- docs-pair: OPERATORS -->
[English](../en/OPERATORS.md) · [Português (Brasil)](../pt-BR/OPERATORS.md)

# Operator guide

Use the simulator with synthetic contacts before connecting a provider. A published graph determines replies; the interface language does not interpret intent or rewrite messages.

## Build and publish a flow

Add Send message, Ask, Create order, human handoff, End or a global trigger. Drag outputs to destinations and edit the condition on the edge. A message sends and follows its automatic output; Ask sends and waits for a new input. Exact numeric text such as `1` and `2` is the compatibility default. Without a match or configured fallback, invalid input stays at the question.

Save a draft, then publish after reference validation. Started conversations keep their published version. Selecting/opening a card without editing does not dirty it. Mobile offers basic step authoring; use desktop for complex graphs.

Global triggers are cards without input edges. Enable them deliberately, choose exact text or a delimited phrase and set priority. The highest priority wins; ties use a stable ID order. They run before local choices, once per event, only while automation is active. No shortcut is enabled by default; `0` can be local unless reserved by an enabled trigger. A menu jump preserves suspended collection; a human destination pauses the bot.

## Orders and FIFO

Orders is optional. One Create order card contains as many sequential steps as needed. Each has exactly message, expected Message/Photo/Document-PDF type and a free record label. A wrong type does not advance or overwrite. Captions stay with media, not in the following text field.

Entry reserves one immutable FIFO number. A waiting customer keeps that number while later ready orders can be served. The final valid step marks collection ready and follows **After collection completes**; it does not finalize the business order.

Open an order to inspect labels, choices, source/version, originals and timeline. Downloads require authentication. Spontaneous media becomes unclassified only when one active order is unambiguous; otherwise it remains in the conversation.

Request a typed clarification as often as needed, one pending at a time. Previous answers remain. A valid reply resumes the preserved point; Resume explicitly cancels the pending clarification and re-presents collection.

## Human control and finalization

Take over pauses automatic collection, triggers and scheduled output. Incoming messages stay in history; manual replies do not fill fields. While paused, the composer accepts text and validated photo/PDF attachments. For Meta, an explicit approved-template composer accepts the exact approved name/language and text body parameters with contact opt-in confirmation; it never falls back to free text. Return offers continue or deliberate restart. Continue preserves progress/order/variables; restart cancels the old execution's continuation/jobs, starts at the current published entry and does not create another order until its branch is reached.

At the order footer, Finalize order opens an empty human composition. Only Send and finalize attempts the supplied message. Failure leaves the order open. Provider acceptance records the message, completes the order and follows only **After order finalization**, once. API acceptance is not proof of recipient delivery/read or physical handover.

A network-uncertain send is held for review, not automatically retried. Check the provider before a deliberate retry; an external API without idempotency cannot promise exactly-once delivery. Manual pause holds the configured continuation until control is returned. No unconnected menu or welcome message is injected.

## Variables, calendar and time

Business variables are literal values with optional fallback. Order estimates are captured separately from a changing business default. Authorized non-sensitive field references may be inserted explicitly; missing/unknown variables produce a readable error.

Calendar links an order's delivery, pickup or deadline. Overlapping events on the same resource are rejected; cancellation preserves history. UI language formats values; the business IANA zone controls display and wall-time input. UTC instants do not move after locale/browser/server-zone changes.

## Portable flow files

Settings → Flows offers export of a draft or published version and import of a UTF-8 versioned JSON file. Inspect the preview and confirm. Authored messages/labels can themselves contain private information: review before sharing.

Only flow structure and allowed authored content are transferable. Configuration secrets, recipients, customers, orders and media are excluded. Import creates an independent new draft with remapped IDs; it does not publish, activate a provider or enable a module. Missing-variable/module warnings require review. Imported global triggers are disabled and retained delays remain inactive until deliberate publication.

See [modules](MODULES.md), [provider operations](INTEGRATIONS.md), [security](SECURITY.md) and [the runtime contract](CONTRACT.md).
