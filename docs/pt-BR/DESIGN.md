<!-- docs-pair: DESIGN -->
[English](../en/DESIGN.md) · [Português (Brasil)](../pt-BR/DESIGN.md)

# Temas e design de interação

Glass é o padrão. Neobrutalista e Clássico são alternativas completas sobre os mesmos componentes e dados, não aplicativos separados.

## Tokens compartilhados

| Token | Glass | Neobrutalista | Clássico |
| --- | --- | --- | --- |
| Fundo | `#F3F7F5` | `#F8FAFC` | `#F4F6F8` |
| Texto/contorno | `#162C30` | `#161616` | `#24323D` |
| Acento principal | `#126D64` | `#224DFF` | `#2558A2` |
| Acento secundário | `#D9F3E8` | `#FFD84D` | `#F4E5B3` |
| Destaque | `#F1DED8` | `#FF8066` | `#EFD6CF` |

Glass usa transparência contida em camadas úteis de navegação, bordas finas, painéis arredondados e elevação difusa. Neobrutalista usa contornos fortes, sombras duras, cantos retos e acentos vivos. Clássico usa painéis opacos, bordas discretas e pouca elevação. Texto e canvas permanecem legíveis nos três; redução de movimento desativa movimento decorativo.

## Interação e acessibilidade

Desktop tem sidebar, área de trabalho e inspeção contextual. Mobile prioriza tarefas diárias pela barra inferior; a conversa é uma tela separada e integral. Veja [operação mobile](MOBILE.md).

Selecionar um nó é diferente de editá-lo. Abrir e fechar o inspector sem alterar valores não pode marcar o rascunho. Perguntar aguarda entrada e coloca condições nas conexões visíveis. O card agrupado de pedido tem apenas mensagem, tipo esperado e rótulo da ficha por etapa. Coleta e finalização humana têm saídas separadas.

Foco de teclado, rótulos de controles, erros legíveis, áreas de toque e expansão de texto nos cinco idiomas fazem parte do design. Locale altera a interface, não mensagens autorais, rótulos livres ou o fuso do negócio.

Overrides de aparência pertencem à instância. Prévia é local; salvar persiste; restaurar tema preserva contas, fluxos, pedidos e estado das integrações. Alertas de contraste ajudam a revisar a paleta, sem garantir toda combinação personalizada.

Use a [marca aprovada](BRAND.md) de palavra única. Logos enviados pela interface são imagens raster validadas, não SVG/HTML/CSS arbitrários. Nunca coloque credenciais de provedores ou anexos privados na interface decorativa/do produto.
