# 08. Pagamentos com Autorização do Banco e App Android Local

Este documento especifica duas expansões do painel:
1. **Iniciação de pagamentos com autorização do banco** (Open Finance ITP + Pix BR Code);
2. **Uso local no Android** (PWA instalável, acesso LAN pareado, Termux e empacotamento Capacitor).

---

## 1. Pagamentos com Autorização do Banco

### 1.1. Realidade regulatória e prática no Brasil
- **O conector `MeuPluggy` é somente leitura**: ele espelha seus extratos, cartões e investimentos sem permitir movimentar dinheiro.
- **Iniciação de Pagamento via Open Finance (ITP)**: o app nunca vê nem guarda sua senha bancária. Ele cria uma *intenção de pagamento*, redireciona para o aplicativo do banco (com biometria/senha lá) e consulta o status final. Na Pluggy, a **Payment Initiation API** (Pix / Open Finance) oferece *sandbox* gratuito para desenvolvimento, mas em **produção** exige contratação comercial e validação KYB (Iniciador de Transação de Pagamento regulado pelo Banco Central).
- **BR Code Pix EMVCo/BCB (100% gratuito hoje)**: gerar e ler payloads Pix "Copia e Cola" / QR Code segundo o padrão oficial do Banco Central (com CRC16-CCITT `0x1021`) funciona imediatamente sem contrato, com qualquer banco brasileiro — você confirma com 1 toque no app do seu banco.

### 1.2. Arquitetura dual (`BR Code Pix` + `PaymentProvider`)
O painel suporta ambos os caminhos com o mesmo modelo de dados (Migração 10):
- **`server/src/domain/payments.ts`** (100% isomórfico):
  - Detecção/validação de chave Pix (`cpf`, `cnpj`, `email`, `phone`, `evp`);
  - Montagem e validação do payload **BR Code Pix EMVCo/BCB** com cálculo **CRC16-CCITT** (polinômio `0x1021`, inicial `0xFFFF`, tag `6304`);
  - Máquina de estados válida: `draft → awaiting_bank_auth → authorized → completed` (ou `rejected` / `expired` / `canceled`);
  - Verificação de teto diário (`PAYMENT_DAILY_LIMIT_CENTS`, padrão R$ 5.000,00).
- **`server/src/payments/types.ts`**: interface `PaymentProvider`:
  - `MockPaymentProvider` (`PAYMENT_PROVIDER=mock`, padrão): gera URL de autorização local simulada, permite aprovar/recusar pela interface e cria transação conciliada no extrato local.
  - `PluggyPaymentProvider` (`PAYMENT_PROVIDER=pluggy`): adaptador REST para a Payment Initiation API da Pluggy (`POST /payments/requests`, `POST /payments/intents`, `GET /payments/intents/:id`), usando as credenciais do `.env`.

### 1.3. Controles obrigatórios de segurança
1. **Zero senha bancária**: toda autorização acontece no banco (ou no simulador explícito em `mock`).
2. **Confirmação em 2 etapas** na UI antes de iniciar autorização bancária.
3. **Idempotência obrigatória**: `idempotency_key` UUID v4 único no SQLite (`UNIQUE`) — cliques repetidos ou falhas de rede nunca duplicam uma intenção de pagamento.
4. **Teto diário local**: soma de pagamentos `awaiting_bank_auth` / `authorized` / `completed` do dia não pode ultrapassar `PAYMENT_DAILY_LIMIT_CENTS`.
5. **Trilha de auditoria imutável**: toda transição grava linha em `payment_events` com timestamp UTC, ator (`user | provider | system`) e detalhes.

---

## 2. Aplicativo Android Local

O frontend já é entregue como **PWA instalável** (`manifest.webmanifest`, `sw.js`, `viewport-fit=cover` e `safe-area-inset-*`) e conta com `capacitor.config.ts` e o bridge `web/src/native/android.ts` para empacotamento nativo.

### Os 3 modos de uso local no Android

| Modo | Como funciona | Dados | Quando usar |
|---|---|---|---|
| **1. PWA + PC na rede local (LAN / Tailscale)** | Servidor Node+SQLite roda no PC com `BIND_HOST=0.0.0.0` e `APP_ACCESS_TOKEN` obrigatório; celular abre pelo Chrome e instala na tela inicial após escanear o QR de pareamento. | Ficam no SQLite do PC (100% local). | Melhor opção imediata sem instalar SDK Android. |
| **2. Termux no próprio Android** | Node.js + SQLite rodam diretamente no celular (`127.0.0.1:5174`); PWA ou WebView aponta para o localhost do aparelho. | Ficam no próprio celular. | Independência total do PC, sem publicar nada na rede. |
| **3. APK nativo via Capacitor** | `npx cap add android && npm run build && npx cap sync android` empacota `dist/web` em WebView nativa Android. Aponta para o servidor LAN/Termux ou evolui para standalone. | PC/Termux hoje; SQLite nativo futuro. | Ícone nativo, compartilhamento Android (`Share`/Pix) e abertura externa do app do banco. |

### Segurança obrigatória no modo LAN (`BIND_HOST != 127.0.0.1`)
- O servidor **recusa iniciar** se `BIND_HOST` for diferente de `127.0.0.1` e `APP_ACCESS_TOKEN` tiver menos de 24 caracteres.
- Exceto `/api/health`, `/api/auth/status` e `/api/auth/pair`, todas as rotas `/api/*` exigem `Authorization: Bearer <token>` ou cookie `HttpOnly; SameSite=Lax` obtido via pareamento (`POST /api/auth/pair` com comparação em tempo constante `timingSafeEqual`).
- Na tela **Conexões e ajustes**, quando o modo LAN está ativo, o painel gera o QR Code de pareamento (`?pairToken=...`).

### Caminho futuro Standalone (100% dentro do APK)
Como `server/src/domain/` é **100% isomórfico** (zero imports `node:*`, SHA-1 puro em TypeScript), toda a contabilidade, categorização, cartões, TWR, sugestões e BR Code Pix já pode ser compilada diretamente dentro do WebView do Capacitor com `@capacitor-community/sqlite` sem reescrever nenhuma regra de negócio.
