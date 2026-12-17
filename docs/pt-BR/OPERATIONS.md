<!-- docs-pair: OPERATIONS -->
[English](../en/OPERATIONS.md) · [Português (Brasil)](../pt-BR/OPERATIONS.md)

# Backups, atualização e diagnóstico

Execute uma instância por diretório local completo. SQLite, mídia, contas, marca e estado de integração pertencem à mesma instalação. Não compartilhe o diretório entre réplicas/filesystems de rede.

## Backup privado consistente

Pare o app antes de copiar todo `DATA_DIR`, não um SQLite vivo isolado. Inclua bancos de runtime/autenticação/aparência, mídias, logos, banco de integração **e chave correspondente**. Guarde `.env` separadamente como segredo. Exemplo para Compose padrão:

```sh
umask 077
backup_dir="$HOME/zigue-backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup_dir"
docker compose stop app
docker compose cp app:/app/data "$backup_dir/data"
cp .env "$backup_dir/.env"
docker compose start app
```

Mantenha backup fora do checkout com acesso restrito. Pode conter dados pessoais, hashes, sessões e credenciais. Não publique nem remova `integrations.key`; banco criptografado sem chave não é recuperado resetando o app.

Restaure parado, preserve dados atuais separadamente antes, copie backup/configuração completos correspondentes e ajuste propriedade (`uid 1000` no app empacotado). Confira login, registros, originais, ajustes criptografados e provedor ativo antes de descartar a cópia anterior. Teste recuperação com dados sintéticos.

## Backup WAHA e do controle de host

Volumes de sessão WAHA podem conter autenticação. Se o contêiner existe e está em uso, pare antes da cópia privada consistente; guarde sessões/mídias separadamente dos dados do app. Para sidecar padrão existente, após criar o diretório privado acima:

```sh
docker compose stop waha
docker compose cp waha:/app/.sessions "$backup_dir/waha-sessions"
docker compose cp waha:/app/.media "$backup_dir/waha-media"
docker compose start waha
```

Em sidecar retirado/removido os volumes permanecem, mas `compose cp` exige contêiner existente. Use procedimento offline revisado de exportação/restauração de volume em vez de iniciar, apagar ou recriar gateway automaticamente. WAHA externo precisa de backup próprio. Proteja separadamente configuração/chaves e estado do controlador opcional; nunca coloque no repositório.

## Atualização

Escolha commit/release revisado, faça backup e atualize sem sobrescrever trabalho local alheio. Preserve volumes:

```sh
docker compose build app
docker compose up -d --wait app
docker compose ps
docker compose logs --tail=50 app
```

Na instalação só mock, use o mesmo override `compose.mock.yaml` da criação. Com ponte gerenciada, preserve override/client do host revisados. Nunca use `down -v` para atualizar, resete Docker ou apague armazenamento de outro projeto.

Confira saúde, login, versões publicadas, pedidos salvos, idioma/fuso e prontidão do provedor. Não suponha que binário antigo abra esquema atualizado; rollback pode exigir backup completo correspondente.

## Troca de provedor não migra dados

Use o fluxo confirmado de prontidão, não edição de ambiente ou restart, para trocar provedor ativo. Rascunhos de integração são separados de credenciais ativas. Commit Meta precede retirada WAHA gerenciada; sem controle de host a limpeza fica pendente/manual. Preserve volumes/imagens e gateways externos.

Aceitação da API não é entrega. Confira envios incertos antes de repetir; trocar idioma/reiniciar não deve reenviá-los nem repetir trabalho do provedor antigo. Pausa humana segura automação, inclusive saídas agendadas.

## Tempo

Instantes UTC permanecem fixos. Formatação e entrada de hora local usam o fuso IANA do negócio, padrão `America/Sao_Paulo`, independente de locale/navegador/`TZ` do servidor. `2026-12-17 23:55 America/Sao_Paulo` é `2026-12-18T02:55:00.000Z` mesmo após mudar para indonésio em Jakarta. Teste de relógio controlado verifica um disparo, sem espera real.

## Diagnóstico

| Sintoma | Conferir |
| --- | --- |
| App inacessível | Saúde, porta loopback e rede frontend; parse Compose não comprova execução. |
| Erro de origem | Iguale origem do navegador e `PUBLIC_ORIGIN`; mantenha validação ligada. |
| Usuário revogado/temporário bloqueado | Use conta ativa e conclua troca obrigatória de senha. |
| Foto/PDF obrigatório pendente | Forneça o tipo real esperado; download indisponível/texto não é anexo. |
| QR/sessão WAHA indisponível | Saúde do gateway, chave/webhook documentados e estado da sessão; não exponha dashboard como atalho. |
| Meta não pronta | Token/escopos/expiração, vínculos telefone/WABA/app, callback HTTPS efetivo e revisão do handshake local. |
| Meta bloqueada fora da janela | Entrada recente verificada é necessária; não contorne com texto livre/template não aprovado. |
| Limpeza pendente | Confira propriedade/serviço da ponte opcional; repita limpeza controlada ou retire WAHA externo manualmente. |
| Envio incerto | Confira aceitação no provedor antes de repetir; não há promessa automática de exatamente uma vez. |
| Agendamento esperando | Assumir pausa; devolva controle explicitamente. |
| Logo antigo instalado | Metadados do atalho podem exigir atualização/reinstalação; não há worker offline. |

Revise logs antes de compartilhar; não inclua tokens, corpos de webhook, cookies, queries de challenge ou mídias reais. Veja [instalação](INSTALL.md), [segurança](SECURITY.md) e [verificação](VERIFICATION.md).
