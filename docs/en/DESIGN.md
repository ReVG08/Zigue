<!-- docs-pair: DESIGN -->
[English](../en/DESIGN.md) · [Português (Brasil)](../pt-BR/DESIGN.md)

# Themes and interaction design

Glass is the default. Neobrutalist and Classic are complete alternatives over the same components and data, not separate applications.

## Shared theme tokens

| Token | Glass | Neobrutalist | Classic |
| --- | --- | --- | --- |
| Background | `#F3F7F5` | `#F8FAFC` | `#F4F6F8` |
| Text/outline | `#162C30` | `#161616` | `#24323D` |
| Primary accent | `#126D64` | `#224DFF` | `#2558A2` |
| Secondary accent | `#D9F3E8` | `#FFD84D` | `#F4E5B3` |
| Highlight | `#F1DED8` | `#FF8066` | `#EFD6CF` |

Glass uses restrained transparency in useful navigation layers, fine borders, rounded panels and diffuse elevation. Neobrutalist uses strong outlines, hard shadows, square corners and stronger accents. Classic uses opaque panels, modest borders and little elevation. Text and the flow canvas remain legible in every template; reduced-motion preferences disable decorative movement.

## Interaction and accessibility

Desktop has a sidebar, a working area and contextual inspection. Mobile prioritizes daily tasks through a bottom bar; a conversation is a separate full-screen view. See [mobile operation](MOBILE.md).

Selecting a node is separate from editing it. Opening and closing an inspector without changes must not dirty the draft. Ask cards wait for input and put conditions on visible connections. A grouped order card has only message, expected type and record label per collection step. Collection and human finalization have separate outputs.

Keyboard focus, control labels, readable errors, touch targets and text expansion in all five UI languages are part of the design. Locale changes interface formatting, not authored messages, custom labels or business time zones.

Appearance overrides belong to the instance. Preview is local; save persists; resetting a theme preserves accounts, flows, orders and integration state. Contrast warnings help review a chosen palette but do not guarantee every custom combination.

Use the approved single-word [brand assets](BRAND.md). Logos uploaded through the UI are validated raster files, not arbitrary SVG/HTML/CSS. Never place provider credentials or private attachments in decorative/product UI.
