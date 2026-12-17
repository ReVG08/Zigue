# Zigue — guia em português

[English README](../README.md) · [Operação e backups (English)](OPERATIONS.md)

Editor e motor de fluxos de conversa determinísticos, sem inteligência artificial. Open source, self-hosted e em português. O núcleo cuida das perguntas, ramificações, histórico e atendimento; módulos opcionais acrescentam rotinas de negócio.

**Pedidos** acrescenta um card “Criar pedido” com várias informações, cada uma com mensagem, tipo esperado e rótulo livre, reunindo textos e anexos em um pacote, com reserva FIFO e esclarecimentos. Pode ser desligado sem impedir fluxos de preços, suporte ou mensagens simples. **Agenda** é um módulo interno mínimo para entregas, retiradas e prazos; Catálogo, Chamados e Orçamentos são propostas indisponíveis.

Este é um projeto independente, com exemplos fictícios. Funciona sem telefone pelo provedor local. Respostas automáticas e manuais ficam no histórico; envio real por WAHA e pareamento permanecem bloqueados. Não há campanhas ou blasts.

## Idioma e fuso

A interface oferece Português (Brasil), English, Español, Русский e Bahasa Indonesia. A escolha no login/setup é persistida no dispositivo; após entrar, pertence à conta. Estes são idiomas da interface, não promessas de cobertura regional do serviço. Mensagens dos fluxos, rótulos personalizados, nomes e conversas não são traduzidos.

O idioma altera textos, plurais e formatação. O fuso IANA do negócio é independente, com padrão `America/Sao_Paulo`. Instantes ficam em UTC. Um envio às 23:55 de 17/12/2026 em São Paulo continua em `2026-12-18T02:55:00.000Z` após mudar para indonésio e recarregar em um navegador em Jakarta, sem duplicar disparo. Veja o [guia de operação](OPERATIONS.md).

## Executar localmente

Requer Node.js **24.21.0** (linha 24, com `node:sqlite`) e npm. A interface não precisa de build e o servidor não depende de pacotes npm de produção.

```sh
cd Zigue
node scripts/setup-env.mjs
npm start
```

