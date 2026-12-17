<!-- docs-pair: PRODUCT -->
[English](../en/PRODUCT.md) · [Português (Brasil)](../pt-BR/PRODUCT.md)

# Guia do produto

Zigue é automação determinística de conversas, self-hosted. O núcleo é editor visual de grafo, motor, inbox e simulador; Pedidos e Agenda interna opcionais acrescentam rotinas do negócio. Não há interpretação por IA, serviço de inferência, campanhas ou blasts em massa.

## Escolher modo de trabalho

Use mock para desenvolver sem telefone. O pacote WAHA prepara QR autorizado dentro do aplicativo usando Core oficial. Meta Cloud API tem ajustes protegidos, validação e troca explícita separados. Veja [instalação](INSTALL.md) e [integrações](INTEGRATIONS.md); existir na interface não comprova conexão com conta real.

## Modelar a conversa

Enviar mensagem age imediatamente ou após atraso configurado. Perguntar espera e escolhe condição visível de aresta pela próxima entrada. Menus numéricos exatos são o padrão de compatibilidade; entrada inválida permanece na pergunta se não houver fallback. Gatilhos globais são cards visuais explícitos, avaliados antes das opções locais somente com automação ativa.

Rascunho/publicação separa autoria das sessões atuais. Execuções iniciadas preservam snapshots publicados. Variáveis sem código têm valores literais e comportamento legível quando ausentes; não avaliam código.

## Operar no dia a dia

Conversas conserva histórico por provedor/contato. Assumir pausa o bot e permite responder manualmente sem preencher coleta. Devolver continua ou reinicia explicitamente. Mobile começa em listas pesquisáveis, conversas integrais e detalhes de tarefa; autoria básica fica em Mais.

Pedidos pode ser desligado sem impedir preços/suporte. Card agrupado reserva um número FIFO e coleta etapas de texto/foto/PDF rotuladas; clientes aguardando não bloqueiam prontos posteriores. Esclarecimentos preservam respostas e posição. Coleta pronta difere de finalização: humano escreve a mensagem e somente aceitação bem-sucedida do provedor segue a saída de finalização configurada.

Agenda interna vincula entrega/retirada/prazo ao pedido, recusa conflitos de recurso e conserva cancelamento. Não é calendário externo nem sistema completo de agendamento de serviços.

## Identidade, idioma e compartilhamento

Glass é padrão; Neobrutalista e Clássico compartilham componentes com superfícies distintas. Nome/logo/cores/fontes locais white-label persistem por instância. Contas individuais ativas têm acesso completo; não existe RBAC/cadastro público.

A interface oferece pt-BR (padrão), inglês, espanhol, russo e indonésio. Idioma não traduz conteúdo autoral nem move datas no fuso do negócio. São idiomas da interface, não promessas de serviço regional.

Configurações → Fluxos permite pré-visualizar/exportar rascunho/publicação e importar JSON portátil como rascunho independente. Revise texto autoral por informações privadas antes de compartilhar; segredos de provedor, clientes, pedidos e mídias são excluídos. Gatilhos importados ficam desativados; nada publica ou ativa automaticamente.

Leia [operação](OPERATORS.md), [módulos](MODULES.md), [segurança](SECURITY.md) e [verificação](VERIFICATION.md) antes de testar com dados reais.
