<!-- docs-pair: BRAND -->
[English](../en/BRAND.md) · [Português (Brasil)](../pt-BR/BRAND.md)

# Brand and white-label identity

Zigue's principal logo is one wordmark. Its custom Z is the initial of “igue”; there is no separate symbol followed by another Z. The wordmark was drawn for a 52-unit cap height/baseline and a 10-unit stem, with optical spacing between letters. It is not a scaled favicon.

## Shipped assets

| Purpose | Files in `public/brand/` |
| --- | --- |
| Wordmark on light/dark surfaces | `lockup-light.svg`, `lockup-dark.svg` |
| One-color wordmark and reverse | `lockup-mono.svg`, `lockup-mono-reverse.svg` |
| Standalone symbol | `symbol-{light,dark,mono,mono-reverse}.svg` |
| Transparent raster exports | Matching PNG names; wordmark 1040×400, symbol 512×512 |
| Browser icon | `favicon.svg`, `favicon.ico`, `favicon-16.png`, `favicon-32.png` |
| App icon | `app-icon.svg`, `app-icon-192.png`, `app-icon-512.png` |
| Machine-readable palette | `palette.json` |

`public/logo.svg` remains the standalone default symbol. Use the wordmark at normal login/sidebar widths and the symbol for favicons, app icons or narrow spaces. Keep proportions, orientation and a stem-width breathing space; do not add outlines, shadows or decorative animation.

The standalone symbol is optically shifted −1.5/+0.25 units in its 64×64 space. Slightly different geometric margins balance the branch's visual mass. Exported 16/32 px icons are inspected at actual size; app artwork stays inside the central 80% safe circle. This offset does not apply to the separately drawn wordmark.

## Palette and type

Petroleum `#123F43`, mint `#8DE3C5`, graphite `#162C30`, mist `#F4FAF7`. Mint has about 1.51:1 contrast against white: use it as a logo accent, not functional text/borders. Glass uses a darker functional accent.

Lettering consists of original vector paths. No font file is embedded or downloaded. UI fonts come from a safe local/system list. Original Zigue assets follow [MIT](../../LICENSE); this does not relicense dependencies.

## Instance customization

Appearance settings preview and save the platform name, logo, theme, palette and local font. Uploaded PNG/JPEG/WEBP logos retain their own image and editable name; Zigue's default vector variants do not filter or invert a custom logo. Reset restores the selected theme's defaults without changing business records.

Brand information is public to render login. Conversation media is private. Do not upload private material as a logo. The favicon and manifest follow the saved identity; installed shortcuts may cache old metadata. The manifest does not add offline support, push notifications or a service worker.

## Reproduce exports

```sh
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright node scripts/export-brand.mjs
node --test test/brand.test.js test/appearance.test.js
```

Outputs go to the ignored `.artifacts/brand-v3/` directory. The exporter uses the versioned SVGs and measures bounds, padding, optical center and safe-zone distance. See [design](DESIGN.md) and [configuration](CONFIGURATION.md).
