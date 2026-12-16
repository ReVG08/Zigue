# Identidade e temas do Zigue

O Zigue organiza conversas em caminhos claros. A ramificação é a marca, e os números são opções reais do fluxo. Pedidos é opcional; o núcleo continua útil sem uma fila de pedidos.

O tema inicial é **Glass**, por escolha atual de produto. Neobrutalismo e Clássico são alternativas completas. A troca altera superfícies, contornos, cantos, elevação, navegação, formulários, conversas, canvas, diálogos e login; não é apenas mudança de paleta. Os três preservam a mesma estrutura funcional.

## Plano visual por tema

| Papel | Glass, padrão | Neobrutalismo | Clássico |
| --- | --- | --- | --- |
| Fundo | `#F3F7F7` | `#F8FAFC` | `#F4F6F8` |
| Texto/contorno | `#182D32` | `#161616` | `#24323D` |
| Acento principal | `#08766B` | `#224DFF` | `#2558A2` |
| Acento secundário | `#E0F1D9` | `#FFD84D` | `#F4E5B3` |
| Destaque | `#F4DDD5` | `#FF8066` | `#EFD6CF` |

**Glass:** espaço claro, transparência discreta na navegação, painéis arredondados, bordas finas e sombras difusas. Tipografia do sistema, com títulos moderados; mensagens, nós e controles têm contornos suaves.

**Neobrutalismo:** bordas marcadas, sombras duras, cantos retos e acentos fortes. Avenir Next/Avenir ou sans disponível; títulos compactos com peso alto. A ramificação continua o elemento central da marca.

**Clássico:** painéis opacos, contornos discretos, cantos menores e pouca elevação. Tipografia do sistema e hierarquia contida favorecem leitura contínua e densidade de trabalho.

As fontes são uma lista local: sistema, Avenir, Segoe UI, Arial e Georgia, com fallbacks. Não há download de fonte nem CSS arbitrário do usuário. Conteúdo em português e sentence case; alinhamento à esquerda e medidas de texto legíveis.

## Estrutura compartilhada

A navegação lateral do desktop cede espaço ao conteúdo no mobile. As telas combinam trabalho e contexto: histórico na conversa, campos do nó no editor e ficha de respostas no pedido. O SVG original faz referência aos caminhos, sem copiar marcas de mensageria.

```text
Desktop: [ Navegação ][ Trabalho principal          ]
                     [ Lista / grafo ][ Inspeção    ]
Mobile:  [ Marca e navegação                        ]
         [ Trabalho                                ]
         [ Inspeção                                ]
```

Foco de teclado, rótulos, erros compreensíveis, redução de movimento e adaptação mobile fazem parte da implementação. A paleta personalizável tem alertas de contraste; eles orientam o usuário e não substituem uma revisão do conteúdo final. A troca de tema não altera fluxos, histórico ou pedidos.

## Marca por instância

Nome, logo, favicon, cores e fonte acompanham shell e login. A prévia muda o navegador atual sem persistir; salvar aplica a todas as contas. Restaurar usa os padrões do tema selecionado, incluindo marca Zigue, sem apagar o negócio.

O logo original SVG faz parte do código próprio. Logos enviados pela UI são apenas PNG/JPEG/WEBP até 512 KiB, com validação real de tipo. Não há upload de SVG/HTML ou injeção de CSS. A marca e o logo atual são públicos para aparecer no login; mídias de conversas usam armazenamento e autenticação próprios.

## Editor e ações de conclusão

A paleta alimenta um canvas de cards arrastáveis. Perguntar mostra quatro portas com condições editadas nas arestas. Criar pedido agrupa etapas no mesmo card: mensagem, tipo e rótulo, com controles de ordem. Após concluir coleta e Após finalizar pedido são portas diferentes. Gatilhos globais são entradas sem porta de entrada.

Finalizar pedido abre composição e confirmação simulada. Assumir/Devolver explicita quem controla a conversa e se ela deve continuar ou reiniciar. Pausa preserva progresso e trabalho pendente. O modo mock e o bloqueio de mensagens reais acompanham essas ações. Miniaturas auxiliam inspeção; downloads autenticados conservam os originais.
