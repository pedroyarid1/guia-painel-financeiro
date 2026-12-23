# Blueprint: Construa seu próprio Painel Financeiro Pessoal com IA e Pluggy

Este repositório é um **blueprint completo de engenharia** para que você — junto com um agente de IA (Claude Code, Cursor, Codex, Antigravity, Windsurf, etc.) — construa do zero a sua própria aplicação de controle financeiro pessoal, conectada automaticamente aos seus bancos e corretoras via **Open Finance (Meu Pluggy)**, rodando 100% no seu próprio computador.

Nada de código pronto engessado nem de categorias que só fazem sentido para outra pessoa: aqui estão a arquitetura, as regras contábeis testadas com bancos brasileiros reais, os aprendizados de integração com a API da Pluggy, o contrato de dados e o roteiro em **6 fases** para a sua IA programar o aplicativo sob medida para você.

---

## O que você vai ter ao final

1. **Um aplicativo web local (Node + SQLite + React)** que sobe com um único comando e guarda tudo em um arquivo `.db` na sua máquina. Nenhum dado financeiro seu vai para servidores de terceiros além do que já está no Open Finance.
2. **Conexão gratuita com seus bancos e corretoras** pelo caminho oficial de uso pessoal da Pluggy (**Meu Pluggy + conector MeuPluggy**), sem mensalidade e sem precisar de servidor na internet ou webhooks.
3. **Modo de demonstração com dados fictícios (`DATA_SOURCE=mock`)**: funciona offline desde o primeiro minuto para você desenvolver, testar telas e experimentar mudanças sem tocar nos seus dados reais.
4. **8 telas completas com Design System Material 3 Expressive próprio + PWA/Android local**:
   - **Visão geral**: patrimônio líquido hoje (contas + investimentos − dívida nos cartões), gasto do mês com previsão de fechamento, últimos 6 meses, top categorias, próximas faturas e alertas.
   - **Gastos**: rosca interativa com drill-down (categoria → subcategoria → transações → edição inline), alternador **"Por fatura / Por data da compra"**, evolução de 12 meses, recorrências/assinaturas e fluxo de caixa (Entrou, Saiu, Saldo do mês).
   - **Transações**: busca instantânea sem acento via SQL (`search_text`, categoria, conta, nota pessoal ou valor em R$), fila **"Para revisar"** do mês com confirmação em lote, preview de impacto de regra, explicabilidade da classificação e exportação CSV. Tudo com botão **"Desfazer"** real.
   - **Cartões**: fatura aberta estimada (calculada pelo ciclo de faturas mesmo quando o banco não envia a data de fechamento), limite usado, histórico de faturas pela soma das compras, projeção de parcelas futuras para 12 meses e atalho "Pagar fatura".
   - **Investimentos**: evolução diária do patrimônio investido, rentabilidade ponderada no tempo (TWR) comparada com **CDI e IPCA** (buscados automaticamente do Banco Central), alocação por classe/instituição/emissor, agrupamento inteligente de caixinhas/CDBs repetidos, linha do tempo de vencimentos e suporte a **investimentos lançados à mão** (incluindo B3 `.SA`, cripto `-USD` e ações/ETFs em dólar via Yahoo Finance e PTAX).
   - **Pagamentos**: iniciação de pagamentos com **autorização do banco** via arquitetura dual — gerador/leitor **BR Code Pix EMVCo/BCB** (QR Code + Copia e Cola, gratuito em qualquer banco) e `PaymentProvider` para **Open Finance ITP / Pluggy Payments** (com modo simulado local `mock`), confirmação em 2 etapas, idempotência, teto diário e trilha de auditoria.
   - **Sugestões**: 12 tipos de alertas calculados localmente (gasto fora do padrão pelo histórico acumulado, possível cobrança duplicada, assinatura mais cara, concentração por emissor/FGC apenas em títulos elegíveis, vencimento próximo, etc.).
   - **Conexões e ajustes**: saúde de cada conexão, validade da autorização anual, ocultação automática e manual de contas sem movimento, gerenciamento de regras de categoria, card de **App Android / Rede Local** (PWA e pareamento QR), tema claro/escuro e modo privacidade (`Alt+H`).
5. **100% moldável ao seu jeito**: suas próprias categorias extras em `local-data/custom-categories.json`, suas próprias regras de estabelecimentos, sua cor-semente para o tema e código limpo documentado.

---

## Como usar este guia com o seu Agente de IA

Você não precisa escrever código manualmente. O repositório foi desenhado para ser lido diretamente pelo seu agente de IA.

### Passo 1: Prepare o ambiente
1. Instale o **Node.js 22.18+** (recomendado Node 24+; `better-sqlite3` já baixa binário pré-compilado na maioria dos sistemas).
2. Clone ou abra este repositório no seu agente de IA com acesso ao terminal e aos arquivos.
3. Rode `npm run doctor` para checar versão do Node, `.env`, `custom-categories.json` e integridade do banco; use `npm run sync` para coleta diária headless (cron/launchd).

