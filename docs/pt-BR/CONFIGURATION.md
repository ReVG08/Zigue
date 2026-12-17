<!-- docs-pair: CONFIGURATION -->
[English](../en/CONFIGURATION.md) · [Português (Brasil)](../pt-BR/CONFIGURATION.md)

# Configuração da instância, usuários e provedores

Use o [exemplo de ambiente](../../.env.example) com placeholders, não segredos de outra instalação. `scripts/setup-env.mjs` gera `.env` privado sem imprimir valores e preserva arquivo existente. A inicialização nativa usa mock por padrão; o pacote Compose seleciona WAHA. Use o override mock explícito nos testes.

| Configuração | Significado |
| --- | --- |
| `HOST`, `PORT` | Bind nativo e porta no host; Compose publica apenas loopback. |
| `PUBLIC_ORIGIN` | Origem exata permitida para mutações; use HTTPS autorizado atrás do proxy. |
| `DATA_DIR` | Diretório privado de todo o estado persistente. |
| `PROVIDER` | Transporte inicial; editar ambiente não é mecanismo de troca em operação. |
| `WEBHOOK_SECRET`, `WAHA_API_KEY` | Segredos separados de webhook/API, nunca valores visíveis ao navegador. |
| `WAHA_URL`, `WAHA_SESSION`, `WAHA_IMAGE` | Origem do gateway, sessão e imagem oficial da arquitetura. |
| `ZIGUE_HOST_SOCKET`, `ZIGUE_HOST_KEY_FILE`, `ZIGUE_HOST_GID` | Ponte opcional restrita de host, não acesso ao socket Docker. |

## Contas locais

Crie a primeira conta com senha de pelo menos 12 caracteres; não há senha padrão. Usuários de acesso usam 3–40 letras ASCII/dígitos/ponto/hífen/sublinhado e são normalizados sem distinguir caixa.

Toda conta ativa tem acesso completo, incluindo usuários, registros privados e integrações. Não há RBAC ou cadastro público. Novas contas usam senha temporária escolhida localmente e precisam substituí-la no primeiro acesso. Desativar revoga sessões; a última conta ativa não pode ser desativada. Não há SMTP/recuperação de senha.

## Idioma e tempo

Os cinco locales da interface são pt-BR (padrão), en, es, ru e id. A escolha sem login pertence ao dispositivo; autenticada persiste por usuário e volta no objeto público da conta. `PATCH /api/account/locale` exige sessão, origem e cabeçalho de mutação válidos e recusa valores não suportados/sessões revogadas.

Locale não traduz nomes, mensagens de fluxo, rótulos livres ou conversas gravados. `settings.businessTimezone` é independente, padrão `America/Sao_Paulo`. Instantes permanecem UTC; horas locais de calendário e exibição usam o fuso do negócio. Servidor em UTC e navegador em Jakarta não movem compromisso salvo em São Paulo.

## Aparência e valores do negócio

Glass é o padrão, com alternativas Neobrutalista e Clássico. Prévia é local ao navegador; salvar aplica nome/logo/tema/fonte/paleta à instância. Restaurar preserva dados do negócio e das integrações. Somente a marca pública atual é exposta antes do login. Uploads aceitam PNG/JPEG/WEBP validados até 512 KiB, não SVG/HTML/CSS arbitrário.

Nome da plataforma é separado de `empresa.nome`. Variáveis do negócio são valores literais com unidade/fallback; previsões de entrega do pedido capturam um snapshot em vez de adotar silenciosamente padrões posteriores.

## Configuração protegida das integrações

Use Configurações → WhatsApp para preparar, validar e ativar provedor explicitamente. Segredos são somente de escrita; campos secretos vazios conservam o valor salvo. Credenciais Meta em rascunho são separadas do snapshot ativo. Salvar rascunho não troca tráfego. Prontidão pertence à revisão validada e expira; ativar revalida e exige confirmação.

Segredos de integração usam cofre local criptografado. Salve banco e chave com todo o diretório de dados; perder a chave não é resolvido por reset silencioso. Veja [integrações](INTEGRATIONS.md), [segurança](SECURITY.md) e [operação](OPERATIONS.md).
