# Guia de Construção: Painel Financeiro Pessoal (Instruções para o Agente de IA)

Você está em um repositório de **blueprint de engenharia**. Sua missão como agente de IA é construir (ou evoluir) uma aplicação web local de controle financeiro pessoal e investimentos, integrada à Pluggy (via Meu Pluggy / Open Finance) e ao Banco Central, seguindo rigorosamente as especificações da pasta `docs/`.

---

## 1. Ordem de leitura obrigatória antes de escrever código

Antes de iniciar qualquer fase, leia os documentos de referência abaixo:

1. `docs/06-roteiro-de-implementacao-ia.md` — **Seu plano de execução em 6 fases.** Siga a ordem das fases, implemente os testes pedidos em cada uma e nunca avance para a próxima fase com testes quebrados ou erros de TypeScript.
2. `docs/01-arquitetura-e-especificacao.md` — Stack, configuração do Node/TypeScript/Vite, estrutura de diretórios, as 8 migrações SQLite e requisitos das 7 telas.
3. `docs/02-pluggy-na-pratica.md` — Como a API real da Pluggy e o conector proxy `MeuPluggy` se comportam na prática (paginação v2, inferência de instituição, contas fantasmas, cartões sem data de fechamento, caixinhas do Nubank, leitura vazia quando a autorização expira).
4. `docs/03-regras-de-negocio-e-calculos.md` — Regras puras de domínio (centavos inteiros, normalização de sinal, chave local estável, árvore de 22 categorias + `custom-categories.json`, categorização em camadas, detecção de movimentações, definição única de gasto do mês, fila de revisão, TWR de investimentos, 12 sugestões).
5. `docs/04-contrato-da-api.md` — Contrato completo das rotas REST (`/api/*`), parâmetros, links entre telas (`shared/links.ts`) e tipos compartilhados (`shared/types.ts`).
6. `docs/05-design-system-e-ux.md` — Design System Material 3 Expressive próprio, tokens gerados por `@material/material-color-utilities`, molas físicas, vigia de `requestAnimationFrame` (`data-frames="paused"`), componentes base, componentes financeiros e gráficos Recharts.
7. `docs/07-personalizacao-e-prompts.md` — Como adaptar o painel às preferências pessoais do usuário sem sujar o motor principal.
8. `docs/08-pagamentos-e-android.md` — Pagamentos com autorização do banco (BR Code Pix EMVCo + Open Finance ITP / Pluggy Payments / mock) e execução local no Android (PWA, LAN pareada, Termux e Capacitor).

---

## 2. Regras inegociáveis de arquitetura e código

- **Idioma**: textos da interface, mensagens de erro da API, documentação e conversas com o usuário em **português (pt-BR)**. Código, nomes de variáveis/funções/tipos e mensagens de commit em **inglês** (imperativo, commits pequenos por fase/onda).
- **TypeScript nativo no Node**: o servidor roda TypeScript diretamente pelo Node (`node --watch server/src/index.ts`, Node `>=22.18`, recomendado 24+). Portanto:
  - Todos os imports relativos devem incluir a extensão `.ts` ou `.tsx`;
  - Use `import type` para imports apenas de tipo;
  - Não use `enum`, `namespace` nem `parameter properties` em construtores (incompatíveis com o strip-types nativo do Node).
