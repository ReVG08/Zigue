# Integração WAHA: contrato e limites

Esta versão funciona no simulador sem telefone. O adaptador WAHA recebe eventos autenticados e normaliza entradas, mas nenhum envio real ou pareamento é habilitado nesta entrega. Respostas automáticas e manuais ficam no histórico local. O perfil Docker do gateway é opcional, sem porta publicada e sem Internet.

## Recursos conferidos em fontes oficiais

Verificação em 2026-12-16. A [FAQ](https://waha.devlike.pro/docs/overview/faq/) e o [anúncio 2026.6](https://waha.devlike.pro/blog/waha-2026-6/) informam que o antigo Plus foi incorporado ao Core a partir de 2026.6.1. O Core está sob [Apache-2.0](https://github.com/devlikeapro/waha/blob/core/LICENSE). Versões anteriores podem ter outras restrições.

| Recurso | WEBJS / decisão no Zigue |
| --- | --- |
| Entrada | Evento `message`; descartar `fromMe` evita responder a si próprio |
| Identidade | Preservar `session` e `payload.id` na chave de deduplicação |
| Texto | `payload.body`; detalhes `_data` não entram no domínio |
| Mídia | `payload.media.url`, `mimetype`, `filename`; URL pode ser nula |
| Envio documentado | `POST /api/sendText` com `session`, `chatId`, `text`; execução real bloqueada no Zigue |
| Menus | Texto numerado, sem depender de listas ou botões interativos |

A [estrutura de eventos](https://waha.devlike.pro/docs/how-to/events/#structure) separa envelope e mensagem. `message.any` também inclui mensagens próprias; não é a assinatura escolhida. Veja [recebimento](https://waha.devlike.pro/docs/how-to/receive-messages/).

A [matriz por engine](https://waha.devlike.pro/docs/how-to/engines/) informa suporte WEBJS a texto, mas não a `sendList`. A imagem ARM usa Chromium; Chrome ARM não aparece na matriz. Receber vídeo em WEBJS requer Chrome. O Zigue aceita JPEG, PNG, WEBP e PDF nesta versão; áudio, vídeo, stickers, listas, botões, grupos e campanhas não fazem parte do contrato. A documentação de [envio](https://waha.devlike.pro/docs/how-to/send-messages/) alerta para a fragilidade dos botões.

## Autenticação e mídia privada

WAHA assina os bytes originais do corpo com HMAC SHA-512. O receptor valida `X-Webhook-Hmac` hexadecimal e `X-Webhook-Hmac-Algorithm=sha512`, com comparação constante, antes de interpretar JSON. O mesmo segredo deve estar no `WEBHOOK_SECRET` do Zigue e em `WHATSAPP_HOOK_HMAC_KEY` do gateway. O timestamp do header não integra essa assinatura. [Especificação HMAC](https://waha.devlike.pro/docs/how-to/events/#hmac-authentication).

O [download de mídia](https://waha.devlike.pro/docs/how-to/receive-messages/#media-files) usa `X-Api-Key`. O adaptador restringe o destino à origem `WAHA_URL` e a `/api/files/`, sem redirects; aplica timeout, limite de 5 MiB e validação do arquivo antes de copiá-lo ao armazenamento privado. Uma URL nula ou arquivo rejeitado não satisfaz pergunta obrigatória de imagem/anexo.

O navegador recebe uma URL privada do Zigue, com sessão autenticada. Miniaturas são prévias; **Baixar original** usa `GET /api/media/:id?download=1`, devolvendo os bytes armazenados com download e nome do arquivo. O gateway e sua chave não são expostos à UI.

Use chave aleatória exclusiva. Mantenha autenticação de `/api/files/`. A [documentação de segurança](https://waha.devlike.pro/docs/how-to/security/) recomenda autenticar a API e proteger o tráfego. A senha da UI e o segredo do webhook têm funções diferentes.

## Laboratório reproduzível

O Compose fixa `arm-2026.6.1` por digest e seleciona WEBJS. O perfil `waha` não inicia no comando padrão. A rede interna impede acesso ao WhatsApp; o gateway não publica porta nem cria sessão. Esse isolamento permite trabalhar sem telefone.

Variáveis configuram somente a API e webhook global para `http://app:3210/api/webhooks/waha`, evento `message`, assinado. `WAHA_BASE_URL=http://waha:3000` produz URLs internas. Tipos de download são limitados; sessões e mídia usam volumes separados. Consulte [configuração oficial](https://waha.devlike.pro/docs/how-to/config/).

Para validar somente a configuração:

```sh
docker compose --profile waha config --quiet
```

A saída expandida sem `--quiet` pode revelar segredos. Não execute pareamento, QR ou envio real para validar esta versão. Liberar rede, vincular conta e ativar uma operação real exigem alterações explícitas e autorização separada.

## Riscos e validação pendente

WAHA é uma API não oficial. Um número pode sofrer restrições ou bloqueio, e mudanças do WhatsApp podem interromper o engine. Use apenas contas e dados autorizados. Não há promessa de continuidade ou de ausência de bloqueio, nem implementação de evasão ou campanhas.

A integração foi baseada na interface documentada e em eventos fictícios. Não foram validados pareamento, entrega real, download de gateway com conta nem compatibilidade operacional completa da imagem WEBJS. Recursos de envio existentes no WAHA não são habilitados só por constarem na matriz.

## Finalização e mensagens agendadas

A ação do operador Finalizar pedido compõe uma mensagem e exige confirmação local. O endpoint `POST /api/orders/:id/finalize` aceita somente provedor `mock`; com qualquer outro provedor retorna `409` antes de enviar. Uma chave idempotente identifica a confirmação. Pendência ou falha conserva estado/progresso; sucesso mock conclui e só segue a porta Após finalizar pedido se ela tiver sido conectada. Sem essa rota, não há boas-vindas ou menu automático. Atendimento pausado retém a continuação até Devolver.

Mensagens com atraso também pertencem à simulação. Persistência, retomada e registro local não demonstram entrega no WhatsApp. Nenhum desses controles remove o bloqueio de envio real nem autoriza conectar conta ou gateway à Internet.
