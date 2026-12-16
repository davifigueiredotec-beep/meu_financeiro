# Meu Financeiro Web

Finanças pessoais: React + TypeScript (site) e API em **Cloudflare Worker** com banco **Neon (Postgres)**. Login por e-mail/senha ou Google, sessão de 60 dias renovada a cada uso.

## Rodar localmente
1. Node.js 22+ e `npm install`.
2. Copie `.dev.vars.example` para `.dev.vars` e preencha `DATABASE_URL` (Neon). Ideal: use uma *branch* de desenvolvimento do Neon, não a de produção.
3. Crie as tabelas: `DATABASE_URL="..." npm run db:migrate` (ou cole `db/schema.sql` no SQL Editor do Neon).
4. `npm run dev` abre http://localhost:5173.

## Publicar (GitHub + Cloudflare)
1. Suba o projeto ao GitHub (`.dev.vars` e `.env` já estão no `.gitignore`).
2. Cloudflare → **Workers & Pages → Create → Import a repository**. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
3. Em **Settings → Variables and Secrets**, crie como *Secret*: `DATABASE_URL` e `GOOGLE_CLIENT_ID` (opcionais: `NVIDIA_API_KEY`, `GROQ_API_KEY`, `GOOGLE_API_KEY`, `RESEND_API_KEY`, `MAIL_FROM`).
4. Rode `db:migrate` uma vez contra o Neon de produção.

## Login com Google
Google Cloud Console → APIs e serviços → Credenciais → **ID do cliente OAuth (Aplicativo da Web)**. Em *Origens JavaScript autorizadas* coloque `http://localhost:5173` e o domínio do Cloudflare (`https://meu-financeiro.<conta>.workers.dev`). Copie o Client ID para `GOOGLE_CLIENT_ID`.

## Recuperação de senha
Com `RESEND_API_KEY` o link é enviado por e-mail. Sem ele, não há envio (e `DEV_MAILBOX=true` só deve ser usado localmente: mostra o link na tela). Contas Google não dependem de senha.

## Testes
`TEST_DATABASE_URL="postgres://..." npm run test:server` (Postgres **descartável**: o teste apaga o schema) e `npm run test:web`.

## Estrutura
`worker/` API (index, db, security, metrics…) · `db/schema.sql` · `src/` site · `wrangler.jsonc` · `tests/`
