<!-- docs-pair: README -->
[English](../en/README.md) · [Português (Brasil)](../pt-BR/README.md)

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../public/brand/lockup-dark.svg">
  <img src="../../public/brand/lockup-light.svg" alt="Zigue" width="240">
</picture>
<h1>Conversas determinísticas. Sob seu controle.</h1>
<p>Fluxos de conversa open source e self-hosted, inbox de operação e módulos opcionais. Sem IA.</p>
</div>

![Conversas Zigue com contatos sintéticos](../screenshots/inbox-en.png)

O Zigue segue grafo explícito e versionado: enviar, perguntar, conferir condição e seguir conexão visível. Operadores podem assumir e devolver controle. Pedidos e Agenda interna são opcionais; editor/motor de conversas é o núcleo.

## Recursos

| Área | Incluído |
| --- | --- |
| Fluxos | Rascunho/publicação, condições visíveis, menus numéricos, perguntas tipadas, gatilhos, variáveis literais e progresso/deduplicação persistentes. |
| Inbox/mobile | Histórico por provedor/contato, etiquetas, assumir, continuar/reiniciar explícitos, listas pesquisáveis e conversa integral mobile. |
| Pedidos | Coleta agrupada rotulada de texto/foto/PDF, FIFO na entrada, esclarecimentos, originais privados e finalização humana. |
| Agenda | Eventos internos de entrega/retirada/prazo e conflitos de recurso. |
| Provedores | Mock local, WAHA Core oficial com QR autenticado no app e Meta Cloud API com validação protegida/troca confirmada. |
| Instância | Contas individuais de acesso completo, segredos criptografados, identidade white-label e temas Glass/Neobrutalista/Clássico. |
| Arquivos de fluxo | Exportação/importação JSON UTF-8 versionada com prévia como rascunho independente, sem clientes, mídias ou segredos de configuração. |

Catálogo, Chamados e Orçamentos são propostas. Não há campanhas, serviço de IA ou migração automática de número.

## Início rápido

Exige Node.js 24 e Docker Engine/Compose v2. Confira arquitetura da imagem e espaço livre antes.

```sh
git clone https://github.com/ReVG08/Zigue.git
cd Zigue
node scripts/setup-env.mjs
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

Abra [http://localhost:3210](http://localhost:3210), escolha idioma e crie a primeira conta. Não há senha padrão. Compose inicia WAHA Core oficial vazio; Configurações → WhatsApp autenticado prepara/reutiliza sessão e mostra QR privado. Pareie somente conta autorizada. API/dashboard do gateway não é exposto publicamente.

Para testar **sem telefone ou WAHA**, use o override mock explícito:

```sh
docker compose -f compose.yaml -f compose.mock.yaml config --quiet
docker compose -f compose.yaml -f compose.mock.yaml up --build -d --wait app
```

`npm start` nativo usa mock e dispensa build frontend/dependências npm de produção. O gerador cria segredos aleatórios privados sem imprimir e preserva `.env` existente. Publique apenas [exemplo de ambiente](../../.env.example) com placeholders.

Veja [instalação](INSTALL.md) para imagens oficiais amd64/arm64, HTTPS e ponte Linux opcional. O app nunca recebe socket Docker. ID de aceitação do provedor não é comprovante de entrega; envio incerto exige revisão controlada, não repetição automática.

## Troca de provedor

WAHA usa API Core documentada e WEBJS. Meta tem ajustes separados somente escrita, verificações token/escopos/telefone/WABA/app/callback e handshake HTTPS da mesma revisão. Prontidão expira; confirmação separada revalida antes de ativar Meta.

Somente depois do commit a ponte opcional restrita pode retirar o contêiner WAHA gerenciado desta instalação. Imagens, volumes, conversas e pedidos permanecem. WAHA externo não é tocado; limpeza indisponível fica pendente/manual. Voltar ao WAHA é explícito e exige sessão autorizada funcional. Não há replay de histórico ou fallback silencioso.

Saídas Meta livres exigem entrada verificada na janela de 24 horas; não existe atalho automático por template. Veja [provedores](INTEGRATIONS.md), [WAHA](WAHA.md) e [Meta](META.md). Adaptadores/testes fake não comprovam entrega de conta real ou disponibilidade regional.

## Idioma, identidade e tempo

A interface oferece **Português (Brasil)** por padrão, **English, Español, Русский e Bahasa Indonesia**. A escolha persiste por usuário; login/setup pode salvar preferência do dispositivo. São idiomas da interface, não promessas de cobertura. Mensagens, nomes, rótulos livres e conversas gravados ficam intactos.

Datas usam fuso IANA do negócio, padrão `America/Sao_Paulo`, com instantes UTC independentes. Trocar idioma ou fuso do navegador/servidor não reagenda nada. **17/12/2026, 23:55 São Paulo** continua **18/12/2026, 02:55 UTC**.

![Editor visual com conteúdo sintético](../screenshots/editor-en.png)

<p align="center">
  <img src="../screenshots/mobile-en.png" alt="Lista mobile de conversas sintéticas" width="260">
  <img src="../screenshots/mobile-chat-en.png" alt="Conversa sintética em tela inteira" width="260">
</p>

## Segurança e operação

Contas ativas têm acesso completo; não há RBAC/cadastro público. Sessões, assinaturas de corpo bruto, tipos/tamanhos e downloads privados são validados. Segredos são somente escrita e criptografados localmente; faça backup de banco/chave correspondentes com todo o diretório parado.

Antes de atualizar, faça backup completo privado e preserve volumes. Nunca use `down -v` como atualização. Veja [backup/atualização/diagnóstico](OPERATIONS.md), [segurança](SECURITY.md) e [configuração](CONFIGURATION.md). Código publicado não implanta VPS, proxy, certificado ou conta real.

![Pedido estruturado com foto sintética](../screenshots/order-en.png)

## Guias em português

[Produto](PRODUCT.md) · [Instalação](INSTALL.md) · [Operação](OPERATORS.md) · [Arquitetura](ARCHITECTURE.md) · [Módulos](MODULES.md) · [Contrato do motor/API](CONTRACT.md) · [Integrações](INTEGRATIONS.md) · [Segurança](SECURITY.md) · [Backups/diagnóstico](OPERATIONS.md) · [Configuração](CONFIGURATION.md) · [WAHA](WAHA.md) · [Meta](META.md) · [Fluxos/mobile](MOBILE.md) · [Design](DESIGN.md) · [Marca](BRAND.md) · [Verificação](VERIFICATION.md) · [Dependências](DEPENDENCIES.md) · [Contribuir](CONTRIBUTING.md).

Todo guia tem contraparte inglesa completa vinculada no topo.

## Verificações e licença

```sh
npm ci
npm run check
npm run check:docs
npm test
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

Use a [execução CI do commit exato](https://github.com/ReVG08/Zigue/actions/workflows/ci.yml). Parse Compose/testes nativos não comprovam execução de contêiner ou prontidão VPS. Viewports Chromium não comprovam Safari/iPhone, PWA instalado ou provedor real. Screenshots acima usam UI inglesa, instância mock nova e pessoas/arquivos sintéticos gerados.

Código/assets próprios usam [MIT](../../LICENSE), **Copyright (c) 2026 Grupo RG Innovation Team**. WAHA continua serviço oficial upstream Apache-2.0 separado; demais softwares/serviços preservam [licenças e termos](DEPENDENCIES.md).