### Passo 2: Alinhe suas preferências pessoais com a IA
Antes de mandar a IA construir tudo, leia [docs/07-personalizacao-e-prompts.md](docs/07-personalizacao-e-prompts.md). Lá você encontra **prompts prontos para copiar e colar** em cada etapa e uma lista rápida de escolhas pessoais:
- Quais bancos e corretoras você usa;
- Se você quer alguma categoria própria além das 22 categorias padrão;
- Qual cor-semente (`SEED_COLOR`) você prefere para o tema do app;
- Se você tem investimentos fora do Open Finance (como corretora no exterior).

### Passo 3: Execute o plano em 6 fases
Peça para o seu agente de IA ler `AGENTS.md` e `docs/06-roteiro-de-implementacao-ia.md`, e avançar **uma fase por vez**, rodando os testes automáticos ao final de cada fase:

| Fase | O que a IA constrói | Como validar |
|---|---|---|
| **Fase 1: Fundação e Domínio** | Estrutura do projeto, banco SQLite (10 migrações), gerador de dados fictícios (`mock`), cliente Pluggy (`v2`), motor de sincronização, regras contábeis isomórficas, módulo BR Code Pix/pagamentos e índices BCB/Yahoo. | `npm run typecheck && npm test`. |
| **Fase 2: API REST e Serviços** | Servidor Hono com segurança local/LAN, todas as rotas JSON das 8 telas, ações reversíveis ("Desfazer"), investimentos manuais, pagamentos idempotentes e testes fim a fim. | `npm test`. |
| **Fase 3: Design System M3 Expressive** | Gerador de tokens CSS a partir da cor-semente, molas físicas (`spatial` e `effects`), vigia de quadros de animação, 15 módulos de componentes base (~37 peças), 8 módulos financeiros (11 peças), 7 gráficos Recharts, casca adaptativa PWA/Android e galeria `/design`. | Abrir `/design` e rodar `npm test`. |
| **Fase 4: As 8 Telas** | Implementação das 8 páginas consumindo a API com cache SWR, drill-down, filtros na URL, folhas de detalhe com transição compartilhada, pagamentos com autorização e modo privacidade (`Alt+H`). | Navegar pelas 8 telas com dados fictícios (`npm run dev`). |
| **Fase 5: Polimento e UX** | Checklist de fluidez, responsividade mobile (375 px) e desktop (1280 px), claro/escuro, scrub nos gráficos e verificação de ponta a ponta. | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` e `npm run doctor`. |
| **Fase 6: Conexão Real e Customização** | Conectar bancos no Meu Pluggy, preencher o `.env`, opcionalmente habilitar acesso Android local/LAN ou Capacitor e ajustar categorias e regras. | Seus dados reais no ar em `127.0.0.1:5174`. |

---

## Mapa dos documentos

Todos os detalhes técnicos que a sua IA precisa estão na pasta `docs/`:

1. **[docs/01-arquitetura-e-especificacao.md](docs/01-arquitetura-e-especificacao.md)** — Visão do produto, stack tecnológica, estrutura de pastas, schema completo do SQLite (10 migrações) e requisitos detalhados das 8 telas.
2. **[docs/02-pluggy-na-pratica.md](docs/02-pluggy-na-pratica.md)** — Guia passo a passo para conectar seus bancos de graça via **Meu Pluggy**, e todas as peculiaridades reais do Open Finance no Brasil.
3. **[docs/03-regras-de-negocio-e-calculos.md](docs/03-regras-de-negocio-e-calculos.md)** — A matemática e as regras contábeis isomórficas do painel.
4. **[docs/04-contrato-da-api.md](docs/04-contrato-da-api.md)** — Todas as rotas REST (`/api/*`), segurança local/LAN, links compartilhados (`shared/links.ts`) e tipos TypeScript (`shared/types.ts`).
5. **[docs/05-design-system-e-ux.md](docs/05-design-system-e-ux.md)** — Especificação do Design System Material 3 Expressive, movimento, catálogo de componentes e padrões de UX.
6. **[docs/06-roteiro-de-implementacao-ia.md](docs/06-roteiro-de-implementacao-ia.md)** — Plano de execução passo a passo dividido em 6 fases.
7. **[docs/07-personalizacao-e-prompts.md](docs/07-personalizacao-e-prompts.md)** — Prompts prontos e guia de customização pessoal.
8. **[docs/08-pagamentos-e-android.md](docs/08-pagamentos-e-android.md)** — Pagamentos com autorização do banco (BR Code Pix EMVCo + Open Finance ITP / Pluggy Payments) e uso local no Android (PWA, LAN pareada, Termux e Capacitor).

---

## Princípios de privacidade e segurança

- **Zero vazamento de dados pessoais**: seus dados reais vivem apenas dentro de `local-data/` (ignorado pelo `.gitignore`). Nunca coloque valores, extratos, nomes ou CPFs reais em testes ou commits.
- **Segredos apenas no `.env`**: `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ITEM_IDS` ficam exclusivamente no arquivo `.env` local (nunca no código nem no chat da IA).
- **Apenas leitura**: a conexão via Meu Pluggy / Open Finance é estritamente de leitura. O aplicativo só escuta em `127.0.0.1` (localhost).
