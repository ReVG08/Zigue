# Configuração da instância e contas locais

## Primeiro acesso e equipe

No primeiro acesso, informe uma senha de pelo menos 12 caracteres. O usuário inicial sugerido é `admin`; é possível escolher outro. Não há senha padrão. Usuários de acesso têm de 3 a 40 caracteres: letras sem acento, números, ponto, hífen ou sublinhado, normalizados sem distinguir maiúsculas/minúsculas.

Em Usuários, uma conta ativa pode listar contas, adicionar uma pessoa e desativar acessos. **Toda conta ativa tem acesso completo**, incluindo dados privados e gestão de outras contas. Não há RBAC, papéis separados ou cadastro público.

Quem cria a conta escolhe uma senha temporária; o novo usuário precisa alterá-la no primeiro acesso. Antes da troca, a API bloqueia os demais recursos autenticados. A alteração exige a senha atual e uma senha diferente, revoga sessões anteriores e emite uma nova sessão para o acesso atual. Não há SMTP, convite ou recuperação de senha por e-mail.

Desativar revoga imediatamente as sessões daquela conta e conserva dados/histórico. O último usuário ativo não pode ser desativado. A interface pede confirmação e mostra o alcance do acesso antes de criar uma conta.

A migração de uma instalação antiga preserva o hash do administrador e o converte em `admin`, vinculando suas sessões. Não é preciso inserir senha antiga em um arquivo de configuração. Estado de contas e sessões fica no `auth.sqlite` privado do `DATA_DIR`.

A auditoria guarda a identidade de quem assume/devolve uma conversa, edita/publica um fluxo e finaliza um pedido, entre outras ações. Ela registra autoria; não cria níveis de permissão ou garante imutabilidade contra quem controla o disco da instalação.

### API de acesso

| Método e caminho | Função |
| --- | --- |
| `POST /api/setup` | Criar conta inicial; usuário omitido usa `admin` |
| `POST /api/login` | Entrar com usuário e senha |
| `GET /api/session` | Estado da sessão e usuário público, sem hash/senha |
| `POST /api/logout` | Revogar sessão atual |
| `GET /api/users` | Listar contas da instância |
| `POST /api/users` | Criar conta com troca obrigatória de senha |
| `POST /api/users/:id/deactivate` | Desativar e revogar sessões |
| `POST /api/account/password` | Trocar senha própria |

Mutações usam JSON, origem permitida e `X-Zigue: 1`, exceto login, além de sessão quando aplicável. A criação inicial só funciona sem conta configurada. Senhas são hashes com salt no servidor e não são retornadas nas listas.

## Aparência

Glass é o padrão de uma instância nova. Neobrutalismo e Clássico alteram componentes completos: painéis, navegação, botões, campos, mensagens, canvas e login. Personalizações pertencem à instância e valem para todas as contas.

Nome visível, tema, fonte e cinco cores podem ser pré-visualizados antes de salvar. A prévia é local ao navegador; Salvar persiste em `appearance.sqlite`. Restaurar padrão do tema selecionado restaura nome/logo Zigue e os presets de fonte/cores daquele tema, preservando contas, conversas, fluxos e pedidos.

O nome visível da plataforma é independente da variável de mensagem `empresa.nome`. Ajuste ambos quando quiser a mesma marca na interface e nas respostas do fluxo.

Fontes vêm de uma lista local. Cores usam `#RRGGBB`. Nome não aceita HTML/caracteres de controle. Alertas indicam combinações de baixo contraste; é possível revisar a prévia antes de salvar.

Logo usa PNG, JPEG ou WEBP de até 512 KiB, com verificação de conteúdo. SVG/HTML enviados, CSS livre e URLs remotas de logo não são aceitos. O logo aparece também no login e no ícone da aba. Só o logo atual é servido pela API; os arquivos de marca ficam separados das mídias privadas de contatos.

### API pública de marca e mutações autenticadas

| Método e caminho | Acesso e função |
| --- | --- |
| `GET /api/appearance` | Público; nome, tema, fonte, paleta e URL do logo atual para renderizar login |
| `GET /api/appearance/logo/:id` | Público; somente o logo atualmente configurado |
| `PATCH /api/appearance` | Autenticado; nome, tema, fonte e paleta validados |
| `POST /api/appearance/logo` | Autenticado; logo raster codificado em base64 |
| `POST /api/appearance/reset` | Autenticado; restaurar padrões do tema selecionado |

Nenhuma dessas rotas públicas fornece credenciais, hashes de senha, conversas, anexos de contatos ou conteúdo dos bancos. O logo é intencionalmente público: não use uma imagem privada como marca. O backup privado de todo `DATA_DIR` inclui também aparência e arquivos de logo.

## Idioma e fuso

A interface oferece pt-BR (padrão), en, es, ru e id. A escolha antes de entrar pertence ao dispositivo. A conta autenticada mantém sua própria preferência, retornada no usuário público e aplicada ao entrar novamente. A migração de contas existentes preserva usuários e sessões, com pt-BR como padrão. Estes são idiomas da interface, não cobertura regional do serviço.

`PATCH /api/account/locale` recebe `{locale}` e exige sessão, origem e cabeçalho de mutação válidos. A API recusa idiomas não suportados e não aceita sessão revogada. Trocar idioma não edita nomes, rótulos, conteúdo dos fluxos, mensagens ou histórico.

O fuso do negócio é uma configuração separada: `settings.businessTimezone`, padrão `America/Sao_Paulo`. Datas operacionais são exibidas e entradas de calendário são interpretadas nesse fuso IANA. Instantes ficam em UTC. Idioma, fuso do navegador e `TZ` do servidor não alteram agendamentos existentes; horários locais inexistentes ou ambíguos por transição de horário de verão devem ser recusados de forma legível.
