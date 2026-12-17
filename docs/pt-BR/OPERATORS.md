<!-- docs-pair: OPERATORS -->
[English](../en/OPERATORS.md) · [Português (Brasil)](../pt-BR/OPERATORS.md)

# Guia do operador

Use o simulador com contatos sintéticos antes de conectar um provedor. O grafo publicado determina as respostas; o idioma da interface não interpreta intenção nem reescreve mensagens.

## Criar e publicar um fluxo

Adicione Enviar mensagem, Perguntar, Criar pedido, atendimento humano, Encerrar ou um gatilho global. Arraste saídas até destinos e edite a condição na própria aresta. Mensagem envia e segue a saída automática; Perguntar envia e espera nova entrada. Texto numérico exato como `1` e `2` é o padrão de compatibilidade. Sem correspondência ou fallback configurado, entrada inválida permanece na pergunta.

Salve rascunho e publique após validar referências. Conversas iniciadas preservam a versão publicada. Selecionar/abrir card sem editar não marca alteração. Mobile oferece autoria básica por etapas; use desktop em grafos complexos.

Gatilhos globais são cards sem aresta de entrada. Ative deliberadamente, escolha texto exato ou frase delimitada e defina prioridade. Vence a maior prioridade; empates usam ordem estável de ID. São avaliados antes das opções locais, uma vez por evento e apenas com automação ativa. Nenhum atalho vem ligado; `0` pode ser local se não estiver reservado por gatilho ativo. Voltar ao menu preserva coleta suspensa; destino humano pausa o bot.

## Pedidos e FIFO

Pedidos é opcional. Um card Criar pedido contém quantas etapas sequenciais forem necessárias. Cada uma tem somente mensagem, tipo Mensagem/Foto/Documento-PDF e rótulo livre na ficha. Tipo errado não avança nem sobrescreve. Legendas ficam com a mídia, não no campo de texto seguinte.

A entrada reserva um número FIFO imutável. Cliente aguardando mantém esse número enquanto pedidos prontos posteriores podem ser atendidos. A última resposta válida deixa a coleta pronta e segue **Após concluir coleta**; não finaliza o pedido comercial.

Abra a ficha para conferir rótulos, escolhas, origem/versão, originais e linha do tempo. Downloads exigem autenticação. Mídia espontânea vira avulsa somente quando há um pedido ativo inequívoco; do contrário fica na conversa.

Solicite esclarecimentos tipados quantas vezes precisar, um pendente por vez. Respostas anteriores permanecem. Uma resposta válida retoma o ponto preservado; Retomar cancela explicitamente a pendência e reapresenta a coleta.

## Controle humano e finalização

Assumir pausa coleta, gatilhos e saídas agendadas. Entradas ficam no histórico; respostas manuais não alimentam campos. Durante a pausa, o compositor aceita texto e anexos foto/PDF validados. Em Meta, compositor explícito de template aprovado recebe nome/idioma exatos e parâmetros de texto do corpo com confirmação de opt-in; nunca faz fallback para texto livre. Devolver oferece continuar ou reiniciar deliberadamente. Continuar preserva progresso/pedido/variáveis; reiniciar cancela continuação/jobs antigos, começa na entrada publicada atual e não cria outro pedido antes de alcançar seu ramo.

No rodapé da ficha, Finalizar pedido abre composição humana vazia. Somente Enviar e finalizar tenta enviar o texto escrito. Falha mantém o pedido aberto. Aceitação pelo provedor registra a mensagem, conclui o pedido e segue somente **Após finalizar pedido**, uma vez. Aceitação da API não comprova entrega/leitura pelo destinatário ou entrega física.

Envio com resultado de rede incerto fica retido para revisão, sem repetição automática. Confira o provedor antes de tentar deliberadamente; API externa sem idempotência não permite prometer entrega exatamente uma vez. Pausa humana segura a continuação configurada até devolver. Nenhum menu ou boas-vindas sem conexão é injetado.

## Variáveis, Agenda e tempo

Variáveis do negócio são valores literais com fallback opcional. Previsões de pedido são salvas separadamente do padrão mutável do negócio. Referências de campos não sensíveis autorizados podem ser inseridas explicitamente; variável ausente/desconhecida produz erro legível.

Agenda vincula entrega, retirada ou prazo ao pedido. Eventos sobrepostos no mesmo recurso são recusados; cancelamento preserva histórico. Idioma formata valores; o fuso IANA do negócio controla exibição e entrada de hora local. Instantes UTC não mudam após trocar idioma ou fuso do navegador/servidor.

## Arquivos portáteis de fluxo

Configurações → Fluxos permite exportar rascunho ou versão publicada e importar JSON UTF-8 versionado. Confira a prévia e confirme. Mensagens/rótulos autorais podem conter informações privadas: revise antes de compartilhar.

Apenas estrutura e conteúdo autoral permitido são transferíveis. Segredos de configuração, destinatários, clientes, pedidos e mídias são excluídos. Importar cria rascunho novo independente com IDs remapeados; não publica, ativa provedor ou liga módulo. Avisos de variáveis/módulos ausentes exigem revisão. Gatilhos globais importados ficam desligados e atrasos preservados permanecem inativos até publicação deliberada.

Veja [módulos](MODULES.md), [operação dos provedores](INTEGRATIONS.md), [segurança](SECURITY.md) e [contrato do motor](CONTRACT.md).
