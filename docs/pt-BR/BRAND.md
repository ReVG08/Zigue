<!-- docs-pair: BRAND -->
[English](../en/BRAND.md) · [Português (Brasil)](../pt-BR/BRAND.md)

# Marca e identidade white-label

O logo principal do Zigue é um único wordmark. Seu Z customizado é a inicial de “igue”; não existe símbolo separado seguido por outro Z. A palavra foi desenhada para altura de maiúsculas/linha de base de 52 unidades e haste de 10, com espaçamento óptico entre as letras. Não é um favicon redimensionado.

## Assets distribuídos

| Finalidade | Arquivos em `public/brand/` |
| --- | --- |
| Palavra sobre fundo claro/escuro | `lockup-light.svg`, `lockup-dark.svg` |
| Palavra em uma cor e reversa | `lockup-mono.svg`, `lockup-mono-reverse.svg` |
| Símbolo independente | `symbol-{light,dark,mono,mono-reverse}.svg` |
| Exports raster transparentes | Mesmos nomes em PNG; palavra 1040×400, símbolo 512×512 |
| Ícone do navegador | `favicon.svg`, `favicon.ico`, `favicon-16.png`, `favicon-32.png` |
| Ícone do aplicativo | `app-icon.svg`, `app-icon-192.png`, `app-icon-512.png` |
| Paleta legível por ferramentas | `palette.json` |

`public/logo.svg` continua sendo o símbolo padrão independente. Use a palavra nas larguras normais de login/sidebar e o símbolo em favicon, ícones ou espaços estreitos. Preserve proporção, orientação e respiro de uma haste; não adicione contornos, sombras ou animação decorativa.

O símbolo independente é deslocado opticamente −1,5/+0,25 unidades no espaço 64×64. Margens geométricas ligeiramente diferentes equilibram a massa visual do ramo. Ícones exportados em 16/32 px são inspecionados em tamanho real; a arte do aplicativo fica na circunferência central segura de 80%. Esse deslocamento não se aplica à palavra desenhada separadamente.

## Paleta e tipografia

Petróleo `#123F43`, menta `#8DE3C5`, grafite `#162C30`, névoa `#F4FAF7`. A menta tem cerca de 1,51:1 de contraste no branco: use como acento de logo, não como texto/contorno funcional. O Glass usa acento funcional mais escuro.

O lettering contém paths vetoriais originais. Nenhuma fonte é embutida ou baixada. A interface usa lista segura de fontes locais/do sistema. Assets originais Zigue seguem [MIT](../../LICENSE); isso não relicencia dependências.

## Personalização da instância

Aparência permite pré-visualizar e salvar nome, logo, tema, paleta e fonte local. Logos PNG/JPEG/WEBP enviados conservam a própria imagem e o nome editável; variantes vetoriais padrão não filtram nem invertem logos personalizados. Restaurar devolve os padrões do tema escolhido sem mudar dados do negócio.

A marca é pública para renderizar o login. Mídias de conversas são privadas. Não envie material privado como logo. Favicon e manifest acompanham a identidade salva; atalhos instalados podem guardar metadados antigos. O manifest não acrescenta modo offline, notificações push ou service worker.

## Reproduzir exports

```sh
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright node scripts/export-brand.mjs
node --test test/brand.test.js test/appearance.test.js
```

As saídas ficam em `.artifacts/brand-v3/`, ignorado pelo Git. O exportador usa os SVGs versionados e mede caixa, padding, centro óptico e zona segura. Veja [design](DESIGN.md) e [configuração](CONFIGURATION.md).
