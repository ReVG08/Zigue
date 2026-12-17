# Dependências e licenças

O código próprio, a interface, o logo SVG e os exemplos escritos para este repositório estão sob [MIT](../LICENSE). Cada dependência conserva a própria licença. MIT não altera a licença dos serviços separados.

| Componente | Uso | Licença / notas |
| --- | --- | --- |
| Node.js 24 | HTTP, criptografia, testes e SQLite integrado | [Licença Node.js](https://github.com/nodejs/node/blob/main/LICENSE), com avisos de terceiros |
| SQLite | Persistência por `node:sqlite` | [Domínio público](https://www.sqlite.org/copyright.html), integrado ao runtime |
| Interface web | HTML, CSS e JavaScript locais | Código próprio MIT; fontes do sistema, sem CDN |
| `node:24.21.0-bookworm-slim` | Imagem opcional do aplicativo | [Docker Official Image](https://hub.docker.com/_/node); runtime e componentes Debian conservam avisos |
| WAHA Core 2026.6.1 | Gateway opcional separado, engine WEBJS | [Apache-2.0](https://github.com/devlikeapro/waha/blob/core/LICENSE), com dependências próprias |
| Docker Engine / Compose | Instalação opcional | [Moby Apache-2.0](https://github.com/moby/moby/blob/master/LICENSE), [Compose Apache-2.0](https://github.com/docker/compose/blob/main/LICENSE); Docker Desktop tem termos próprios |
| `@playwright/test`, `playwright`, `playwright-core` 1.66.0 | Testes de navegador, somente desenvolvimento | [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE); navegadores distribuídos separadamente têm avisos próprios |

Não há dependências npm de produção. Dependências de desenvolvimento e suas versões resolvidas ficam no `package-lock.json`; não são copiadas para a imagem do aplicativo. Nenhum binário WAHA ou WhatsApp é incorporado ao código-fonte do Zigue. Caches e navegadores de teste locais também ficam fora da imagem e do Git.

O WAHA atual incorporou funções do antigo Plus ao Core em 2026.6.1. A disponibilidade por engine continua variando. Veja a [nota de integração](WAHA.md).

## Imagens fixadas

Em 2026-12-16 a API pública do Docker Hub confirmou estas tags:

- `node:24.21.0-bookworm-slim`, índice multiarch `sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20`.
- `devlikeapro/waha:arm-2026.6.1`, índice ARM64 `sha256:fad6ecc36d5bbe1376773882f3ced5c73aff92883bf8785bc4656af3f4fd6a92`.

Disponibilidade não equivale à execução. Ao atualizar, revise mudanças e licenças, repita os testes e substitua tag e digest juntos. Em hosts x86, escolha a variante WAHA oficial apropriada e confirme o digest. O perfil opcional de exemplo usa ARM64; a CI x64 não inicia WAHA. Isso não limita a imagem do aplicativo, cujo índice é multiarch.
