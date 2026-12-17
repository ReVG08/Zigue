# Operação no celular

A interface abaixo de 768 px abre em Conversas. A navegação inferior tem Conversas, Pedidos e Agenda quando seus módulos estão ativos, e Mais. O dashboard e a navegação lateral continuam disponíveis no desktop.

## Conversas e tarefas

A lista de conversas tem busca e abas Todas, Manuais e Em automação. Abrir um contato mostra uma tela própria com voltar, nome, histórico e compositor. O menu do cabeçalho reúne assumir/devolver, situação do fluxo e etiquetas. Voltar preserva busca, filtro, posição da lista e foco no contato, sem abrir o teclado de busca.

Assumir pausa o motor. Respostas do operador não alimentam a coleta. Devolver oferece continuar ou reiniciar pelo contrato já existente do motor. O compositor considera a altura visual do navegador e as safe areas; uma imagem carregada depois não esconde a última mensagem nem puxa quem voltou no histórico.

Pedidos usa cartões, busca e visões Todos, Prontos e Aguardando; os demais estados ficam em Mais filtros. O detalhe preserva rótulos, origem e versão, foto/PDF privado, download autenticado e finalização humana. Agenda tem lista, tela do evento e vínculo para o pedido. A edição de previsão continua no pedido.

## Fluxos básicos

Mais → Fluxos abre Etapas. É possível criar um fluxo, editar Enviar mensagem/Perguntar e conectar ou alterar uma condição e seu destino. As rotas pertencem ao mesmo grafo do desktop. Selecionar uma etapa e abrir/fechar o painel sem editar não altera o rascunho. Etapas legadas não são migradas pela simples renderização.

Cards avançados continuam preservados e podem ser revisados. A interface indica o desktop para configurar automações complexas; a edição avançada é explícita. Mapa avançado é uma alternativa secundária com pan, zoom e reenquadramento, sem substituir a criação básica.

## Verificação da revisão

- Chromium: viewports de 360, 390 e 430 × 844 CSS px; desktop 1440 × 1000.
- Três temas reais em mobile e desktop; login e marca também em 1280 × 900 / 390 × 844.
- Inspeção visual de capturas reais: lista, conversa, ações, fila, ficha foto/PDF, finalização, Agenda, Mais, etapas e condição.
- Casos automatizados cobrem busca/rolagem/foco ao voltar; assumir/devolver; cinco rótulos e tipo inválido; foto/PDF; falha e duplo clique na finalização; criação básica, condições, publicação e execução; Agenda e vínculo ao pedido.
- White-label: nome, logo, fontes seguras, paleta, favicon, manifest e reset mantidos.
- Capturas com `prefers-reduced-motion: reduce`, sem animações decorativas.

Execute:

```sh
npm test
npm run check
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

WebKit não está instalado no cache local. Não foi feita instalação grande nem alteração das preferências de automação do Safari. Estes são testes de viewport em Chromium, não testes em iPhone físico. O favicon foi conferido como recurso/DOM, sem inspeção da aba nativa. Instalação PWA, cache do sistema operacional, teclado físico de iPhone e VoiceOver não foram verificados. A linha do tempo ainda pode mostrar um horário ISO na descrição de evento; as datas de navegação e da ficha são formatadas.

A revisão usa branch/worktree e dados fictícios próprios. O preview estável e seu diretório de dados não são alterados. Não houve push, deploy, pareamento ou envio real.
