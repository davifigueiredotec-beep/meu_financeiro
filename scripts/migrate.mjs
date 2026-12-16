// Cria/atualiza as tabelas no Neon: DATABASE_URL="postgresql://..." npm run db:migrate
// (alternativa: colar db/schema.sql no "SQL Editor" do painel do Neon)
import { readFileSync } from 'node:fs';
import { Pool } from '@neondatabase/serverless';
const url = process.env.DATABASE_URL;
if (!url) { console.error('Defina DATABASE_URL (string de conexão do Neon).'); process.exit(1); }
const pool = new Pool({ connectionString: url });
try { await pool.query(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')); console.log('Tabelas criadas/atualizadas com sucesso.'); }
catch (e) { console.error('Falha na migração:', e.message); process.exitCode = 1; }
finally { await pool.end(); }
