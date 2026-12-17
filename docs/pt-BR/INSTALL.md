<!-- docs-pair: INSTALL -->
[English](../en/INSTALL.md) · [Português (Brasil)](../pt-BR/INSTALL.md)

# Instalação e primeira conexão

Use host autorizado com Node.js 24, Docker Engine/Compose v2, disco/RAM suficientes e checkout revisado. O app empacotado é uma instância SQLite local; não compartilhe diretório de dados entre réplicas. Publicar código não implanta o serviço.

## Compose padrão: WAHA Core

```sh
git clone https://github.com/ReVG08/Zigue.git
cd Zigue
node scripts/setup-env.mjs
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

Essa composição seleciona WAHA e inicia o sidecar Core oficial **vazio**, sem criar sessão, imprimir QR ou publicar API/dashboard automaticamente. HTTP do app fica em `127.0.0.1:3210`; atualize `PUBLIC_ORIGIN` se mudar a origem do navegador. O gerador cria `.env` privado com segredos aleatórios novos e preserva arquivo existente.

Abra o app, escolha idioma e crie a primeira conta local; não existe senha padrão. Use Configurações → WhatsApp → Preparar WAHA Core e confirme propriedade/gestão explicitamente. Mostrar QR de pareamento o apresenta dentro do Zigue autenticado. Pareie somente conta autorizada; ativar exige sessão `WORKING`. Testes automatizados não fizeram pareamento real.

A imagem padrão é a versão oficial amd64 2026.11.1. Em arm64, configure imagem/tag/digest arm oficial antes de iniciar; veja [dependências](DEPENDENCIES.md). Não suponha emulação nem altere só a tag.

## Instalação mock sem telefone

Use o override explícito consistentemente em desenvolvimento/CI; ele desativa startup/pull WAHA e seleciona mock:

```sh
node scripts/setup-env.mjs
docker compose -f compose.yaml -f compose.mock.yaml config --quiet
docker compose -f compose.yaml -f compose.mock.yaml up --build -d --wait app
```

Abra o Simulador e use contatos/arquivos sintéticos. Desenvolvimento nativo também usa mock por padrão:

```sh
node scripts/setup-env.mjs
npm start
```

A UI nativa dispensa build frontend ou instalação de dependências npm de produção. Não aponte scripts de teste para instância existente com dados reais.

## Controle gerenciado de host opcional

É instalação separada **Linux root/systemd/Docker rootful**, não privilégio do aplicativo web. Node 24, Docker e imagem/instalação WAHA inicial confiável já devem existir; operações de ensure nunca fazem pull/build.

Coloque checkout/configuração revisados em caminho canônico root-owned como `/opt/zigue`. Arquivos e todos os pais precisam pertencer a root e não permitir escrita de grupo/outros; symlinks são recusados. Execute somente no host escolhido:

```sh
sudo bash /opt/zigue/scripts/install-host-control.sh --compose-file /opt/zigue/compose.yaml --env-file /opt/zigue/.env
cd /opt/zigue
sudo docker compose -f compose.yaml -f compose.host.yaml up -d app
```

O instalador cria `zigue-host-control.service`, configuração fixa root-owned, chave privada de cliente e `ZIGUE_HOST_GID` no env escolhido sem imprimir a chave. O app recebe mounts somente leitura de socket Unix/chave restritos, nunca socket Docker ou sudo. Somente projeto `zigue`/serviço `waha` fixos são gerenciáveis.

Após ativação Meta confirmada, a limpeza pode parar/remover esse sidecar preservando imagens/volumes. Sem ponte funcional fica pendente/manual. WAHA externo nunca é removido pelo helper. Instalação systemd real e host de produção são validações separadas; não relaxe verificações de propriedade.

## HTTPS, Meta e prontidão

Meta exige callback HTTPS público autorizado em `/api/webhooks/meta`, configuração protegida e validação/assinatura/ativação explícitas. Configure proxy revisado e `PUBLIC_ORIGIN` correspondente; não exponha WAHA como atalho. O Zigue não provisiona DNS, certificados, VPS ou migração de conta/número Meta.

Confira CI real do commit escolhido, incluindo saúde/restart Compose Linux e verificações da imagem Core oficial. Parse de configuração ou teste nativo sozinho não comprova prontidão de contêiner/provedor real. Veja [integrações](INTEGRATIONS.md), [operação](OPERATIONS.md), [segurança](SECURITY.md) e [verificação](VERIFICATION.md).
