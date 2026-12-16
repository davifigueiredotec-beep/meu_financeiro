import pg from 'pg';
import { readFileSync } from 'node:fs';
import { pgDb } from '../worker/db.mjs';
import { createApp } from '../worker/index.mjs';

const DB_URL = process.env.TEST_DATABASE_URL;
let ready;
const init = () => ready ??= (async () => {
  if (!DB_URL) throw new Error('Defina TEST_DATABASE_URL (um Postgres descartável, NUNCA o banco de produção).');
  const p = new pg.Pool({ connectionString: DB_URL });
  await p.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await p.query(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await p.end();
})();

export async function startServer(env = {}, fetchImpl) {
  await init();
  const pool = new pg.Pool({ connectionString: DB_URL });
  const app = createApp({ db: pgDb(pool), env: { DEV_MAILBOX: 'true', REGISTER_LIMIT: '1000', ...env }, fetchImpl });
  const base = 'http://test.local';
  const request = (path, init) => app(new Request(base + path, init));
  function client() {
    let cookie = '';
    const call = async (method, path, body, headers = {}) => {
      const res = await request(path, { method, headers: { 'x-requested-with': 'fetch', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
      const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0].replace(/^sid=$/, '');
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
      return { status: res.status, data, headers: res.headers };
    };
    return { call, get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), put: (p, b) => call('PUT', p, b), del: (p, b) => call('DELETE', p, b ?? {}), get cookie() { return cookie; } };
  }
  return { request, client, close: () => pool.end() };
}
export const PW = 'Senha-Segura-123';
export async function signup(c, email = 'ana@exemplo.com', extra = {}) {
  const r = await c.post('/api/auth/register', { name: 'Ana', email, password: PW, ...extra });
  if (r.status !== 201) throw new Error('signup failed ' + JSON.stringify(r.data));
  return r;
}
