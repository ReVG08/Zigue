<!-- docs-pair: VERIFICATION -->
[English](../en/VERIFICATION.md) · [Português (Brasil)](../pt-BR/VERIFICATION.md)

# Contrato e limites de verificação

Use a [execução CI](https://github.com/ReVG08/Zigue/actions/workflows/ci.yml) cujo SHA corresponde ao commit revisado. Execução verde de outro branch/commit não comprova esta versão. Publicar código é diferente de implantar serviço.

## Reproduzir verificações locais

```sh
npm ci
npm run check
npm run check:docs
npm test
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

CI executa testes nativos/API/localização, jornadas Chromium e Compose/mock/restart isolados em Linux x64. Fixtures adicionais de provedor/imagem/host validam as fronteiras declaradas. Confira resultados reais; parse Compose, resposta fake ou manifest de registry não comprovam contêiner rodando/conta real.

A preparação local não usou conta WhatsApp, conta/token Meta reais, migração de número ou host de produção gerenciado por systemd. Instalação real, pareamento autorizado e entrega ponta a ponta são testes separados. Não há promessa de Safari/iPhone físico, PWA instalado ou favicon em aba nativa.

## Áreas de aceitação necessárias

| Área | Conferir |
| --- | --- |
| Núcleo/Pedidos | Quatro escolhas visíveis nas arestas; coleta agrupada/rótulos; tipos inválidos, foto/PDF/legendas, refresh/reentrega, FIFO/esclarecimentos; módulo off mantém conversas. |
| Controle humano | Assumir para coleta/gatilhos/saída agendada; continuar/reiniciar explícitos; falha de finalização mantém aberto, sucesso segue só a aresta configurada uma vez. |
| Localização/tempo | Chaves/placeholders/plurais nos cinco locales; persistência usuário/dispositivo; conteúdo livre intacto; fuso independente de locale/navegador/servidor. |
| Regressão de fuso | 23:55 de 17/12/2026 São Paulo continua `2026-12-18T02:55:00.000Z` após pt-BR→id, navegador Jakarta e servidor UTC; relógio controlado dispara uma vez. |
| UI/marca | Chromium 360/390/430 e desktop, expansão cirílica, três temas, persistência white-label e wordmark aprovado com Z único. |
| Contas/segurança | Senha temporária, aviso de acesso completo, revogação inclusive corpo tardio, última conta protegida, arquivos privados/uploads estritos. |
| WAHA | Origem Core/versão/engine oficial, sessão vazia/bootstrap seguro, QR privado, eventos assinados, mídia restrita, tipos/legendas e envio incerto em fakes. |
| Meta | HMAC bruto, filtro phone/WABA, lotes, token/escopos/expiração/vínculo/callback/handshake, janela24h, templates aprovados e sem registro automático. |
| Troca/outbox | Prontidão por revisão/expiração, revalidação/confirmação serializadas, commit de época único, sem replay, pendências antigas canceladas/WAHA externo intocado. |
| Ponte de host | Serviço fixo gerenciado, Unix autenticado, configuração root-owned, sem socket Docker/comandos arbitrários; sem apagar imagem/volume e limpeza pendente honesta. |
| Arquivos de fluxo | UTF-8/versão/whitelist/limites, exclusão de dados privados, prévia completa, rascunho/IDs independentes, gatilhos desligados/sem efeitos de ativação. |
| Docs/licença | Guias EN/PT equivalentes, links/âncoras recíprocos/comandos shell iguais; copyright MIT próprio e avisos terceiros separados. |

## Evidências seguras

Somente pessoas, credenciais, arquivos e respostas de provedor fictícios pertencem aos testes. Screenshots do README usam instância mock nova, não dados de cliente. Mantenha traces privados, diretórios de dados, outbox, tokens, chaves e volumes de sessão fora dos artifacts públicos.

Revise árvore/histórico pretendidos antes de publicar. Confirme proprietário/remote, evite force/sobrescrever trabalho alheio e depois confira commit público, README, licença, documentação e CI. Código disponível não comprova prontidão de VPS ou confiabilidade do provedor real.

Veja [contribuições](CONTRIBUTING.md), [segurança](SECURITY.md), [instalação](INSTALL.md) e [limites dos provedores](INTEGRATIONS.md).
