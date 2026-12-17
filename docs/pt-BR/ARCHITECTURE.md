<!-- docs-pair: ARCHITECTURE -->
[English](../en/ARCHITECTURE.md) · [Português (Brasil)](../pt-BR/ARCHITECTURE.md)

# Arquitetura e fronteiras

Zigue é um aplicativo HTTP Node.js único com runtime SQLite local, arquivos privados e interface web. Não possui serviço de IA nem dependências npm de produção.

```mermaid
flowchart LR
  UI["Interface autenticada"] --> HTTP["API HTTP"]
  HTTP --> Core["Motor determinístico versionado"]
  Core --> State["Estado / contas / mídia privados"]
  Core --> Outbox["Outbox persistente"]
  Outbox --> Router["Provedor ativo + época"]
  Router --> Mock["Mock local"]
  Router --> WAHA["Sidecar WAHA Core oficial"]
  Router --> Meta["Meta Graph API"]
  HTTP --> Vault["Cofre criptografado de integrações"]
  HTTP -. operações locais fixas .-> Host["Ponte Unix de host opcional"]
```

## Motor

Grafos compilam arestas explícitas em escolhas determinísticas. Perguntar espera; mensagens agem; gatilhos globais precedem opções locais com automação ativa. Snapshots publicados permanecem fixos em execuções iniciadas. Progresso da conversa e deduplicação de eventos são confirmados juntos. Pedidos/Agenda são opcionais, não pré-requisito de uma conversa completa.

Uma conversa pertence a provedor/conta/contato e conserva histórico de execuções. Trocar provedor não reescreve identificadores nem une registros sem relação. Mídia é normalizada e copiada ao armazenamento privado; legendas ficam separadas do campo coletado seguinte.

## Transporte e disparo

Provedores normalizam entradas e recebem jobs explícitos de saída. A outbox persistente vincula trabalho a época do provedor e identidade determinística do disparo. Provedor ativo, pausa e cancelamento são conferidos antes de enviar. Troca cancela pendências obsoletas em vez de reenviar histórico por outro provedor.

ID de aceitação externa não comprova entrega ao destinatário. Resultado ambíguo de rede permanece incerto e exige revisão/repetição controlada. O aplicativo não inventa garantia externa de idempotência.

## Estado de integração

O store separa rascunho Meta e snapshot ativo. AES-256-GCM protege segredos com chave local; APIs de estado retornam flags/identificadores seguros redigidos. Prontidão por revisão, expiração, revalidação serializada e confirmação controlam ativação. Snapshot/época ativos são confirmados antes de retirar WAHA gerenciado; falha de limpeza permanece pendente/repetível sem desfazer troca confirmada.

## Fronteira de host/rede

O aplicativo não tem socket Docker, executor de comandos arbitrários ou configuração de controle de host gravável. Ponte Unix autenticada opcional permite somente operações fixas no serviço WAHA gerenciado desta instalação. Preserva volumes/imagens e nunca controla gateway externo.

Compose publica o app em loopback do host pela bridge frontend. App/WAHA compartilham backend interno; WAHA usa bridge de saída separada para sua conexão WhatsApp autorizada e não publica porta de dashboard/API. Meta usa HTTPS de saída e webhook HTTPS público com autenticação independente.

## Persistência e escala

Use um processo do aplicativo por diretório local de dados. Não compartilhe snapshots SQLite entre réplicas nem use filesystem de rede. Faça backup parado de estado, mídia, marca e banco/chave correspondentes da integração. Migração automática de número, deploy de infraestrutura real ou calendário externo não fazem parte da arquitetura.

Veja [contratos](CONTRACT.md), [segurança](SECURITY.md), [módulos](MODULES.md) e [operação](OPERATIONS.md).