- **`server/src/domain/` 100% isomórfico**: zero imports `node:*` dentro de `domain/`, permitindo reuso futuro direto no Android (WebView / Capacitor).
- **Dinheiro sempre em centavos inteiros**: em todo o banco SQLite e em todos os payloads JSON da API (`...Cents`). Nunca use ponto flutuante para guardar ou somar dinheiro.
- **Sinal normalizado**: internamente (`spend_cents` no banco e `amountCents` na API), **gasto é sempre positivo (`> 0`) e entrada/receita é sempre negativa (`< 0`)**, tanto para conta corrente quanto para cartão de crédito. O valor bruto original da fonte fica guardado em `amount_original_cents`.
- **Uma definição única de Gasto do Mês**: a soma das categorias-mãe que não são de movimentação (`03000000` Investimentos, `04000000` Transferência entre contas próprias) e cujo saldo líquido no mês é positivo (`> 0`). Categorias com saldo líquido zero/negativo no mês ou de movimentação vão para `outside` ("Fora dos gastos"). Um teste automatizado deve provar que `soma(lista de categorias) === total do donut === barra do mês no gráfico de 12 meses === card da Visão geral === "Saiu" no fluxo de caixa === soma(fluxo de caixa diário)`, tanto no critério por fatura (`basis=bill`) quanto por data da compra (`basis=purchase`).
- **Funciona 100% offline com dados fictícios (`DATA_SOURCE=mock`)**: sem arquivo `.env`, a aplicação sobe com um gerador determinístico (com semente) que simula ~14 meses de transações, cartões, faturas, investimentos, snapshots diários, índices do Banco Central e preços de ações/ETFs.
- **Segurança e privacidade**:
  - Por padrão o servidor só escuta em `127.0.0.1` com validação estrita de `Host`/`Origin`. Se `BIND_HOST` for diferente de `127.0.0.1` (acesso LAN pelo Android), recusa iniciar sem `APP_ACCESS_TOKEN` (>= 24 chars).
  - Segredos (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS`, `APP_ACCESS_TOKEN`, `BACKUP_PASSPHRASE`) ficam exclusivamente no `.env` (fora do git). Nunca imprima nem commite segredos.
  - Dados financeiros reais e categorias muito pessoais ficam exclusivamente em `local-data/` (fora do git), inclusive `local-data/custom-categories.json`. Nunca use dados reais do usuário em testes, fixtures ou commits.
  - Pagamentos nunca armazenam senha bancária; exigem confirmação explícita em 2 etapas, `idempotency_key` UUID, respeito ao teto `PAYMENT_DAILY_LIMIT_CENTS` e trilha imutável em `payment_events`.
- **Desfazer real**: toda ação mutável do usuário (recategorizar, criar/apagar regra, marcar movimentação, confirmar fila de revisão, dispensar sugestão, editar/excluir investimento manual, ocultar conta) deve oferecer um botão "Desfazer" no snackbar que chama uma rota da API capaz de restaurar o estado exato anterior no banco. Nunca simule "Desfazer" com `setTimeout` no frontend.
- **Conteúdo nunca depende do fim de uma animação**: abas em segundo plano ou janelas encobertas pausam `requestAnimationFrame`. Use o vigia de quadros em `web/src/design/motion.ts` (`data-frames="paused"` + `[data-settle]`) e o componente `<Presence>` para que nenhum conteúdo fique invisível ou preso.

---

## 3. Continuidade entre sessões e agentes

Se o usuário trocar de agente de IA no meio da construção (ou quando o limite de contexto/uso acabar), o próximo agente deve conseguir retomar imediatamente apenas lendo os arquivos do projeto:
1. Ao iniciar qualquer sessão, rode `git status`, `git log --oneline -5` e `npm test` (se `package.json` já existir).
2. Mantenha a seção **"Estado atual"** e **"Decisões do projeto"** deste `AGENTS.md` atualizadas ao final de cada fase concluída.

---

## 4. Estado atual

- **2026-12-31 (Ciclo do mês / dia do salário + competência por lançamento)**: Migração 11 (`manual_overrides.statement_month`), regra pura `financialMonthForDate` + `monthCutoffDay` (`PATCH /api/settings/cycle`) para deslocar lançamentos de conta corrente dos últimos dias do mês (salário, Pix, boletos e transferências) automaticamente para o mês seguinte mantendo cartões no ciclo da fatura, ajuste manual de competência por lançamento (`PATCH /api/transactions/:key/month`) com Desfazer real, card "Ciclo do mês (dia do salário)" em Conexões, controles na gaveta de transação, badge `Comp.` na listagem, persistência no Firestore endurecida (`insertRows` com união de chaves) e suíte `financial-cycle.test.ts` provando invariante contábil intacta (20/20 suítes, 45/45 testes verdes).
- **2026-12-23 (Sessão persistente + PWA completo + Pagamentos Pix/QR + conciliação + sync de preferências)**: Persistência do login Google corrigida (`authStateReady()` antes de chamadas `/api/*` + sheet "Sua conta" no topo), PWA completo com ícones PNG 192/512/maskable e botão de instalação, fluxo real de Pagamentos Pix otimizado (BR Code QR/Copia e Cola validado em tempo real, leitor de QR pela câmera via `BarcodeDetector`, "Já paguei no banco" com Desfazer real `/reopen`, conciliação automática no sync com link clicável para o lançamento no extrato, gestão de favorecidos com Desfazer e suporte preservado a Open Finance ITP para conta Pluggy full), sincronização de tema/privacidade entre dispositivos via `user_preferences/{uid}`, `<meta name="theme-color">` dinâmico no Android e contagem de avisos na sincronização (19/19 suítes, 43/43 testes verdes).
- **2026-12-23 (Regras 5/5 + endurecimento + docs Pluggy Passport)**: Regras `firestore.rules` endurecidas e re-auditadas com nota **5/5** (as 13 coleções financeiras e `pluggy_connections` fechadas para acesso direto do cliente — Admin SDK only via `/api/*`; `updatedAt` ISO-8601 UTC; `uid`/`ownerId` revalidados no `update`; bloqueio de provedor anônimo no Firestore e em `cloud-app.ts`), PII redigida de `handleFirestoreError`, guarda `prefsLoaded` em `web/src/state/auth.tsx`, e fluxo do **Pluggy Passport** documentado em `docs/02-pluggy-na-pratica.md`.
- **2026-12-22 (Cloud Run 24/7 + Firebase + Pluggy Passport publicados)**: Projeto Starter Tier `massive-vault-g4flp` (`us-west1`), Firestore Enterprise `painel-financeiro-db` (`freeTierLimited`), Firebase Auth Google Sign-In, regras `firestore.rules` auditadas (nota **4/5**, zero achados críticos/maiores/moderados) e publicadas, modo nuvem multiusuário (`server/src/cloud/`, `web/src/firebase.ts`, `web/src/state/auth.tsx`) com configuração segura do **Pluggy Passport** na tela Conexões (`pluggy_connections` server-only). URL ao vivo: `https://painel-financeiro-150380765354.us-west1.run.app`. Local mode 100% preservado (19/19 suítes, 42/42 testes verdes).
- **2026-12-22 (Fase 6 — integração Pluggy endurecida)**: `pluggy-sdk` 0.98 auditado e compatibilizado (`toCalendarDate` preserva `Date` meia-noite UTC, `normalizePluggyDates`, `amountInAccountCurrency` para compras internacionais, paginação de `bills`/`investments`/`fetchAllInvestmentTransactions` com pool de 4 workers, `investmentsSkipped` sem falso `empty_read`, `PluggyPaymentProvider` alinhado a `client.payments` com `PLUGGY_PAYMENTS_SANDBOX`, travas de startup sem credenciais e `npm run doctor -- --live` com aviso de isolamento `DATA_DIR=local-data/real`). `npm run lint` (0 erros), `npm run typecheck` (0 erros), `npm test` (19/19 suítes, 42/42 testes verdes), `npm run build` (1.05s) e `npm run doctor` (6/6 OK). Aguardando usuário configurar `.env` local com Meu Pluggy.
- **2026-12-22 (Fase 5 concluída)**: `npm run lint` (0 erros), `npm run typecheck` (0 erros), `npm test` (18/18 suítes, 35/35 testes verdes), `npm run build` (1.16 s), `npm run doctor` (5/5 OK), verificação no navegador em desktop `1280x800` e mobile `375x812` (corrigido overflow mobile em `base.css`/`finance.css`/`components.css` e grids responsivos; confirmado `360px <= 375px`, zero erros de console, tema claro/escuro e modo privacidade `Alt+H`), fluxo real de pagamentos e Desfazer validados com `Origin` válido (`Origin: null` corretamente bloqueado com 403). Pronto para a **Fase 6** (conexão real ao Meu Pluggy).
- **2026-12-22 (Fase 4 concluída)**: Cliente REST com cache SWR + `AbortController`, estado global, atalhos (`Alt+H`, `[`, `]`, `/`, `r`), todas as 8 telas lazy-loaded (incluindo Pagamentos com BR Code Pix EMVCo + autorização simulada/ITP e card Android/LAN), gate de pareamento `?pairToken=` e 18 suítes de testes.
- **2026-12-22 (Fase 3 concluída)**: Design System Material 3 Expressive (`color.ts` + `tokens.css` gerado via `@material/material-color-utilities` + Vite SSR), molas/vigia de quadros, componentes base/financeiros/gráficos Recharts, `<QrCode>` (`uqr`), PWA (`manifest.webmanifest`, `sw.js`), bridge Android (`native/android.ts`), galeria `/design` e testes WCAG/tokens/format/gestures (14 suítes verdes).
- **2026-12-22 (Fase 2 concluída)**: Todos os serviços, investimentos manuais, pagamentos idempotentes com trilha de auditoria, middleware de segurança `Host`/`Origin`/LAN (`APP_ACCESS_TOKEN`), todas as rotas REST (`/api/*`) e 10 suítes de testes (26/26 verdes, incluindo invariante contábil completa em `bill` e `purchase`).
- **2026-12-22 (Fase 1 concluída)**: Fundação, 10 migrações SQLite, `server/src/domain/` 100% isomórfico (incluindo Pix BR Code EMVCo/CRC16), fontes `mock` e `pluggy` v2, motor de sync com reconciliação `PENDING→POSTED` e `empty_read`, scripts (`dev`, `backup`, `doctor`, `cli-sync`) e 5 suítes de testes (18/18 verdes).
- **2026-12-22**: Blueprint revisado e endurecido (segurança local/LAN, migrações 9 e 10, correções contábeis de data civil/forecast/TWR/FGC, pagamentos com autorização bancária e arquitetura Android local em `docs/08`).

## 5. Decisões do projeto

- `SEED_COLOR`: `#4F46E5` (índigo padrão M3 Expressive; editável em `web/src/design/color.ts` + `npm run tokens`).
- Categorias: 22 categorias padrão + suporte extensível em `local-data/custom-categories.json` (com `kind`: `expense | income | movement` e subcategorias sob categorias-mãe padrão).
- Instituições: 22+ bancos e corretoras brasileiras em `INSTITUTION_PATTERNS`.
- Pagamentos: arquitetura dual — BR Code Pix EMVCo/BCB (100% gratuito e local) + `PaymentProvider` (Mock local e adaptador Pluggy Payments API para Open Finance ITP).
- Android local: PWA instalável + `capacitor.config.ts` / bridge `web/src/native/android.ts` + modo LAN seguro (`APP_ACCESS_TOKEN`) + `server/src/domain/` 100% isomórfico (compatível com Termux e Capacitor SQLite).
- Toolchain: Node `>=22.18` (24+ recomendado), Biome (`npm run lint` / `npm run format`), `npm run sync` headless e `npm run doctor`.
