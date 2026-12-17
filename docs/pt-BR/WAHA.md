<!-- docs-pair: WAHA -->
[English](../en/WAHA.md) · [Português (Brasil)](../pt-BR/WAHA.md)

# Integração WAHA Core

WAHA é uma API HTTP não oficial de WhatsApp, não um serviço Meta. Use somente contas/dados autorizados. Mudanças upstream ou restrições do número podem interrompê-lo; o Zigue não acrescenta evasão, bypass de proteção ou campanhas em massa.

## Upstream selecionado e recursos gratuitos

O gateway empacotado usa WAHA oficial **2026.11.1**, engine **WEBJS**, revisão upstream `985aa2de9cadd2eb9320418b669da98ed69fba30`. É dependência separada [Apache-2.0](https://github.com/devlikeapro/waha/blob/core/LICENSE), não código incluído ou fork renomeado Zigue.

A [FAQ](https://waha.devlike.pro/docs/overview/faq/) informa que antigos recursos Plus passaram ao Core gratuito desde 2026.6.1, sem imagem paga separada. A [matriz de engines](https://waha.devlike.pro/docs/how-to/engines/) e o código selecionado oferecem eventos, `sendText`, `sendImage` e `sendFile` no WEBJS. A [documentação de recebimento](https://waha.devlike.pro/docs/how-to/receive-messages/) cobre download de fotos/arquivos e metadados PDF. É qualificado por versão/engine, não promessa sobre Core antigo ou toda função WAHA.

O Zigue aceita JPEG/PNG/WEBP e PDF até 5 MiB. Usa menus numerados em texto sem exigir listas/botões interativos. Áudio, vídeo, stickers, grupos e campanhas estão fora deste contrato.

## Preparar sessão dentro do Zigue

Use Configurações → WhatsApp → Preparar WAHA Core autenticado, confirme gestão/propriedade e depois Mostrar QR de pareamento. O navegador recebe PNG autenticado e sem cache pelo Zigue; não precisa de chave de API ou porta pública do gateway.

O adaptador consulta `GET /api/sessions/default`. Se ausente, cria `POST /api/sessions` com `start:false` e webhook de mensagem assinado. Atualiza apenas configuração de webhook alterada, preservando outros ajustes; inicia somente sessão parada e nunca chama logout/delete/restart ao preparar. O QR usa `GET /api/default/auth/qr` com `Accept: image/png`. Ativar exige `WORKING`. Use Consultar estado do WAHA para atualizar após pareamento autorizado. Abrir configurações não solicita QR nem consulta sessão automaticamente.

## Webhooks, downloads e envio

Assine `message`, ignore `fromMe`, preserve sessão/ID da mensagem para deduplicação e normalize apenas campos documentados. `message.any` inclui mensagens próprias e não é a assinatura escolhida.

Valide HMAC SHA-512 sobre corpo bruto usando `X-Webhook-Hmac` e `X-Webhook-Hmac-Algorithm` antes de interpretar. O timestamp WAHA não participa desse HMAC; deduplicação durável continua necessária. Use segredo aleatório de webhook e chave de API separados.

`media.url` pode ser nula mesmo com metadados de mídia. Baixe apenas da origem configurada e `/api/files/`, com `X-Api-Key`, timeout, limites/tipo real e sem redirects. Preserve legenda separada. Mídia indisponível/falha fica pendente; não satisfaz foto/PDF obrigatório nem perde texto. Originais são copiados ao armazenamento privado Zigue e servidos apenas por URLs autenticadas.

Saídas usam `POST /api/sendText`, `/api/sendImage` ou `/api/sendFile`, com bytes/base64 privados para mídia. ID retornado significa aceitação da API. Timeout/rede/5xx ou resposta sem ID utilizável ficam incertos, retidos sem repetição automática; não se presume idempotência não documentada do provedor.

## Implantação e limites

O gateway oficial não publica porta nem habilita dashboard. Usa backend interno e rede de saída controlada para acessar WhatsApp. O aplicativo nunca recebe socket Docker. Controle de host opcional pode retirar somente o sidecar gerenciado após ativação Meta confirmada, preservando volumes/imagens. Gateways externos ficam manuais.

Testes automatizados usam HTTP fictício, bytes de QR e eventos assinados. Eles não verificam pareamento real, mídia com conta conectada ou entrega WhatsApp ponta a ponta. Veja [instalação](INSTALL.md), [troca de provedor](INTEGRATIONS.md), [segurança](SECURITY.md) e [sessões upstream](https://waha.devlike.pro/docs/how-to/sessions/).
