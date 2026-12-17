<!-- docs-pair: DEPENDENCIES -->
[English](../en/DEPENDENCIES.md) · [Português (Brasil)](../pt-BR/DEPENDENCIES.md)

# Dependencies, image sources and licenses

Zigue's own code, original vector/raster brand assets and synthetic examples use [MIT](../../LICENSE): **Copyright (c) 2026 Grupo RG Innovation Team**. Third-party software keeps its own copyright, license and notices. The MIT notice does not relicense WAHA, Node, Debian, browsers or Meta services.

| Component | Role | License/source |
| --- | --- | --- |
| Node.js 24 | HTTP, crypto, tests and integrated SQLite | [Node license and third-party notices](https://github.com/nodejs/node/blob/main/LICENSE) |
| SQLite | Local persistence through `node:sqlite` | [Public domain](https://www.sqlite.org/copyright.html) |
| Web UI | Local HTML/CSS/JS, original assets | Zigue MIT; local/system fonts, no font files/CDN bundled |
| Official Node/Debian image | Application runtime | [Docker Official Image](https://hub.docker.com/_/node); runtime and OS retain their notices |
| WAHA Core | Optional separate gateway, WEBJS engine | [Apache-2.0](https://github.com/devlikeapro/waha/blob/core/LICENSE), not Zigue MIT |
| Docker Engine/Compose | Optional packaging and host control | [Moby](https://github.com/moby/moby/blob/master/LICENSE), [Compose](https://github.com/docker/compose/blob/main/LICENSE); Docker Desktop has separate terms |
| Playwright 1.66.0 | Development browser tests | [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE); downloaded browsers have their notices |
| Meta WhatsApp Cloud API | Optional hosted provider | Meta service/API terms; it is not shipped or relicensed by this repository |

There are no production npm dependencies. Development resolutions are in `package-lock.json`; local caches and test browsers are not part of the application image.

## WAHA provenance and capability boundary

Only official upstream `devlikeapro/waha` images are referenced. Zigue does not vendor WAHA source, modify its protection mechanisms or package a renamed fork. The selected release is **2026.11.1**, WEBJS, upstream revision `985aa2de9cadd2eb9320418b669da98ed69fba30`; choose the image for the host architecture.

The upstream [FAQ](https://waha.devlike.pro/docs/overview/faq/) states that all former Plus features joined free/open-source Core from **2026.6.1**. The [engine matrix](https://waha.devlike.pro/docs/how-to/engines/) lists WEBJS text/image/file sending and message events; [receiving documentation](https://waha.devlike.pro/docs/how-to/receive-messages/) documents photo/file downloads and PDF metadata. This is qualified by release and engine, not a promise about older versions or every feature.

The app accepts JPEG/PNG/WEBP and PDF up to 5 MiB, regardless of WAHA's broader feature set. Video, audio, stickers, buttons, bulk campaigns and protection bypasses are outside this contract.

## Pinned images and updates

The Node multiarch index is pinned in `Dockerfile`. WAHA uses official `latest-2026.11.1` for amd64 or `arm-2026.11.1` for arm64; exact tag/digest choices are in Compose/environment configuration. Do not substitute an architecture by guessing or update a tag while keeping an unrelated digest.

Before an update, review upstream changes/licenses, verify the manifest/source and rerun native, browser and Linux Compose checks. Availability in a registry is not proof of a successful image startup or a connected account. See [installation](INSTALL.md), [WAHA](WAHA.md) and [verification](VERIFICATION.md).
