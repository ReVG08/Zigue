<!-- docs-pair: MODULES -->
[English](../en/MODULES.md) · [Português (Brasil)](../pt-BR/MODULES.md)

# Núcleo e módulos opcionais

O núcleo é editor/motor determinístico de conversas, inbox e simulador. A fila de pedidos não é a tela inicial obrigatória do produto. Desligar Pedidos mantém utilizáveis fluxos completos de preços/suporte/informações e atendimento manual.

| Fronteira | Comportamento implementado |
| --- | --- |
| Núcleo | Grafos versionados, condições explícitas, gatilhos, variáveis, entrada tipada, progresso persistente, deduplicação, histórico e pausa/devolução humana. |
| Pedidos | Coleta agrupada, respostas/mídias estruturadas, reserva FIFO imutável, esclarecimentos, responsável, estados e finalização humana explícita. |
| Agenda interna | Entrega/retirada/prazo por pedido, conflitos de recurso, edição e cancelamento. |
| Catálogo, Chamados, Orçamentos | Somente propostas; não disponíveis como módulos. |

## Pedidos

`settings.ordersEnabled` impede novas criações automáticas sem apagar histórico. Desligado, ações específicas não criam/gravam pedidos; perguntas normais e demais nós continuam. Pedido pronto precisa ter todos os campos obrigatórios ativos.

O nó agrupado `order` contém IDs estáveis de etapa, pergunta, tipo de resposta e rótulo livre. IDs internos ficam ocultos na autoria simples. Cada pedido captura versão de fluxo/modelo e rótulos; edições posteriores não reescrevem coleta ativa.

`order_start`, `order_save`, `order_finish` legados e modelos avançados permanecem compatíveis, mas não são pré-requisito da coleta agrupada simples. Campos condicionais/obrigatórios e regras de saída autorizada/sensível pertencem ao contrato avançado.

Estados são coletando, aguardando cliente, pronto, em atendimento/produção, concluído e cancelado. Espera preserva FIFO sem bloquear prontos. Cancelamento conserva registros. O contato pode abrir outro pedido numa execução posterior; duplicatas não reservam outro.

`next` segue a conclusão da coleta. `afterFinish` segue finalização humana confirmada e é separado. Sem conexão não há follow-up inventado. Pausa segura continuação; confirmação repetida não pode repeti-la.

## Agenda interna

`settings.agendaEnabled` controla novas operações da Agenda. Desativar conserva registros e não desliga variáveis padrão de entrega nem a ficha do pedido.

Cada pedido tem no máximo um evento ativo de cada tipo; salvar novamente pedido/tipo atualiza o vínculo, sem duplicar. Horários sobrepostos no mesmo recurso são recusados. Instantes usam UTC com fuso IANA; a interface usa o fuso do negócio independentemente do idioma.

## Contratos de extensão

Mantenha configuração de módulo explícita, valide referências ao publicar, capture as versões usadas e evite efeitos colaterais entre módulos. Provedores entregam eventos normalizados e recebem disparos; não alteram esquema dos módulos nem contornam pausa humana.

Catálogo futuro pode expor itens/variantes/preços/disponibilidade; Chamados precisa de fila separada de vendas; Orçamentos exige revisão humana/valores versionados; Agenda completa precisa de regras de recurso/horário. São direções de design, não capacidades atuais.

Veja [contrato do motor](CONTRACT.md), [arquitetura](ARCHITECTURE.md) e [ações do operador](OPERATORS.md).
