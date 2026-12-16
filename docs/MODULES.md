# Núcleo e módulos opcionais

O núcleo é o editor e motor determinístico: versões publicadas, estado por conversa, validação, inbox, histórico, simulador e interface de provedor. Não chama modelos de IA. Desligar Pedidos não bloqueia conversa, preço, suporte ou simulação.

## Pedidos: um card com etapas agrupadas

O card `order`, apresentado como **Criar pedido**, agrupa `steps[]`. O usuário define a quantidade de informações e pode adicionar, remover ou reordenar etapas. Cada etapa tem ID estável interno e três campos visíveis: mensagem (`prompt`), tipo (`responseType`: `message`, `image`, `document`) e rótulo (`label`). Documento significa PDF nesta versão. Nenhum template ou vínculo prévio é exigido.

Entrar no card reserva uma posição FIFO. Cada resposta válida preenche somente a etapa atual; o tipo errado não avança. A última etapa válida torna o pedido pronto e segue `next`, a porta **Após concluir coleta**. Reentregas do mesmo evento não consomem duas etapas. Cards individuais sem `steps[]` continuam aceitos internamente por compatibilidade.

Os rótulos são livres: Nome, CPF ou Endereço são exemplos, sem esquema pessoal fixo. Texto conserva zeros à esquerda. Escolhas, mídias e legendas permanecem no pacote. Anexos espontâneos só são associados a um pedido ativo inequívoco; entradas ambíguas permanecem no histórico da conversa. Etapas do card exigem seu tipo; opcionais são construídos por ramificações, sem um quarto campo de configuração.

A conclusão posterior pelo operador usa `/api/orders/:id/finalize`, com texto e `idempotencyKey`, exclusivamente no provedor mock. Qualquer outro provedor recebe HTTP409 antes de envio. Estado/progresso são conservados durante pendência ou falha; só confirmação mock bem-sucedida conclui.

`afterFinish`, porta **Após finalizar pedido**, é diferente de `next`. Sem rota após finalizar, a execução encerra sem menu, boas-vindas ou limpeza automática. Variáveis, progresso e histórico são mantidos. Atendimento pausado conserva o evento de continuação pendente até Devolver. Repetir confirmação não deve repetir a continuação.

Desativar o módulo impede novas reservas e gravações de campos de pedido, preservando o fluxo e suas perguntas utilizáveis. Pedidos existentes e seus originais privados são preservados. Download autenticado: `/api/media/:id?download=1`.

### API avançada opcional

Para integrações mais específicas, o backend mantém modelos versionados, campos ordenados/condicionais e nós `order_start`, `order_save`, `order_finish`. Essa API não é pré-requisito dos cards e não deve tornar o fluxo comum mais complexo. Modelos e fluxos publicados são capturados em snapshots para preservar execuções anteriores. O [contrato técnico](CONTRACT.md) descreve as estruturas.

Esclarecimentos têm tipo esperado e uma pendência por vez. É possível fazê-los sequencialmente sem limite arbitrário. Resposta inválida conserva a pergunta. Retomar preserva o número e a execução; a ação da UI não cria atalhos globais de texto. `0` pode ser opção de qualquer menu local.

## Atendimento, gatilhos e espera

Perguntar expõe quatro saídas visuais; condições exatas pertencem às arestas e são editadas ao clicar nelas. Uma aresta always pode servir de fallback; sem correspondência nem fallback, a entrada inválida não avança. Cards e conexões são arrastáveis. Gatilhos globais são entradas visuais sem aresta de entrada, podem ser múltiplos e têm modo exato/frase delimitada, prioridade e ativação explícita. Não há atalhos globais padrão.

Assumir pausa. Devolver permite continuar ou reiniciar conforme a escolha do operador, sugerida por `settings.returnMode`. Continuar preserva o progresso. Reiniciar cancela continuações e agendamentos antigos, volta ao início e não reserva outro pedido até sua ramificação.

Mensagens imediatas ou com atraso em minutos (sugestão inicial de 30 minutos na UI) usam agendamento persistente, sem duplicação. Pausa segura o disparo; reinício deliberado cancela a execução anterior. Esta entrega só confirma mensagens pelo mock; não há garantia de entrega pelo WhatsApp.

## Agenda: interna e mínima

Agenda tem ativação própria (`settings.agendaEnabled`, inicialmente false) e organiza entrega, retirada e prazo de pedidos. Eventos em `state.calendarEvents` têm pedido, título, tipo (`delivery`, `pickup`, `deadline`), início/fim, fuso IANA, recurso e status ativo/cancelado. Datas são normalizadas em UTC; o padrão do negócio é `America/Sao_Paulo`.

Salvar sem ID atualiza o evento do mesmo pedido e tipo. Se o fim não for informado, usa 30 minutos. Rejeita intervalos sobrepostos no mesmo recurso, desconsiderando cancelados e o próprio evento editado. Cancelar preserva o registro e libera o horário. O pedido reflete o vínculo ativo.

API: `POST /api/calendar` para salvar e `POST /api/calendar/:id/cancel` para cancelar, com autenticação da UI e header de segurança. Não há Google Calendar, Outlook, calendário externo, cobrança ou booking completo de serviços.

## Contratos de módulos futuros

Catálogo, Chamados e Orçamentos são propostas. **Não estão disponíveis**: não há telas operacionais, endpoints ou persistência desses módulos. A tabela é direção de projeto, sem comportamento implícito no motor atual.

| Proposta | Entrada possível | Responsabilidade futura |
| --- | --- | --- |
| Catálogo | Consulta de item/opção | Produtos, variantes e disponibilidade |
| Chamados | Abertura de solicitação | Responsável, prioridade e resolução |
| Orçamentos | Composição de cotação | Valores, validade e aceite |

Uma extensão deve declarar ID, versão, disponibilidade e ativação, registrar seus tipos de nó, validar antes de publicar e definir o comportamento quando desligada. Efeitos precisam ser transacionais e idempotentes com o evento. Mudanças de esquema não podem alterar snapshots existentes. A UI só deve oferecer ações disponíveis e distinguir claramente propostas futuras.
