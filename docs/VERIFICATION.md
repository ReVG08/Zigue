# Verificação da primeira versão

Executada em 16/12/2026 no Mac de desenvolvimento, em `/Volumes/D/Development/Projects/Zigue`. Apenas contatos, credenciais de teste e arquivos sintéticos. Nenhuma conta de WhatsApp foi pareada e nenhum envio real foi feito.

## Resultado

- `npm run check`: aprovado.
- `npm test`: 92 casos de motor, HTTP, contas, aparência, variáveis, calendário e agendamento aprovados.
- `npm run test:ui`: 10 casos integrados em Chromium aprovados em uma única execução (1,3 minuto), mais um teste adicional de navegação por teclado aprovado isoladamente (11 casos de UI no total).
- App nativo: `/health` retorna HTTP 200; dados privados retornam 401 antes do login; instalação principal permanece aguardando criação da conta inicial.
- `docker compose config --quiet`: aprovado. Build, execução e healthcheck no contêiner não foram verificados: o Docker Desktop voltou a responder que não conseguia iniciar. O disco Docker está no D, mas o SSD interno tinha cerca de 2,3 GiB livres na última checagem. Nenhum contêiner alheio foi removido ou reiniciado.

## Casos observados pelo aplicativo real

| Área | Evidência verificada |
| --- | --- |
| Teclado | Enter conecta portas, abre e edita a própria seta e publica; foco visível e condição persistida. |
| Editor | Cards arrastados para o canvas e reposicionados; quatro setas do mesmo Perguntar arrastadas, clicadas e configuradas com condições 1/2/3/4. |
| Criar pedido | Um card agrupado com cinco informações e somente três controles por informação; uma ficha com cinco rótulos, foto e PDF original autenticado; tipo errado não avança. |
| Exemplos | Pet completo com foto, autorização PDF, texto opcional e confirmação; floricultura com flor 2, cartinha e foto, e outra execução sem opcionais. |
| Fila | A entra primeiro; B conclui antes e aparece em Prontos; A mantém número e horário originais. |
| Retomada | Refresh e evento repetido preservam estado; dez esclarecimentos no mesmo pedido; Assumir impede avanço e Devolver permite continuar ou reiniciar. |
| Gatilhos | Cards sem entrada e saídas conectadas; 0 retorna ao menu sem perder ficha; retomar recupera o índice; frase com agente transfere uma vez e respeita pausa; reagente não dispara. |
| Finalização | Modal vazio escrito pelo operador; falha não conclui; duplo clique/repetição não duplica; saída após finalização é distinta da saída após coleta; evento aguarda devolução quando pausado. |
| Atraso | Follow-up de 30 minutos com relógio controlado; persiste, espera na pausa, entrega uma vez e é cancelado por reinício/execução inválida. |
| Variáveis e Agenda | Prazo muda de 2 para 4 dias sem republicar; compromisso anterior permanece; evento interno vinculado ao pedido e persistente. |
| Módulo desligado | Preços, suporte, inbox e simulador continuam funcionando, sem criar pedidos e com dashboard como início. |
| Temas | Glass padrão, Neobrutalismo e Clássico com superfícies diferentes; inbox/editor em desktop e mobile; preview, contraste, logo, fonte, persistência e reset do tema. |
| Usuários | Duas contas fictícias independentes; senha temporária exige troca; ambas têm acesso completo; desativação revoga sessões; último usuário ativo protegido. |

Capturas e relatório HTML ficam em `.artifacts/evidence/` e `.artifacts/ui-report/`. São arquivos locais ignorados pelo Git. Exemplos de capturas: `editor-four-edges.png`, `order-five-fields-photo-pdf.png`, `pet-foto-pdf-esclarecimentos.png` e `themes-glass-mobile-inbox.png`.

## Segurança e persistência

Testes HTTP incluem assinatura HMAC sobre bytes originais, rejeição de URL externa/traversal no download, validação de estrutura e tamanho de arquivos, mídia privada, foto com legenda e mídia indisponível. Após reiniciar o app de teste e reentregar a foto assinada, houve um único pedido e um único anexo, com um só download do provedor fictício.

A revisão encontrou e corrigiu duplicação de mídia, falha de regex em uploads próximos de 5 MiB, vazamento horizontal do canvas mobile, perda de formulário durante carregamento da lista de usuários e uma corrida de revogação. A regressão desta última mantém o corpo HTTP aberto, desativa a conta e confirma que a mutação posterior é recusada.

O índice Git foi revisado: MIT e notas de dependências presentes; `.env`, SQLite, dumps, mídias, caches, capturas e dependências excluídos. Somente fixtures sintéticas geradas pelo código foram incluídas. Proprietário GitHub confirmado: `ReVG08`.

## Limites e pendências

- GitHub não publicado: o conector disponível não cria repositórios, e o navegador chegou à tela de login. O código está preparado localmente; não houve push.
- WAHA/WEBJS foi conferido na documentação oficial e testado apenas por fixtures autenticadas. Pareamento, entrega real, mídia contra um engine conectado e uso operacional de um número não foram verificados. Envio real continua bloqueado, inclusive na finalização.
- O perfil Compose WAHA é laboratório isolado, sem porta pública e sem acesso à Internet. Não representa uma conta operacional.
- Agenda implementa eventos internos de entrega/retirada/prazo. Agenda completa de serviços, Catálogo, Chamados e Orçamentos seguem como extensões futuras.
- Destinos do mapa podem ser reutilizados. Não há mecanismo separado de chamada/retorno de subfluxos por referência.
- Instância única com SQLite; todos os usuários ativos têm acesso completo. Não há RBAC, criptografia de disco pelo aplicativo ou expurgo automático de mídia.
