<!-- docs-pair: CONTRIBUTING -->
[English](../en/CONTRIBUTING.md) · [Português (Brasil)](../pt-BR/CONTRIBUTING.md)

# Contribuir

Use branch local revisado e fixtures sintéticas. Preserve determinismo, dados do usuário, marca aprovada, overrides white-label e distinção entre núcleo e módulos opcionais.

## Desenvolvimento

Node.js 24 é obrigatório. Produção não tem dependências npm; instalação de desenvolvimento fornece Playwright. Mantenha caches de navegador/npm fora do Git.

```sh
npm ci
npm run check
npm run check:docs
npm test
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH=.cache/playwright npm run test:ui
```

Use override Compose mock explícito para trabalhar sem telefone; nunca pareie conta ou envie mensagem real apenas para validar patch. Testes de provedor devem injetar HTTP fictício e relógios controlados. Não altere contêineres, chaves ou volumes de outros projetos.

## Mudanças e testes

Descreva gatilho concreto e comportamento antes/depois. Acrescente testes relevantes de transição, segurança ou persistência; não replique detalhes triviais da implementação. Preserve deduplicação, pausa humana, snapshots e épocas dos provedores.

Localização usa chamadas explícitas de UI com catálogos pt-BR/en/es/ru/id completos e placeholders/plurais compatíveis. Nunca varra/traduza dados livres. Fuso IANA do negócio é independente do locale. Testes 360/390/430 e desktop consideram expansão cirílica/três temas; viewport não comprova aparelho físico.

Em provedores, verifique versão/engine/API upstream exatos. Mantenha credenciais somente escrita, assinaturas de corpo bruto e distinção aceito/falha/incerto. Não adicione repetição silenciosa, fallback de provedor, migração de conta ou limpeza destrutiva.

## Documentação e fluxos

Todo guia completo tem contraparte EN/PT com links recíprocos no topo. Atualize ambos com comportamento, limites e comandos equivalentes. Execute checker de links locais, âncoras e igualdade de comandos. README principal aponta guias ingleses; português conserva caminho completo de produto/operação, não só índice.

Importar/exportar fluxo deve continuar declarativo, versionado e com whitelist. Sem eval, URLs buscadas, segredos, exportação de destinatários/clientes/pedidos/mídias ou ativação automática. Gatilhos importados ficam desativados; texto autoral precisa ser revisado antes de compartilhar.

## Checklist de pull request

Explique mudança, motivo e verificações realmente executadas. Liste honestamente Docker/provedor real/dispositivo/systemd não verificados. Inclua só screenshots sintéticos. Não comite `.env`, bancos, chaves de integração, sessões, mídias, dumps, caches, backups ou traces privados; revise toda árvore staged.

Contribua somente código/conteúdo que tenha direito de fornecer. Contribuições próprias Zigue usam a [MIT existente](../../LICENSE), **Copyright (c) 2026 Grupo RG Innovation Team**. Preserve avisos/copyright de terceiros; WAHA continua serviço upstream Apache-2.0 separado. Não se introduz aqui acordo adicional de contribuinte nem promessa de patente/propriedade.

Não publique segredos ou clientes em issues. Combine canal privado com mantenedor para relatos sensíveis. Veja [segurança](SECURITY.md), [arquitetura](ARCHITECTURE.md) e [verificação](VERIFICATION.md).
