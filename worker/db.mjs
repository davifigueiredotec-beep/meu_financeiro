import { neon, Pool } from '@neondatabase/serverless';

/** Converte "?" em $1, $2… (mantém o SQL legível). */
const toPg = (text) => { let i = 0; return text.replace(/\?/g, () => `$${++i}`); };
/** bigint (20) e numeric (1700) chegam como texto do Postgres: viram número. */
const NUM = new Set([20, 1700]);
function norm(res) {
  const cols = (res.fields || []).filter((f) => NUM.has(f.dataTypeID)).map((f) => f.name);
  if (cols.length) for (const r of res.rows) for (const c of cols) if (r[c] != null) r[c] = Number(r[c]);
  return res;
}

/** exec(text, params) -> { rows, rowCount, fields }. Dá a interface all/get/run/tx. */
export function wrapDb(exec, runTx) {
  const api = (x) => ({
    all: async (text, ...args) => (await x(toPg(text), args)).rows,
    get: async (text, ...args) => (await x(toPg(text), args)).rows[0],
    run: async (text, ...args) => { const r = await x(toPg(text), args); return { rowCount: r.rowCount, rows: r.rows }; },
  });
  return { ...api(exec), tx: (fn) => runTx((x) => fn(api(x))) };
}

/** Produção: Neon. Consultas simples via HTTP; transações via WebSocket (Pool). */
export function neonDb(url) {
  const sql = neon(url, { fullResults: true });
  const exec = async (text, params) => norm(await sql.query(text, params));
  const runTx = async (body) => {
    const pool = new Pool({ connectionString: url }), c = await pool.connect();
    try {
      await c.query('BEGIN');
      const out = await body(async (text, params) => norm(await c.query(text, params)));
      await c.query('COMMIT');
      return out;
    } catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; }
    finally { c.release(); await pool.end(); }
  };
  return wrapDb(exec, runTx);
}

/** Testes: qualquer Pool compatível com "pg". */
export function pgDb(pool) {
  const exec = async (text, params) => norm(await pool.query(text, params));
  const runTx = async (body) => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const out = await body(async (text, params) => norm(await c.query(text, params)));
      await c.query('COMMIT');
      return out;
    } catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; }
    finally { c.release(); }
  };
  return wrapDb(exec, runTx);
}

export const isUnique = (e) => e && (e.code === '23505' || /duplicate key|unique/i.test(String(e.message)));

/** Limite de tentativas guardado no banco (funciona entre instâncias do Worker). */
export async function allow(db, key, max, windowMs) {
  const now = Date.now(), reset = now + windowMs;
  const r = await db.get(
    `INSERT INTO rate_limits (key,n,reset_at) VALUES (?,1,?)
     ON CONFLICT (key) DO UPDATE SET n = CASE WHEN rate_limits.reset_at < ? THEN 1 ELSE rate_limits.n + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at < ? THEN ? ELSE rate_limits.reset_at END
     RETURNING n`, key, reset, now, now, reset);
  return r.n <= max;
}
