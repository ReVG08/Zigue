# Marca Zigue — Desvio / wordmark único v3

A direção candidata **Desvio** é um Z geométrico cujo caminho abre uma saída lateral. Duas direções vetoriais foram comparadas em 16, 32 e 144 px: a bifurcação pura era legível, mas parecia uma seta de compartilhar e perdia o Z. O Desvio mantém a silhueta em uma cor. O pequeno ramo menta adiciona a ideia de mudança de rumo, sem balão, robô ou referência à identidade do WhatsApp.

## Arquivos reais

Todos os arquivos distribuídos estão em `public/brand/`. `public/logo.svg` é o símbolo padrão, mantendo a URL das instalações anteriores.

| Uso | Arquivo |
| --- | --- |
| Símbolo para fundo claro / escuro | `symbol-light.svg`, `symbol-dark.svg` |
| Logo horizontal para fundo claro / escuro | `lockup-light.svg`, `lockup-dark.svg` |
| Uma cor / reverso branco | `symbol-mono.svg`, `symbol-mono-reverse.svg`, `lockup-mono.svg`, `lockup-mono-reverse.svg` |
| PNG transparente | Mesmos nomes, extensão `.png`; símbolo 512×512, wordmark 1040×400 |
| Favicon | `favicon.svg`, `favicon.ico`, `favicon-16.png`, `favicon-32.png` |
| Aplicativo / instalação | `app-icon.svg`, `app-icon-192.png`, `app-icon-512.png` |
| Paleta legível por ferramentas | `palette.json` (arquivo local; não servido pela rota de imagens) |

A prancha é exportada para `.artifacts/brand-v3/brand-kit-v3.png`. O comparativo novo fica em `.artifacts/brand-v3/wordmark-before-after-v3.png` e o snapshot anterior com hashes em `.artifacts/brand-v3/before/`. As explorações v2 ficam em `.artifacts/brand-v2/` e não são assets publicados do aplicativo.

## Cores, tipografia e licença

| Cor | Valor | Uso |
| --- | --- | --- |
| Petróleo | `#123F43` | Trajeto principal e aplicações escuras |
| Menta | `#8DE3C5` | Acento de marca; evite texto/borda funcional sobre branco |
| Grafite | `#162C30` | Lettering e texto |
| Névoa | `#F4FAF7` | Marca reversa e superfícies claras |

A menta tem contraste aproximado de 1,51:1 sobre branco: funciona como acento de logo, mas não como texto ou controle. Por isso o favicon claro usa a silhueta em uma cor; no modo escuro usa traço claro e ramo menta. O Glass recebe um acento funcional mais escuro (`#126D64`), separado da menta de marca. Presets Neobrutalista e Clássico permanecem distintos.

O logo principal é um único wordmark: o Z customizado é a inicial de “igue”, sem símbolo separado e sem um segundo Z convencional. A variante da palavra foi redesenhada para cap height e baseline de 52 unidades, haste de 10 e gap óptico Z→i de 11, próximo das 12 entre i→g. O g e o e têm overshoot natural até 54; a cauda do g chega a 74. O viewBox é 208×80 (proporção 2,6:1). Não é uma cópia reduzida do favicon. O lettering foi desenhado em paths próprios, com formas geométricas, g de um andar e espaçamento fixado no vetor. Não depende de fonte instalada. A interface usa fontes locais do sistema e a lista segura já disponível em Aparência; nenhum arquivo de fonte é distribuído, baixado ou incorporado. O kit vetorial, os PNGs e o lettering são originais deste projeto e seguem a licença MIT da raiz. Nenhum logo, fonte ou elemento da Meta foi utilizado.

Deixe respiro de pelo menos uma haste do símbolo. Preserve proporção, cores e orientação. Não acrescente sombra, contorno, gradiente ou animação. Para favicon, aplicativo e barras estreitas, use o símbolo solo. O wordmark foi inspecionado em 104, 120, 154 e 204 px de largura, com proporção preservada. A versão monocromática preserva o desenho e não depende do ramo em outra cor.

## Integração e white-label

O login e a navegação usam o lockup quando nome e logo são os padrões Zigue. Áreas compactas e dashboard usam o símbolo. Apenas os vetores padrão trocam de variante conforme o contexto claro/escuro; nenhum filtro ou inversão é aplicado a imagens enviadas pelo administrador. Nome, logo, fonte e paleta personalizados continuam independentes, persistidos por instância. Não há migração que sobrescreva preferências salvas. A nova paleta Glass só vale para novas instâncias ou restauração explícita do tema.

O favicon, apple-touch-icon e `/manifest.webmanifest` acompanham a identidade salva. O manifest é público e contém somente nome, cores e URLs de marca. Na marca padrão, os PNGs 192/512 têm o desenho dentro da zona segura central e declaram `any maskable`. Com marca personalizada, o manifest aponta para o logo enviado, sem alegar que ele tenha zona segura. Use logo quadrado com resolução de pelo menos 512 px para uma instalação nítida. O sistema operacional pode guardar nome/ícone antigos até reinstalar ou atualizar o atalho; o navegador decide se oferece instalação. O manifest **não** implementa modo offline, service worker ou notificações.

Uploads continuam limitados a PNG/JPEG/WEBP validados até 512 KB. SVG enviado, HTML, fontes externas e CSS arbitrário não são aceitos. A rota pública aninhada só serve nomes simples em `public/brand/` com SVG/PNG/ICO; ela não libera pastas privadas, mídia de conversa ou dados.

## Reproduzir exports

Com Node 24, dependências de desenvolvimento e Chromium do Playwright já disponíveis:

```sh
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright node scripts/export-brand.mjs
node --test test/brand.test.js test/appearance.test.js
```

O exportador escreve provas novas em `.artifacts/brand-v3/`, sem substituir a prancha v2. As caixas de tinta e o centro/padding dos PNGs 16/32/192/512 são medidos em `icon-optics-v3.json`; os ícones de aplicativo devem permanecer dentro da circunferência segura de 80% do lado. O exportador usa os próprios SVGs locais para gerar PNGs transparentes, o contêiner ICO e a prancha. Não consulta serviços externos, não redesenha bitmaps e não instala ferramentas.

## Centro óptico dos ícones (v3)

O desenho solo mantém suas formas. A massa do ramo direito deslocava o centro perceptivo para a direita mesmo com bounding box simétrica. Os PNGs antigos medidos tinham centro de contraste x=8,45 em 16 px, 16,90 em 32 px, 98,75 em 192 px e 263,35 em 512 px, para centros de quadro 8/16/96/256. A revisão v3 desloca o desenho solo −1,5 na horizontal e +0,25 na vertical no espaço 64×64; no aplicativo isso equivale a −7,5/+1,25 no espaço 512×512. Não se aplica esse deslocamento ao wordmark, que foi desenhado e espaçado separadamente.

O exportador registra bounding box, padding, centro de massa por alpha/contraste e distância máxima ao centro nos PNGs reais. Margens geométricas ligeiramente diferentes são intencionais para equilibrar a leitura. A medição valida centro de contraste e zona segura, seguida por inspeção em 16/32 reais; não depende só da simetria do retângulo.