Abra [http://localhost:3210](http://localhost:3210). Na primeira abertura, crie a conta inicial: o usuário sugerido é `admin`, mas você pode escolher outro nome de acesso. Defina uma senha com pelo menos 12 caracteres; não existe senha padrão. Nos próximos acessos, informe usuário e senha. O hash fica no banco privado. O script gera `WEBHOOK_SECRET` e `WAHA_API_KEY` exclusivos em `.env`, com permissão restrita e sem mostrar valores, preservando um `.env` já existente.

Em outra máquina, use `cd` para a pasta em que clonou o repositório. O processo persiste conversas, versões, pedidos, deduplicação e autenticação em `DATA_DIR` (padrão `./data`). Para parar, use `Ctrl+C`; reiniciar conserva os dados. Use apenas arquivos fictícios/autorizados nos testes e nunca coloque documentos pessoais em `public/`.

As variáveis estão em [.env.example](../.env.example). Se alterar `PORT`, ajuste também `PUBLIC_ORIGIN` para a URL usada no navegador. O padrão nativo escuta somente em `127.0.0.1`.

## Docker Compose

Requer Docker Engine/Desktop em execução e Docker Compose. A imagem do aplicativo fixa Node por versão e digest, usa usuário sem privilégios, filesystem de imagem somente leitura, healthcheck configurado e volume persistente.

```sh
node scripts/setup-env.mjs
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Abra [http://localhost:3210](http://localhost:3210) e faça o primeiro cadastro. A porta é publicada apenas no loopback do host. `docker compose logs --tail=50 app` ajuda a diagnosticar a inicialização. `docker compose down` para o aplicativo e conserva os volumes; não acrescente `-v` se quiser manter os dados.

Apenas `app` sobe por padrão. O perfil WAHA é laboratório opcional, isolado, sem porta publicada, sem Internet e sem sessão criada. Não é necessário para o simulador nem representa uma integração operacional com uma conta. Consulte [WAHA: capacidades e limitações](WAHA.md) antes de mudar esse perfil. O script de configuração precisa gerar ambos os segredos antes de qualquer uso do gateway.

Antes de baixar imagens, confira espaço disponível e a localização do armazenamento do Docker. Não mova discos nem limpe caches de outros projetos como parte da instalação.

A configuração deve ser validada com `config --quiet`, mas isso não comprova execução. O workflow Ubuntu x64 executa build, healthcheck e um smoke com persistência após restart usando o provedor mock. Confira o resultado real de CI antes de testar em um servidor; testes nativos sozinhos não confirmam Docker ou VPS.

## Núcleo e módulos

O núcleo inclui dashboard, inbox com uma conversa por contato/provedor, histórico, etiquetas, pausa e retomada, editor visual e simulador. Espera menu numérico, sim/não, texto, texto longo, número, imagem ou anexo, com campos obrigatórios/opcionais e recuperação de entrada inválida. Usa mensagens numeradas em texto para compatibilidade.

O módulo **Pedidos** acrescenta coleta por cards, fila, esclarecimentos e estados operacionais. A ativação é independente do núcleo. Com o módulo desligado, o fluxo e suas perguntas continuam utilizáveis, sem criar pedidos nem gravar campos de pedido; os demais nós continuam funcionando. Pedidos existentes são preservados. A Agenda interna também tem ativação própria. Veja [arquitetura modular e propostas futuras](MODULES.md).

## Aparência e marca da instância

Em **Módulos e ajustes → Aparência**, escolha **Glass** (padrão), **Neobrutalismo** ou **Clássico**. Os temas alteram superfícies, contornos, cantos, sombras, navegação, conversas, editor e login, além das cores. Não modificam fluxos ou pedidos.

Personalize o nome visível, logo, fonte local e paleta. O logo também aparece no login e no ícone da aba. **Ver prévia** aplica o resultado apenas naquele navegador; **Salvar aparência** persiste para todas as contas da instância. **Restaurar padrão do tema** devolve nome/logo Zigue, cores e fonte do tema selecionado, sem apagar dados do negócio. Alertas de contraste ajudam a revisar a leitura.

Logos enviados devem ser PNG, JPEG ou WEBP, até 512 KiB, com tipo real validado. SVG, HTML, CSS livre e fontes remotas não são aceitos. Nome, tema, paleta e logo atual são públicos para renderizar o login; arquivos de conversas permanecem privados. Envie como marca somente conteúdo que possa aparecer antes da autenticação. Apenas o logo atual é servido pela API de aparência.

## Contas da equipe

A área **Usuários** permite criar, listar e desativar contas individuais. **Todos os usuários ativos têm acesso completo**, inclusive a arquivos, conversas, fluxos, pedidos, aparência e gestão de outras contas. Não há papéis ou níveis de permissão nesta versão.

Ao adicionar alguém, escolha seu usuário e uma senha temporária de pelo menos 12 caracteres. O primeiro acesso exige a troca dessa senha antes de liberar o restante da plataforma. Não há cadastro público, SMTP, envio automático de senha ou recuperação por e-mail. Desativar uma conta revoga suas sessões; o último usuário ativo não pode ser desativado.

Ações como assumir/devolver atendimento, editar/publicar fluxo e finalizar pedido registram a identidade individual no histórico/auditoria. Instalações da versão de conta única migram o administrador existente para o usuário `admin`, preservando o hash de senha e vinculando as sessões. Veja [configuração e contratos de acesso](CONFIGURATION.md).

## Criar um fluxo

Escolha um exemplo ou crie um fluxo na área **Fluxos**. Arraste os cards da paleta para o canvas, mova-os para organizar o desenho e arraste conexões entre portas. Selecione um card para editar seu conteúdo. Salve o rascunho e publique após validar as ligações; conversas iniciadas conservam a versão publicada com que começaram.

O card **Perguntar** tem quatro saídas visíveis. Clique na aresta para configurar sua condição, por exemplo resposta exata `1`, `2`, `3` ou `4`; a condição pertence à conexão. Uma aresta “sempre” pode ser uma rota alternativa para entradas sem correspondência; sem essa rota, a pergunta repete a recuperação de entrada inválida. A comparação exata normaliza maiúsculas, acentos e pontuação, preservando a mensagem original no histórico. O `0` pode ser uma opção local, sem reserva para atalho global. Menus numerados em texto deixam claro o que a pessoa deve responder.

Perguntas genéricas opcionais aceitam `pular`; sim/não aceita `1`/`sim` e `2`/`não`. O fluxo também pode informar preços, encaminhar para atendimento humano ou encerrar após uma mensagem, sem depender de Pedidos.

Uma mensagem pode conter texto e mídia. O histórico é preservado mesmo quando um nó não vira campo estruturado. Não há número fixo de perguntas por fluxo ou de esclarecimentos sucessivos; cada mensagem tem limite de segurança de 20 mil caracteres.

## Gatilhos globais no editor

Podem existir vários cards **Gatilho global** no mesmo fluxo. Cada um é uma entrada visual, sem seta de entrada. Configure texto de correspondência, modo exato ou frase delimitada, prioridade e ativação; arraste a saída ao card que deve responder. O destino pode ser uma mensagem, menu, encerramento ou atendimento humano. Novos gatilhos começam desativados; não existem gatilhos ou atalhos globais predefinidos. O `0` continua disponível em menus locais.

Use correspondência exata para uma entrada completa e frase delimitada para reconhecer um termo sem casar pedaços de outras palavras. Gatilhos para menu ou resposta não devem perder um pedido em andamento. Atendimento humano pausa a automação até a retomada pelo operador. Publique e simule cada caminho, incluindo uma entrada que não deva casar.

Os destinos são cards da versão publicada. Não há nó dedicado de chamada a subfluxo reutilizável por referência nesta versão.

## Variáveis de negócio e prévia

Cadastre variáveis em ajustes e use o seletor no editor para inserir valores nas mensagens. `{{empresa.nome}}` e `{{entrega.prazo_estimado}}` são padrões disponíveis. Uma variável de negócio tem nome, valor, unidade opcional e alternativa quando estiver vazia. A prévia ajuda a conferir o texto antes da publicação; variável desconhecida, malformada ou sem valor/alternativa produz erro legível.

O prazo dinâmico de entrega pode mudar sem republicar o fluxo. Ao reservar um pedido, o Zigue salva a previsão daquele momento; `{{pedido.prazo_estimado}}` usa essa previsão preservada, enquanto `{{entrega.prazo_estimado}}` consulta o valor atual. `{{pedido.numero}}` exige contexto de pedido.

Referências avançadas a respostas de campos só são permitidas quando o campo é autorizado para saída e não é sensível. Esses cuidados não criptografam o banco: dados privados e backups continuam exigindo proteção. Variáveis são valores literais, sem execução de código, avaliação de expressões ou IA.

## Criar pedido com várias informações

Ative Pedidos e arraste **um card Criar pedido** ao fluxo. Escolha quantas informações ele deve coletar; adicione, remova ou reordene as etapas dentro do próprio card. Cada etapa tem somente:

1. **Mensagem a enviar:** a pergunta exibida ao contato.
2. **Tipo de resposta:** Mensagem, Foto ou Documento (PDF).
3. **Rótulo na ficha:** o nome livre que identifica aquela resposta no pedido.

Não é preciso criar modelo, esquema ou vínculo de campo. O card reserva **um** número FIFO ao entrar e pergunta as informações na ordem configurada. Uma resposta válida preenche só a etapa atual. Um tipo incorreto repete a pergunta sem avançar nem reservar outro número. Só a última resposta válida deixa o pedido pronto e segue a saída **Após concluir coleta**.

O rótulo pode ser “Nome”, “CPF”, “Endereço”, “Foto do pet” ou qualquer outro nome do negócio, sem campos pessoais fixos. Espere Mensagem para conservar zeros à esquerda em identificadores. Foto e Documento são tipos explícitos, sem inferência pelo rótulo. Construa complementos opcionais por ramificações do fluxo; não há um quarto campo de configuração em cada etapa.

Escolhas de menu, textos, mídias e legendas ficam no pacote da execução. Um anexo espontâneo é associado como avulso quando há um único pedido ativo inequívoco; se houver ambiguidade, permanece no histórico da conversa sem adivinhar o destino. A implementação mantém compatibilidade interna com cards individuais e uma API avançada opcional de modelos; nenhum desses mecanismos é pré-requisito para o card agrupado. Versões publicadas e execuções preservam a configuração utilizada.

Em **Pedidos**, filtre por status e abra o pacote para conferir respostas, escolhas, responsável/variante, anexos e linha do tempo. **Baixar original** exige sessão autenticada e conserva os bytes enviados; miniaturas são prévias. A URL privada é `/api/media/:id?download=1`.

Um esclarecimento declara o tipo esperado e mantém a etapa da execução. Entrada inválida repete a recuperação. Há uma pergunta pendente por vez, com quantos esclarecimentos sequenciais forem necessários. A ação **Retomar** da interface cancela a espera pendente e reapresenta a etapa preservada; não reserva uma palavra de comando nas mensagens do contato.

### Finalizar um pedido

**Pronto** significa que a coleta acabou; **concluído** é um passo posterior. No rodapé do pedido, use **Finalizar pedido**, escreva a mensagem de conclusão e confirme a simulação. A requisição usa uma chave de idempotência: repetir a mesma confirmação não deve duplicar a mensagem nem a conclusão. Enquanto pendente ou em falha, o estado e o progresso permanecem preservados.

Somente uma confirmação bem-sucedida do provedor **mock local** conclui essa operação. O endpoint `/api/orders/:id/finalize` rejeita qualquer provedor diferente de `mock` com HTTP `409` antes de enviar. Esta interface não comprova entrega pelo WhatsApp e não habilita envio real.

A porta **Após finalizar pedido** é independente de **Após concluir coleta**. Conecte-a somente se quiser executar outra etapa depois da conclusão pelo operador. Sem essa conexão, a execução encerra sem enviar boas-vindas, voltar ao menu ou limpar dados automaticamente. Progresso, variáveis e histórico são preservados. Se o atendimento estiver assumido/pausado, a continuação permanece pendente até o operador devolver o atendimento.

## Atendimento humano e mensagens com espera

Na inbox, **Assumir** pausa a automação e permite registrar mensagens manuais simuladas. Entradas continuam no histórico. **Devolver** abre a escolha de continuar ou reiniciar; o modo sugerido vem dos ajustes do negócio. Continuar preserva a etapa e a continuação pendente. Reiniciar é uma ação deliberada: cancela a continuação e mensagens agendadas da execução antiga, volta ao início do fluxo e não cria outro pedido antes de chegar novamente à contratação.

Um card Mensagem pode responder imediatamente ou aguardar o intervalo configurado, em minutos, com sugestão inicial de 30 minutos. A espera é persistente e não deve disparar duas vezes após reiniciar o processo. Atendimento assumido/pausado segura o disparo; reiniciar deliberadamente o atendimento cancela os agendamentos antigos. Tudo permanece no provedor local nesta versão, sem envios reais.

## Agenda interna

Ative Agenda para organizar entrega, retirada ou prazo de um pedido. Informe início, fim e fuso; o intervalo padrão é de 30 minutos quando o fim é omitido. O módulo guarda datas ISO em UTC e o fuso IANA informado, com `America/Sao_Paulo` como padrão de negócio.

Um pedido tem no máximo um evento ativo de cada tipo; salvar o mesmo pedido e tipo atualiza o evento em vez de duplicá-lo. Horários sobrepostos no mesmo recurso são rejeitados. Cancelar preserva o registro, libera o intervalo e atualiza o vínculo do pedido.

Essa agenda é interna, sem Google Calendar, Outlook ou qualquer calendário externo. Não oferece um sistema completo de reserva de serviços, catálogo ou pagamentos. Desativá-la conserva o núcleo e os registros existentes.

## Simular os dois exemplos

Use o **Simulador** com identificadores fictícios, como `pet-ana` e `flor-bia`. A primeira entrada `oi` abre a conversa e mostra o menu; não responde à primeira pergunta. Siga as opções exibidas. JPEG, PNG, WEBP e PDF são aceitos até 5 MiB por arquivo. Perguntas de imagem precisam de imagem; PDF satisfaz pergunta de anexo.

**Gravação de foto de pet** (`pet`): entre em contratar, escolha placa ou quadro, envie a foto, envie o PDF fictício de autorização e escolha se deseja adicionar texto à gravação. Confirme o pedido no fim. Primeiro envie texto na etapa da foto para conferir a recuperação de entrada inválida: a pergunta e a reserva devem permanecer. Depois envie uma imagem válida e confira produto, foto, documento e texto no pedido.

**Floricultura** (`flowers`): entre em comprar, escolha rosas, girassóis ou orquídeas. Responda se quer cartinha; se sim, envie o texto. Responda se quer imagem e envie a foto quando solicitado; a ramificação permite seguir sem imagem. Confirme no fim. Repita com outro contato recusando as opções para testar os caminhos opcionais.

O contato conserva uma única conversa. Um novo atendimento usa a mesma conversa e mantém o histórico. Uma próxima entrada pode iniciar nova execução após o encerramento, mas finalizar o pedido por si só não envia o menu automaticamente. A ação Reiniciar do operador é uma escolha deliberada separada. Use outro identificador fictício quando quiser comparar duas execuções simultaneamente.

### Fila, pausa, retomada e deduplicação

Inicie a contratação de Ana e deixe-a aguardando uma foto. Inicie depois a de Bia e complete-a: Bia pode ser atendida enquanto Ana aguarda; Ana conserva o número reservado antes. Complete Ana e confira datas, ordem e anexos. Os números são imutáveis, e não uma posição compacta recalculada quando outro pedido termina.

O número é reservado **ao entrar no card Criar pedido**, pela ordem de processamento no servidor. Não depende da conclusão das perguntas, da abertura da tela ou de timestamp externo. O histórico conserva os horários e o servidor determina a ordem FIFO. Instantes são armazenados em UTC e a UI usa o fuso IANA do negócio, padrão `America/Sao_Paulo`, independentemente do idioma e do fuso do navegador/servidor.

Na inbox, assuma o atendimento, registre uma resposta manual e simule nova entrada. A entrada deve ser preservada sem avançar o fluxo. Devolva escolhendo continuar e confira a pergunta pendente. Solicite um esclarecimento tipado no pedido, responda pelo simulador e repita o ciclo para registrar detalhes adicionais. “Aguardando retorno” conserva a reserva sem bloquear os outros contatos.

Use a opção de repetir evento no simulador. O mesmo ID deve indicar duplicação e preservar etapa, histórico e pedido. Uma mensagem nova precisa de ID novo. A deduplicação e a atualização do estado são persistidas juntas.

Desative Pedidos e simule os caminhos de preços e suporte: o núcleo deve continuar respondendo sem criar uma reserva. Ative novamente para repetir os exemplos de contratação.

## Segurança e publicação do código

A instalação tem contas locais individuais, senha com hash e sessão autenticada. Todas as contas ativas têm acesso completo; não há RBAC. Cookies não ficam acessíveis ao JavaScript. Mutações da UI verificam origem e exigem header próprio; webhooks usam assinatura HMAC independente. Uploads têm limite, tipos permitidos e verificação de assinatura. Mídias ficam privadas e só são servidas a sessões autenticadas, inclusive o download original.

Mantenha `.env`, `data/`, dumps, mídias privadas, caches e backups fora do Git. Eles podem conter dados pessoais, hashes e credenciais. Ignore e contexto Docker excluem caminhos locais conhecidos; revise tudo antes de publicar:

```sh
git status --short
git diff --cached --stat
git diff --cached
```

Confirme proprietário e visibilidade do repositório GitHub antes do primeiro push. Publique somente fixtures sintéticas autorizadas, código próprio e avisos das dependências. Não publique dados, números, infraestrutura ou credenciais de outra empresa.

Publicação do código não disponibiliza o serviço na Internet. Uso externo requer destino autorizado, HTTPS, retenção e backup, revisão de permissões e integração operacional do gateway. Não há deploy em VPS/live incluído.

WAHA é uma API não oficial: um número pode sofrer restrições e o engine pode parar após mudanças do WhatsApp. Use somente contas e dados autorizados. Não há promessa de evitar bloqueio nem mecanismos de evasão. Veja as [fontes oficiais e limitações](WAHA.md).

## Persistência e backup

SQLite é local. Execute uma instância por diretório de dados; não compartilhe o volume entre réplicas nem use filesystem de rede. Para uma cópia consistente nesta versão, pare o processo e copie **todo** `DATA_DIR`, incluindo bancos de estado, autenticação e aparência, logos e mídias, para um destino privado. No Docker, pare `app` antes de exportar o volume `zigue_zigue_data`. Restaure com o processo parado e as permissões do usuário do contêiner (`uid 1000`).

Guarde `.env` separadamente e proteja-o como segredo. Não use `docker compose down -v` para atualizar. Não há níveis de permissão, criptografia de disco pelo app, sincronização ou expurgo automático de mídia. Planeje retenção e capacidade antes de dados reais.

## Testes

Os testes de motor e API não exigem telefone:

```sh
npm test
npm run check
```

Para testes de interface, instale as ferramentas de desenvolvimento. Os comandos abaixo mantêm o navegador de teste em uma pasta ignorada:

```sh
npm ci --cache .cache/npm
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

A validação pelo app deve percorrer os três temas em desktop/mobile, marca e restauração, contas com troca obrigatória e desativação, os dois exemplos, criar um card agrupado e suas saídas, conectar as quatro saídas de Perguntar, testar gatilhos, imagens, opcionais, entrada inválida, Assumir/Devolver, espera persistente, esclarecimento, fila, datas/ordem e deduplicação. Finalização deve incluir sucesso, falha, repetição e a continuação deliberada, além do núcleo com Pedidos desligado. Testes locais não validam pareamento, entrega real ou compatibilidade operacional completa de WAHA/WEBJS.

O [relatório de verificação](VERIFICATION.md) registra os testes executados, as evidências locais e os limites desta entrega.

## Estrutura e licença

```text
server.js             HTTP, autenticação, uploads e rotas privadas
src/                  motor, módulos, contas, aparência e provedor
public/               interface, editor visual e logo SVG original
test/                 testes locais
scripts/setup-env.mjs configuração exclusiva sem sobrescrever segredos
docs/                 contrato, módulos, integração, design e licenças
compose.yaml          aplicativo e gateway opcional isolado
```

Consulte [operação mobile e limites da revisão](MOBILE.md), [kit de marca](BRAND.md), [contrato interno](CONTRACT.md), [módulos](MODULES.md), [design](DESIGN.md), [configuração e contas](CONFIGURATION.md) e [dependências](DEPENDENCIES.md). Código próprio sob [MIT](../LICENSE); serviços e dependências conservam suas próprias licenças.
