<!-- docs-pair: MOBILE -->
[English](../en/MOBILE.md) · [Português (Brasil)](../pt-BR/MOBILE.md)

# Operação diária no celular

Abaixo de 768 CSS px, o Zigue começa em Conversas. A navegação inferior oferece Conversas, Pedidos quando ativo, Agenda quando ativa e Mais. Ela não reduz o dashboard/sidebar do desktop para caber no telefone.

## Conversas

A lista tem busca e visões Todas, Manuais e Em automação. Abrir um contato mostra apenas cabeçalho compacto com voltar/nome/menu, histórico e compositor. A conversa não tem navegação inferior. Assumir/devolver, estado do fluxo, etiquetas e contexto ficam sob demanda no menu do cabeçalho.

Voltar preserva busca, filtro, posição da lista e foco no contato; não foca a busca nem abre o teclado involuntariamente. O compositor considera a altura visual e safe areas. Imagens carregadas depois mantêm a última mensagem visível apenas quando o operador já acompanhava o fim; não puxam quem está lendo o histórico anterior.

Assumir pausa a automação. Respostas manuais não alimentam campos da coleta. Devolver oferece continuar ou reiniciar deliberadamente pelas mesmas regras do runtime no desktop.

## Pedidos, Agenda e configurações

Pedidos usa cartões legíveis, busca e visões Todos/Prontos/Aguardando; demais status ficam em Mais filtros. O detalhe preserva rótulos livres, origem/versão, originais de foto/PDF, esclarecimentos e finalização escrita por humano. Eventos de Agenda abrem em detalhe próprio com vínculo ao pedido. Aparência e integrações continuam autenticadas; segredos são somente de escrita.

## Autoria básica de fluxos

Mais → Fluxos começa por uma lista navegável de etapas. Crie/edite Enviar mensagem ou Perguntar, adicione conexões básicas e altere condições/destinos. Nós e rotas complexos permanecem no grafo verdadeiro. A interface indica o desktop para configuração avançada; inspector avançado opcional e mapa de toque são secundários, nunca padrão no celular. Selecionar ou abrir uma etapa sem editar não marca o rascunho.

## Limites de verificação

Testes de navegador cobrem 360/390/430×844 CSS px e desktop; a revisão visual inclui expansão em cirílico, inbox, editor, pedidos, configurações e os três temas. São verificações de viewport Chromium, não promessas sobre Safari/iPhone físico, VoiceOver, teclado real ou PWA instalado. Veja [verificação](VERIFICATION.md) para commit/execução exatos e [operação](OPERATORS.md) para as ações do negócio.
