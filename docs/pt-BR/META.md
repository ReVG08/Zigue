<!-- docs-pair: META -->
[English](../en/META.md) · [Português (Brasil)](../pt-BR/META.md)

# Meta WhatsApp Cloud API

Este provedor usa Graph API hospedada da Meta, padrão **v27.0**. É separado do WAHA e não registra/migra telefone nem transforma sessão QR em identidade Cloud API.

## Configuração necessária

Informe Phone Number ID, WABA ID e App ID autorizados, URL HTTPS do callback, access token, app secret e verify token. Tokens/segredos são somente de escrita e ficam no cofre criptografado das integrações. Campos secretos vazios mantêm valores salvos; mudar rascunho não substitui snapshot ativo.

O dashboard atual da Meta pode chamar a WABA selecionada de **Messaging Account**. Para uma WABA existente, a Meta conserva o mesmo ID: informe esse WABA/Messaging Account ID existente no campo **WABA ID** do Zigue, não um novo WAAC ID. **Phone Number ID** continua sendo o identificador atual do telefone selecionado. Essa nomenclatura compatível não registra nem migra nada automaticamente. Veja a [evolução do modelo de contas](https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution/) e a [referência de envio](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages/) da Meta.

Use o Meta App Dashboard para configurar callback e verify token do webhook do app. O `GET /api/webhooks/meta` público do Zigue verifica o challenge e registra marcador da revisão atual do rascunho. Mudar o rascunho invalida esse contexto de prontidão.

## Validação e assinatura

Salvar e validar Meta verifica sem enviar mensagem:

- `debug_token`: token pertence ao app desejado, é válido/não expirou e possui `whatsapp_business_management` e `whatsapp_business_messaging`.
- Telefone está `CONNECTED` e pertence à WABA configurada.
- O app está assinado na WABA e a assinatura de mensagens do app está ativa.
- Callback efetivo, considerando precedência de override telefone/WABA/app, é HTTPS e igual à URL configurada.
- Marcador de verificação local pertence à mesma revisão do rascunho.

Assinatura WABA é ação separada confirmada explicitamente. Faz POST em `WABA_ID/subscribed_apps` somente após validar identidade. Preparar webhook WhatsApp do app continua no Dashboard Meta; o Zigue não registra assinatura do App silenciosamente, migra número ou relaxa verificação que falhou.

Prontidão expira em dez minutos. Ativar exige confirmação separada e revalidação. Veja [troca controlada](INTEGRATIONS.md).

## Entrada e mídia

`POST /api/webhooks/meta` autentica bytes brutos com HMAC SHA-256 do app secret (`X-Hub-Signature-256`) antes de interpretar, filtra identidade phone/WABA e processa toda mensagem suportada em arrays entry/change em lote. Legendas e identidades provedor/mensagem permanecem; duplicatas não avançam duas vezes.

Consulta de mídia usa Graph API e bearer, seguida apenas pelo host/caminho HTTPS de anexos documentado. Downloads recusam redirects, limitam 5 MiB e validam JPEG/PNG/WEBP/PDF reais. Mídia indisponível fica pendente com texto/histórico conservados. O navegador não recebe bearer ou URL de download do provedor.

## Janela de atendimento para saída

Texto/mídia livres exigem entrada verificada do cliente há menos de 24 horas. Fora da janela, ou sem horário de entrada anterior válido, o envio falha antes de chamar a rede. Trocar idioma, repetir ou mudar provedor não cria janela de atendimento.

Não há fallback automático para template. Com a conversa Meta sob controle humano, use o compositor explícito de template aprovado: informe nome/idioma exatos, parâmetros somente de texto no corpo e confirmação de opt-in do contato. O idioma da interface não traduz esses valores autorais. A requisição dedicada confere novamente nome/idioma/WABA como `APPROVED`; falha não envia texto livre alternativo. Não suponha suporte a conteúdo arbitrário ou template de mídia.

ID de mensagem Graph confirma **aceitação da API**, não entrega/leitura pelo destinatário. Resultados incertos de rede ficam retidos para revisão; repetir deliberadamente pode duplicar mensagem aceita externamente. Transições locais e continuação configurada do fluxo continuam idempotentes.

## Fontes e limites de teste

Veja [documentação WhatsApp Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/), [debug de token](https://developers.facebook.com/docs/graph-api/reference/debug_token/), [assinaturas do App](https://developers.facebook.com/docs/graph-api/reference/app/subscriptions/) e [webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/). Revise termos de serviço/API e permissões necessárias à conta selecionada.

Testes usam respostas Graph fictícias e fixtures assinadas. Não foram exercitados token Meta real, onboarding de conta, verificação de callback contra a Meta ou entrega. Idiomas da interface não prometem disponibilidade regional do serviço.
