<!-- docs-pair: SECURITY -->
[English](../en/SECURITY.md) · [Português (Brasil)](../pt-BR/SECURITY.md)

# Segurança e tratamento de dados

O aplicativo pressupõe host confiável e operadores autorizados. Toda conta local ativa tem acesso completo; não há RBAC, cadastro público ou recuperação por e-mail. Acesso à instância não representa separação entre departamentos. Todo usuário ativo pode substituir credenciais das integrações e gerenciar ativação de provedor; valores secretos salvos nunca são devolvidos para leitura.

## Contas e API

Senhas usam hashes com salt e cookies autenticados são HttpOnly. Senhas temporárias da equipe precisam ser trocadas no primeiro login. Desativar revoga sessões, inclusive requisições cujo corpo termina após revogação; a última conta ativa é protegida.

Mutações validam origem, JSON e cabeçalho do aplicativo. Configure `PUBLIC_ORIGIN` para a origem real do navegador. Webhooks não usam cookie da UI: WAHA valida HMAC SHA-512 do corpo bruto; Meta HMAC SHA-256 e identidade phone/WABA configurada. O GET de challenge Meta valida verify token e marca somente a revisão atual da configuração.

Não registre credenciais, cookies, corpos completos de webhook ou query strings do challenge. Verify token pode aparecer na query de verificação Meta; configure logs do proxy de acordo. O Zigue não registra URL completa, cabeçalhos ou corpo desse protocolo. No proxy HTTPS, remova ou desative query strings do access log em `/api/webhooks/meta`.

## Segredos e arquivos

Segredos das integrações são somente de escrita para a interface e criptografados com AES-256-GCM em `integrations.sqlite`. A chave local aleatória `integrations.key` usa modo 0600; banco/chave ficam no diretório privado de dados. Preserve juntos. Chave ausente com banco criptografado existente falha de forma fechada em vez de resetar credenciais.

Isso protege valores de integração armazenados, mas não garante proteção contra invasão do host/app que leia a chave. Demais estado/mídia são dados privados no filesystem, não arquivos de clientes criptografados pelo aplicativo. Proteja host, volume e backups.

Uploads de conversa permitem JPEG/PNG/WEBP/PDF reais até 5 MiB. Marca aceita raster validado até 512 KiB; não há upload arbitrário de SVG/HTML/CSS. Downloads de provedor usam regras exatas de origem/host/caminho, timeout e sem redirects; nunca enviam segredo de gateway/bearer ao navegador. Originais e QR privados exigem autenticação; QR não recebe cache.

A marca atual da instância é intencionalmente pública para o login. Não pode conter imagem privada, token ou registro de cliente.

## Fronteiras de provedor e host

Ativar Meta exige conferir token/app/WABA/telefone/callback, handshake local da mesma revisão, prontidão não expirada, revalidação e confirmação explícita. Salvar rascunho não ativa. Saída Meta livre fora da janela de 24 horas verificada é bloqueada; não existe desvio automático por template.

WAHA é não oficial e pode sofrer restrições do número. Use somente API documentada e imagem oficial upstream. Não há modificação de proteção, campanha em massa ou evasão.

A ponte opcional de host usa socket Unix e chave de cliente separada. Configuração root-owned fixa projeto/serviço Compose; o app não recebe socket Docker, sudo ou executor arbitrário. Remover sidecar gerenciado preserva volumes/imagens; instalações externas ficam manuais. Não relaxe verificações de propriedade de arquivos para concluir a instalação.

## Compartilhar fluxos

JSON portátil exclui configurações, cofres, destinatários, clientes, pedidos e mídias. Texto autoral ainda pode conter tokens, números ou URLs privadas colados. Revise toda a prévia antes de exportar/anexar arquivo. Importação valida versão/whitelist/limites, não busca URLs, remapeia IDs, desativa gatilhos e cria somente rascunho.

## Publicação e relato

Mantenha `.env`, bancos, chaves, sessões, uploads, mídias privadas, dumps, caches e backups fora do Git e do contexto Docker. Publique somente código revisado e screenshots/fixtures sintéticos. Revise histórico pretendido e árvore final.

Não coloque registros privados ou segredos em issues públicas. Combine canal privado com o mantenedor para achados sensíveis. Testes com fakes não comprovam entrega de provedor real ou prontidão de produção. Veja [operação](OPERATIONS.md), [provedores](INTEGRATIONS.md) e [verificação](VERIFICATION.md).
