<!-- docs-pair: INTEGRATIONS -->
[English](../en/INTEGRATIONS.md) · [Português (Brasil)](../pt-BR/INTEGRATIONS.md)

# Preparação, validação e troca controlada de provedor

Configurações → WhatsApp mostra o provedor ativo e configurações separadas de WAHA/Meta. A preparação exige autenticação; endpoints públicos de webhook têm autenticação independente. O simulador usa mock e dispensa telefone.

O pacote Compose inicia WAHA Core sem criar sessão automaticamente. Desenvolvimento nativo usa mock por padrão. Preparação real exige conta autorizada e ação explícita do operador; testes automatizados usam gateways/respostas Graph fictícios e nunca pareiam número real.

## Preparar WAHA

Escolha Preparar WAHA Core e confirme propriedade/gestão. O Zigue cria ou reutiliza a sessão `default` configurada pela API documentada do WAHA. Não desconecta, apaga nem reinicia sessão existente. Mostrar QR de pareamento entrega PNG privado dentro do Zigue; não é necessário expor dashboard/API WAHA ao navegador.

A sessão precisa estar `WORKING` antes da ativação WAHA. Volumes de sessão autorizada existente podem ser reutilizados; sessão QR não é registro Meta. Veja [WAHA](WAHA.md) e [instalação](INSTALL.md).

## Preparar Meta separadamente

Informe Phone Number ID, WABA ID, App ID, URL HTTPS do webhook e os campos protegidos de access token/app secret/verify token. Campos secretos vazios conservam valores salvos. Salvar e validar verifica o rascunho; não muda o provedor ativo.

Configure callback e verify token no Meta App Dashboard. O Zigue registra a verificação local bem-sucedida daquela revisão exata. Se o app precisar ser assinado na WABA, use Assinar aplicativo com autorização explícita. O Zigue não cria silenciosamente assinatura do App Meta, registra telefone ou migra número.

A validação confere identidade/expiração/escopos do token, telefone conectado e vínculo WABA, assinatura WABA, assinatura de mensagens do app e callback efetivo incluindo overrides por telefone/WABA. A URL HTTPS efetiva deve corresponder à configurada. Veja [Meta](META.md).

## Ativar somente após prontidão

A prontidão pertence à revisão validada e expira em dez minutos. Trocar para Meta Cloud API exige confirmação separada e revalida sob serialização. Falha preserva WAHA e não chama limpeza de host.

Sucesso confirma o snapshot Meta ativo e uma nova época do provedor uma vez, antes de tentar retirar WAHA. Próximos disparos usam esse provedor; trabalho antigo pendente é cancelado, não reenviado pelo novo. Fluxos, conversas, pedidos, mídia e histórico permanecem; identidades de provedores não são unidas automaticamente.

Se a ponte restrita de host gerencia o sidecar WAHA desta instalação, ela pode parar/remover somente esse contêiner depois do commit. Nunca apaga imagens, volumes ou dados Zigue. Sem ponte ou em falha, a limpeza permanece honestamente pendente/manual e pode ser repetida. WAHA externo/não gerenciado nunca é parado automaticamente.

Retornar ao WAHA também é explícito: confirme propriedade, prepare/reutilize a sessão e exija `WORKING` antes de ativar. Não há fallback silencioso se Meta ficar indisponível.

## Outbox e incerteza

Um ID de aceitação confirma aceitação da API, não entrega/leitura pelo contato. Chaves locais determinísticas impedem avanço duplo por duplo clique/reentrega. Timeout, rede interrompida, 5xx ou resposta ambígua podem deixar envio incerto. Esse trabalho fica retido; repetição automática não presume que WAHA/Meta tenha o mesmo contrato de idempotência.

Mensagens externas com atraso ficam em disparo até aceitação do provedor; só então seguem a saída. O vínculo da conta usa Meta Phone Number ID ou sessão WAHA. Conta alterada não preenche/envia por conversa/pedido da conta anterior; o histórico continua consultável. Troca ou rotação da identidade ativa cancela imediatamente jobs externos pendentes antigos; voltar depois não os revive. Trocar não desfaz requisição já aceita externamente.

Confira o provedor antes de repetir controladamente. Revalidação, época ativa e pausa humana continuam valendo. Não prometa entrega externa exatamente uma vez após resultado incerto.

Veja [segurança](SECURITY.md), [operação](OPERATIONS.md), [arquitetura](ARCHITECTURE.md) e [limites da verificação](VERIFICATION.md).
