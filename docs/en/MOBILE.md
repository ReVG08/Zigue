<!-- docs-pair: MOBILE -->
[English](../en/MOBILE.md) · [Português (Brasil)](../pt-BR/MOBILE.md)

# Daily operation on mobile

At widths below 768 CSS px, Zigue starts in Conversations. The bottom navigation offers Conversations, Orders when enabled, Calendar when enabled, and More. It does not shrink the desktop dashboard/sidebar into a phone screen.

## Conversations

The list has search and All, Manual and In automation views. Opening a contact shows only a compact back/name/menu header, history and composer. There is no bottom navigation in a conversation. Takeover/return, flow status, tags and context are available on demand from the header menu.

Back preserves the search, filter, list position and focus on the contact; it does not focus search and unexpectedly open the keyboard. The composer accounts for visual viewport height and safe areas. Late-loading images keep the last message visible only when the operator was already following the end; they do not pull a reader away from earlier history.

Takeover pauses automation. Manual replies do not fill collection fields. Return offers continue or deliberate restart under the same runtime rules as desktop.

## Orders, calendar and settings

Orders use readable cards, search and All/Ready/Waiting views; additional statuses are under More filters. Details preserve free labels, source/version, photo/PDF originals, clarifications and human-written finalization. Calendar events open as their own detail with an order link. Appearance and integration controls remain authenticated; secrets are write-only.

## Basic flow authoring

More → Flows starts with a navigable step list. Create/edit Send message or Ask, add basic connections and edit conditions/destinations. Complex nodes and routes remain in the actual graph. The UI points to desktop for advanced configuration; optional advanced inspection and the touch map are secondary, never the phone default. Selecting or opening a step without edits does not dirty the draft.

## Verification boundary

Browser tests cover 360/390/430×844 CSS px and desktop; visual review includes Cyrillic expansion, inbox, editor, orders, settings and all three themes. These are Chromium viewport checks, not claims about Safari/iPhone hardware, VoiceOver, real mobile keyboards or installed PWA behavior. See [verification](VERIFICATION.md) for the exact commit/run and [operators](OPERATORS.md) for business actions.
