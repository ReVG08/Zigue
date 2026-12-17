<!-- docs-pair: CONTRACT -->
[English](../en/CONTRACT.md) · [Português (Brasil)](../pt-BR/CONTRACT.md)

# Contrato de motor, provedores e transferência

## Motor e grafo

`createEngine({dbPath, now?})` mantém snapshot local. `getState()` devolve cópia com fluxos, modelos, conversas, pedidos, ajustes, variáveis, calendário, agendamentos e auditoria. Estado/identidades de eventos são confirmados juntos; duplicatas provedor/evento não avançam duas vezes.

Grafo tem `start`, nós e arestas. Aresta tem `id/source/target/condition` (`exact` ou `always`) e `sourcePort:'afterFinish'` opcional. Condições ficam nas arestas; Perguntar espera nova entrada. Publicar valida destinos, alcançabilidade, conflitos de gatilho e ciclos automáticos. Snapshots publicados ficam fixos nas execuções ativas.

Tipos do núcleo incluem `message`, `ask`, `trigger`, `resume`, `human`, `end`; menu/yesno/text/number/image/attachment legados e ações avançadas de pedido continuam suportados. Gatilhos não têm entrada, usam prioridade/desempate estáveis e ativação explícita. Não existe comando global `0` implícito.

## Pedido agrupado, esclarecimento e controle

`order` tem IDs estáveis ordenados de etapa com prompt, `responseType:message|image|document` e rótulo livre, além de `next` e `afterFinish` separado. Entrada reserva uma ficha FIFO e pergunta a primeira etapa. Entrada válida preenche só ela; tipo errado não avança. Legenda fica separada; mídia indisponível conserva texto e não preenche anexo obrigatório. Concluir deixa pronto e segue `next`.

Pedidos preservam versões de fluxo/modelo/rótulos. Modelos avançados podem ter campos obrigatórios/condicionais, sensibilidade e autorização explícita de saída. Ready/processing exige campos obrigatórios ativos; done não é atalho de status genérico.

Esclarecimento guarda uma pergunta tipada pendente e o ponto anterior da coleta. Resposta inválida mantém espera; válida conserva itens anteriores e retoma. Retomar explicitamente cancela esclarecimento. Assumir pausa gatilhos/coleta/saídas agendadas; continuar preserva estado, reiniciar cancela jobs/continuações antigos sem apagar histórico.

Finalização prepara mensagem humana com chave. Falha ou envio incerto mantém pedido aberto. Aceitação confirmada conclui e segue somente `afterFinish`, uma vez, ou segura continuação durante pausa. Aceitação não é comprovante de entrega.

## Rotas públicas e autenticadas dos provedores

| Rota | Fronteira |
| --- | --- |
| `POST /api/conversations/:id/messages` | Texto/mídia privados com pausa, vínculo provedor/conta atual e chave estável |
| `POST /api/conversations/:id/template` | Só Meta ativa com pausa, opt-in explícito, template textual exato aprovado/chave estável |
| `POST /api/flows/export/preview`, `/api/flows/export` | Prévia de rascunho/publicação e confirmação com hash correspondente |
| `POST /api/flows/import/preview`, `/api/flows/import` | Prévia JSON validada e confirmação de hash/novo rascunho |
| `GET /api/integrations` | Estado autenticado redigido, nunca valores secretos salvos |
| `PUT /api/integrations/meta` | Salvar rascunho protegido |
| `POST /api/integrations/meta/validate` | Verificações de prontidão upstream/locais somente leitura |
| `POST /api/integrations/meta/subscribe` | Assinatura WABA confirmada explicitamente |
| `POST /api/integrations/meta/activate` | Confirmar, revalidar revisão e confirmar época |
| `POST /api/integrations/waha/bootstrap` | Preparar sessão com confirmação de propriedade |
| `GET /api/integrations/waha/session`, `GET /api/integrations/waha/qr` | Estado autenticado/QR privado sem cache |
| `POST /api/integrations/waha/prepare`, `POST /api/integrations/waha/activate` | Retorno/preparação explícitos e ativação condicionada a WORKING |
| `POST /api/integrations/cleanup/retry` | Limpeza controlada de sidecar gerenciado pendente |
| `POST /api/integrations/dispatches/retry`, `POST /api/integrations/media/retry` | Recuperação controlada, não replay automático |
| `GET /api/webhooks/meta` | Challenge público de verify token do rascunho atual |
| `POST /api/webhooks/meta` | HMAC SHA-256 bruto e identidade phone/WABA configurada |
| `POST /api/webhooks/waha` | HMAC SHA-512 bruto e identidade sessão/mensagem normalizada |

Mutações autenticadas preservam sessão/origem/cabeçalho e revogação. O store guarda segredos criptografados, rascunhos/snapshots ativos, prontidão por revisão de dez minutos e ativação serializada. Outbox vincula jobs a provedor/época ativos, retém envio incerto e cancela trabalho obsoleto na troca. Limpeza gerenciada sucede commit; WAHA externo não é tocado.

## Tempo e localização

Jobs persistem instantes UTC e identidade do disparo; `processScheduled({now})` fornece relógio controlado de teste. Pausa segura vencidos; execução inválida/reiniciada cancela. Locale afeta formatação, não conteúdo, fuso do negócio ou horário do job. Entrada de calendário usa fuso IANA configurado e rejeita horários ambíguos/inexistentes.

## Esquema portátil de fluxo

Arquivos são JSON UTF-8 com `format:'zigue-flow'`, `schemaVersion:1`, `flow:{name,graph:{start,nodes,edges}}` e referências contendo **somente chaves** de variáveis, nomes de módulos e **somente IDs** de modelos externos. Não exporta valores de configuração/segredos, destinatários, contatos, pedidos reais, mídia, histórico ou conteúdo de modelos.

Rascunho ou última publicação é pré-visualizado antes de exportação explícita. Texto autoral não é redigido automaticamente e pode conter valores privados colados. Importar recusa propriedades/versões/tipos/referências desconhecidos e não busca URL. IDs novos remapeiam nós/arestas/etapas consistentemente; gatilhos ficam desativados e atrasos preservados não rodam antes de publicação deliberada. Não muda fluxo padrão, provedor, módulos ou registros existentes.

Limites de segurança da transferência são 1 MiB, profundidade 16, 500 nós, 2.000 arestas e 5.000 perguntas totais. Protegem o parser; não impõem autoria de cinco perguntas. Variáveis/módulos/modelos externos ausentes geram avisos, não ativação silenciosa.

Veja [arquitetura](ARCHITECTURE.md), [provedores](INTEGRATIONS.md), [operação](OPERATORS.md) e [segurança](SECURITY.md).
