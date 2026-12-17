<!-- docs-pair: DEPENDENCIES -->
[English](../en/DEPENDENCIES.md) · [Português (Brasil)](../pt-BR/DEPENDENCIES.md)

# Dependências, origem de imagens e licenças

Código próprio, assets originais vetoriais/raster e exemplos sintéticos do Zigue usam [MIT](../../LICENSE): **Copyright (c) 2026 Grupo RG Innovation Team**. Software de terceiros conserva copyright, licença e avisos próprios. O aviso MIT não relicencia WAHA, Node, Debian, navegadores ou serviços Meta.

| Componente | Papel | Licença/origem |
| --- | --- | --- |
| Node.js 24 | HTTP, criptografia, testes e SQLite integrado | [Licença Node e avisos de terceiros](https://github.com/nodejs/node/blob/main/LICENSE) |
| SQLite | Persistência local via `node:sqlite` | [Domínio público](https://www.sqlite.org/copyright.html) |
| Interface web | HTML/CSS/JS locais, assets originais | MIT Zigue; fontes locais/do sistema, sem fontes/CDN distribuídos |
| Imagem oficial Node/Debian | Runtime do aplicativo | [Docker Official Image](https://hub.docker.com/_/node); runtime e SO preservam avisos |
| WAHA Core | Gateway separado opcional, engine WEBJS | [Apache-2.0](https://github.com/devlikeapro/waha/blob/core/LICENSE), não MIT Zigue |
| Docker Engine/Compose | Empacotamento e controle de host opcionais | [Moby](https://github.com/moby/moby/blob/master/LICENSE), [Compose](https://github.com/docker/compose/blob/main/LICENSE); Docker Desktop tem termos próprios |
| Playwright 1.66.0 | Testes de navegador de desenvolvimento | [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE); navegadores baixados têm avisos próprios |
| Meta WhatsApp Cloud API | Provedor hospedado opcional | Termos de serviço/API Meta; não é distribuído ou relicenciado pelo repositório |

Não há dependências npm de produção. Resoluções de desenvolvimento estão no `package-lock.json`; caches e navegadores locais de teste não fazem parte da imagem do aplicativo.

## Procedência e limites de capacidade do WAHA

Somente imagens oficiais upstream `devlikeapro/waha` são referenciadas. O Zigue não inclui código-fonte WAHA, não modifica seus mecanismos de proteção nem empacota um fork renomeado. A versão selecionada é **2026.11.1**, WEBJS, revisão upstream `985aa2de9cadd2eb9320418b669da98ed69fba30`; escolha a imagem da arquitetura do host.

A [FAQ upstream](https://waha.devlike.pro/docs/overview/faq/) informa que todos os antigos recursos Plus passaram ao Core gratuito/open source desde **2026.6.1**. A [matriz de engines](https://waha.devlike.pro/docs/how-to/engines/) lista envio WEBJS de texto/imagem/arquivo e eventos de mensagem; a [documentação de recebimento](https://waha.devlike.pro/docs/how-to/receive-messages/) descreve download de fotos/arquivos e metadados PDF. Isso é qualificado por versão e engine, não promessa sobre versões antigas ou todo recurso.

O aplicativo aceita JPEG/PNG/WEBP e PDF até 5 MiB, independentemente da oferta mais ampla do WAHA. Vídeo, áudio, stickers, botões, campanhas em massa e evasão de proteção estão fora do contrato.

## Imagens fixadas e atualização

O índice multiarch Node é fixado no `Dockerfile`. WAHA usa `latest-2026.11.1` oficial em amd64 ou `arm-2026.11.1` em arm64; as escolhas exatas de tag/digest ficam em Compose/configuração de ambiente. Não substitua arquitetura por suposição nem atualize a tag conservando um digest de outra imagem.

Antes de atualizar, revise mudanças/licenças upstream, confira manifest/origem e repita verificações nativas, de navegador e Compose Linux. Existência no registry não comprova inicialização da imagem ou conta conectada. Veja [instalação](INSTALL.md), [WAHA](WAHA.md) e [verificação](VERIFICATION.md).
