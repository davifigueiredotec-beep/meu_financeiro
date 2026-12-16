import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, signup, PW } from './helpers.mjs';
import { totp } from '../worker/security.mjs';

let s;
test.before(async () => { s = await startServer(); });
test.after(async () => { await s.close(); });

test('bloqueia requisições de escrita sem cabeçalho de proteção', async () => {
  const r = await s.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403);
});

test('cadastro valida campos com mensagens específicas', async () => {
  const c = s.client();
  const r = await c.post('/api/auth/register', { name: '', email: 'x', password: 'curta' });
  assert.equal(r.status, 400);
  assert.ok(r.data.error.fields.name && r.data.error.fields.email && r.data.error.fields.password);
});

test('cadastro, sessão por cookie httpOnly, logout e rota protegida', async () => {
  const c = s.client();
  const r = await signup(c, 'sessao@exemplo.com');
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.equal((await c.get('/api/auth/me')).data.user.email, 'sessao@exemplo.com');
  assert.equal((await s.client().post('/api/auth/register', { name: 'Ana', email: 'SESSAO@exemplo.com', password: PW })).status, 400);
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/auth/me')).status, 401);
});

test('login: senha errada, sucesso e limite de tentativas', async () => {
  const c = s.client(); await signup(c, 'login@exemplo.com');
  const bad = await s.client().post('/api/auth/login', { email: 'login@exemplo.com', password: 'errada-12345' });
  assert.equal(bad.status, 401);
  assert.equal((await s.client().post('/api/auth/login', { email: 'login@exemplo.com', password: PW })).status, 200);
  let last; for (let i = 0; i < 9; i++) last = await s.client().post('/api/auth/login', { email: 'nao@existe.com', password: 'x' });
  assert.equal(last.status, 429);
});

test('recuperação e redefinição de senha encerram todas as sessões', async () => {
  const c = s.client(); await signup(c, 'rec@exemplo.com');
  const f = await s.client().post('/api/auth/forgot', { email: 'rec@exemplo.com' });
  const tk = new URL(f.data.dev_link.replace('/#/', '/')).searchParams.get('token');
  const ghost = await s.client().post('/api/auth/forgot', { email: 'ninguem@exemplo.com' });
  assert.equal(ghost.data.message, f.data.message); assert.equal(ghost.data.dev_link, undefined);
  assert.equal((await s.client().post('/api/auth/reset', { token: 'falso', password: 'Nova-Senha-456' })).status, 400);
  assert.equal((await s.client().post('/api/auth/reset', { token: tk, password: 'Nova-Senha-456' })).status, 200);
  assert.equal((await s.client().post('/api/auth/reset', { token: tk, password: 'Outra-Senha-789' })).status, 400);
  assert.equal((await c.get('/api/auth/me')).status, 401);
  assert.equal((await s.client().post('/api/auth/login', { email: 'rec@exemplo.com', password: 'Nova-Senha-456' })).status, 200);
});

test('sessões: listar, encerrar outras e alterar senha', async () => {
  const a = s.client(); await signup(a, 'sess@exemplo.com');
  const b = s.client(); await b.post('/api/auth/login', { email: 'sess@exemplo.com', password: PW });
  const list = await a.get('/api/sessions'); assert.equal(list.data.items.length, 2);
  assert.equal(list.data.items.filter((x) => x.current).length, 1);
  assert.equal((await a.post('/api/sessions/revoke-others')).data.revoked, 1);
  assert.equal((await b.get('/api/auth/me')).status, 401);
  assert.equal((await a.post('/api/auth/password', { current: 'errada', next: 'Nova-Senha-456' })).status, 400);
  assert.equal((await a.post('/api/auth/password', { current: PW, next: 'Nova-Senha-456' })).status, 200);
});

test('2FA: ativar, exigir código no login, rejeitar errado e desativar', async () => {
  const a = s.client(); await signup(a, 'dois@exemplo.com');
  const { secret } = (await a.post('/api/auth/2fa/setup')).data;
  assert.equal((await a.post('/api/auth/2fa/enable', { code: '000000' })).status, 400);
  assert.equal((await a.post('/api/auth/2fa/enable', { code: (await totp(secret)) })).status, 200);
  const b = s.client();
  const l = await b.post('/api/auth/login', { email: 'dois@exemplo.com', password: PW });
  assert.equal(l.data.needs_2fa, true); assert.equal(b.cookie, '');
  assert.equal((await b.post('/api/auth/login/2fa', { challenge: l.data.challenge, code: '123456' })).status, 400);
  const ok = await b.post('/api/auth/login/2fa', { challenge: l.data.challenge, code: (await totp(secret)) });
  assert.equal(ok.status, 200); assert.equal((await b.get('/api/auth/me')).status, 200);
  assert.equal((await s.client().post('/api/auth/login/2fa', { challenge: l.data.challenge, code: (await totp(secret)) })).status, 401);
  assert.equal((await a.post('/api/auth/2fa/disable', { password: PW, code: (await totp(secret)) })).status, 200);
});

test('transações: validação, filtros, edição e exclusão', async () => {
  const c = s.client(); await signup(c, 'tx@exemplo.com');
  const cats = (await c.get('/api/categories')).data.items;
  const alim = cats.find((x) => x.name === 'Alimentação'), sal = cats.find((x) => x.name === 'Salário');
  assert.equal((await c.post('/api/transactions', { kind: 'expense', amount_cents: 12.5, date: '2025-01-10' })).status, 400);
  assert.equal((await c.post('/api/transactions', { kind: 'expense', amount_cents: 1000, date: '2025-02-31' })).status, 400);
  assert.equal((await c.post('/api/transactions', { kind: 'expense', amount_cents: 1000, date: '2025-01-10', category_id: sal.id })).status, 400);
  const t = (await c.post('/api/transactions', { kind: 'expense', amount_cents: 4590, category_id: alim.id, description: 'Mercado 100%', date: '2025-01-10' })).data;
  await c.post('/api/transactions', { kind: 'income', amount_cents: 500000, category_id: sal.id, date: '2025-01-05' });
  assert.equal((await c.get('/api/transactions?kind=expense')).data.total, 1);
  assert.equal((await c.get('/api/transactions?q=100%25')).data.total, 1);
  assert.equal((await c.get('/api/transactions?q=Alimenta')).data.total, 1);
  const up = await c.put(`/api/transactions/${t.id}`, { amount_cents: 5000 });
  assert.equal(up.data.amount_cents, 5000); assert.equal(up.data.description, 'Mercado 100%');
  assert.equal((await c.del(`/api/transactions/${t.id}`)).status, 200);
  assert.equal((await c.del(`/api/transactions/${t.id}`)).status, 404);
});

test('isolamento: um usuário nunca acessa dados de outro', async () => {
  const a = s.client(), b = s.client(); await signup(a, 'iso-a@exemplo.com'); await signup(b, 'iso-b@exemplo.com');
  const t = (await a.post('/api/transactions', { kind: 'income', amount_cents: 100, date: '2025-01-01' })).data;
  assert.equal((await b.put(`/api/transactions/${t.id}`, { amount_cents: 1 })).status, 404);
  assert.equal((await b.del(`/api/transactions/${t.id}`)).status, 404);
  assert.equal((await b.get('/api/transactions')).data.total, 0);
  const cat = (await a.get('/api/categories')).data.items[0];
  assert.equal((await b.post('/api/transactions', { kind: cat.kind, amount_cents: 100, date: '2025-01-01', category_id: cat.id })).status, 400);
});

test('orçamentos, metas, investimentos e caixinhas: CRUD e resultado', async () => {
  const c = s.client(); await signup(c, 'crud@exemplo.com');
  const lazer = (await c.get('/api/categories')).data.items.find((x) => x.name === 'Lazer');
  const b = await c.post('/api/budgets', { category_id: lazer.id, month: '2025-03', limit_cents: 40000 });
  assert.equal(b.status, 201);
  assert.equal((await c.post('/api/budgets', { category_id: lazer.id, month: '2025-03', limit_cents: 1000 })).status, 409);
  assert.equal((await c.get('/api/budgets')).data.items[0].category, 'Lazer');
  assert.equal((await c.post('/api/goals', { name: 'Viagem', target_cents: 100000 })).data.current_cents, 0);
  const inv = (await c.post('/api/investments', { name: 'CDB', type: 'Renda fixa', invested_cents: 100000, current_cents: 90000 })).data;
  assert.equal(inv.result_cents, -10000);
  const pg = (await c.post('/api/piggybanks', { name: 'Reserva', balance_cents: 5000 })).data;
  assert.equal(pg.cdi_percent, 100);
  assert.equal((await c.post('/api/piggybanks', { name: 'x', cdi_percent: 999 })).status, 400);
});

test('dashboard, dados de demonstração e remoção', async () => {
  const c = s.client(); await signup(c, 'demo@exemplo.com');
  let d = (await c.get('/api/dashboard')).data; assert.equal(d.has_data, false);
  assert.equal((await c.post('/api/demo')).status, 200); assert.equal((await c.post('/api/demo')).status, 409);
  d = (await c.get('/api/dashboard')).data;
  assert.ok(d.has_data && d.has_demo && d.series.length === 6 && d.income_cents > 0 && d.budgets.length === 3);
  assert.equal(d.net_worth_cents, d.balance_cents + d.investments.current_cents);
  await c.post('/api/transactions', { kind: 'income', amount_cents: 100, date: '2025-01-01' });
  assert.ok((await c.del('/api/demo')).data.removed > 0);
  d = (await c.get('/api/dashboard')).data; assert.equal(d.has_demo, false); assert.equal((await c.get('/api/transactions')).data.total, 1);
  assert.equal((await c.get('/api/categories')).data.items.length, 12);
});

test('relatórios por período', async () => {
  const c = s.client(); await signup(c, 'rel@exemplo.com');
  await c.post('/api/transactions', { kind: 'income', amount_cents: 100000, date: '2025-01-05' });
  await c.post('/api/transactions', { kind: 'expense', amount_cents: 25000, date: '2025-01-09' });
  const r = (await c.get('/api/reports?from=2025-01-01&to=2025-01-31')).data;
  assert.equal(r.net_cents, 75000); assert.equal(r.savings_rate, 75); assert.equal(r.series.length, 1);
});

test('exportação CSV, Excel e backup; restauração fiel e atômica', async () => {
  const c = s.client(); await signup(c, 'exp@exemplo.com'); await c.post('/api/demo');
  const csv = await c.get('/api/export/csv'); assert.match(csv.headers.get('content-disposition'), /transacoes\.csv/);
  assert.ok(csv.data.toString().includes('receita'));
  const x = await c.get('/api/export/xlsx'); assert.equal(x.data.readUInt32LE(0), 0x04034b50);
  const bk = (await c.get('/api/export/backup')).data;
  const before = (await c.get('/api/dashboard')).data;
  await c.del('/api/demo'); assert.equal((await c.get('/api/transactions')).data.total, 0);
  const rs = await c.post('/api/restore', { backup: bk }); assert.equal(rs.status, 200);
  const after = (await c.get('/api/dashboard')).data;
  assert.equal(after.balance_cents, before.balance_cents); assert.equal(after.budgets.length, before.budgets.length);
  const bad = structuredClone(bk); bad.data.transactions[0].amount_cents = -5;
  assert.equal((await c.post('/api/restore', { backup: bad })).status, 400);
  assert.equal((await c.get('/api/dashboard')).data.balance_cents, before.balance_cents);
  assert.equal((await c.post('/api/restore', { backup: { version: 9 } })).status, 400);
});

test('importação de CSV: prévia, erros por linha e gravação', async () => {
  const c = s.client(); await signup(c, 'imp@exemplo.com');
  const csv = 'Data;Tipo;Valor;Categoria;Descrição\n05/01/2025;receita;"3.500,00";Salário;Mês\n2025-01-07;despesa;89,90;Mercado novo;Compras\n99/99/2025;despesa;10;;ruim\n2025-01-08;;-20,00;;sem tipo\n2025-01-09;despesa;abc;;ruim';
  const p = await c.post('/api/import/csv', { csv });
  assert.equal(p.data.valid, 3); assert.equal(p.data.errors.length, 2); assert.equal(p.data.errors[0].line, 4);
  assert.equal((await c.get('/api/transactions')).data.total, 0);
  const done = await c.post('/api/import/csv', { csv, commit: true }); assert.equal(done.data.imported, 3);
  const list = (await c.get('/api/transactions')).data; assert.equal(list.sums.income_cents, 350000); assert.equal(list.sums.expense_cents, 8990 + 2000);
  assert.ok((await c.get('/api/categories')).data.items.some((x) => x.name === 'Mercado novo'));
  assert.equal((await c.post('/api/import/csv', { csv: 'foo,bar\n1,2' })).status, 400);
});

test('assistente: modo básico sem chaves e dados só do próprio usuário', async () => {
  const c = s.client(); await signup(c, 'ia@exemplo.com', { demo: true });
  const r = (await c.post('/api/assistant', { message: 'Qual é o meu saldo?' })).data;
  assert.equal(r.mode, 'basic'); assert.match(r.answer, /saldo/i); assert.match(r.notice, /nenhuma chave/i);
  assert.equal((await c.post('/api/assistant', { message: '' })).status, 400);
  const empty = s.client(); await signup(empty, 'ia2@exemplo.com');
  assert.match((await empty.post('/api/assistant', { message: 'saldo' })).data.answer, /Ainda não há/);
});

test('assistente: usa provedores na ordem e cai para o próximo em caso de falha', async () => {
  const calls = [];
  const fake = async (url, init) => {
    calls.push(url);
    if (url.includes('nvidia')) return { ok: false, status: 429 };
    if (url.includes('groq')) return { ok: true, json: async () => ({ choices: [{ message: { content: 'Resposta do Groq' } }] }) };
    return { ok: true, json: async () => ({}) };
  };
  const s2 = await startServer({ NVIDIA_API_KEY: 'k1', GROQ_API_KEY: 'k2', GOOGLE_API_KEY: 'k3' }, fake);
  try {
    const c = s2.client(); await signup(c, 'ia3@exemplo.com', { demo: true });
    const r = (await c.post('/api/assistant', { message: 'Onde posso economizar?' })).data;
    assert.equal(r.mode, 'ai'); assert.equal(r.provider, 'groq'); assert.equal(r.answer, 'Resposta do Groq');
    assert.ok(calls[0].includes('nvidia') && calls[1].includes('groq') && calls.length === 2);
  } finally { await s2.close(); }
  const s3 = await startServer({ GROQ_API_KEY: 'k' }, async () => { throw new Error('rede'); });
  try {
    const c = s3.client(); await signup(c, 'ia4@exemplo.com', { demo: true });
    const r = (await c.post('/api/assistant', { message: 'gastos' })).data;
    assert.equal(r.mode, 'basic'); assert.match(r.notice, /não responderam/);
  } finally { await s3.close(); }
});

test('preferências e exclusão de conta', async () => {
  const c = s.client(); await signup(c, 'pref@exemplo.com');
  assert.equal((await c.put('/api/preferences', { cdi_annual: 99 })).status, 400);
  assert.equal((await c.put('/api/preferences', { cdi_annual: 11.25, hide_values: true, motion: 'reduce' })).data.prefs.cdi_annual, 11.25);
  assert.equal((await c.get('/api/auth/me')).data.user.prefs.motion, 'reduce');
  assert.equal((await c.del('/api/account', { password: 'errada' })).status, 400);
  assert.equal((await c.del('/api/account', { password: PW })).status, 200);
  assert.equal((await c.get('/api/auth/me')).status, 401);
});

test('perfil: nome livre, e-mail exige senha e não duplica', async () => {
  const c = s.client(); await signup(c, 'perfil@exemplo.com'); await signup(s.client(), 'outro-perfil@exemplo.com');
  assert.equal((await c.put('/api/profile', { name: 'Ana Maria' })).data.user.name, 'Ana Maria');
  assert.equal((await c.put('/api/profile', { email: 'novo@exemplo.com' })).status, 400);
  assert.equal((await c.put('/api/profile', { email: 'outro-perfil@exemplo.com', password: PW })).status, 400);
  assert.equal((await c.put('/api/profile', { email: 'novo@exemplo.com', password: PW })).data.user.email, 'novo@exemplo.com');
});

test('orçamentos: copiar do mês anterior e série de saldo no painel', async () => {
  const c = s.client(); await signup(c, 'copia@exemplo.com');
  const cat = (await c.get('/api/categories')).data.items.find((x) => x.name === 'Lazer');
  await c.post('/api/budgets', { category_id: cat.id, month: '2025-01', limit_cents: 5000 });
  assert.equal((await c.post('/api/budgets/copy', { from: '2025-01', to: '2025-02' })).data.copied, 1);
  assert.equal((await c.post('/api/budgets/copy', { from: '2025-01', to: '2025-02' })).data.copied, 0);
  assert.equal((await c.post('/api/budgets/copy', { from: 'x', to: '2025-02' })).status, 400);
  await c.post('/api/transactions', { kind: 'income', amount_cents: 10000, date: '2025-01-10' });
  const d = (await c.get('/api/dashboard?month=2025-02')).data;
  assert.equal(d.balance_series.length, 6); assert.equal(d.balance_series.at(-1).balance_cents, 10000);
});

test('login com Google: cria conta, entra de novo, valida audiência e mantém a sessão', async () => {
  const good = { aud: 'cid.apps.googleusercontent.com', iss: 'https://accounts.google.com', email_verified: 'true', email: 'Goo@Exemplo.com', name: 'Gabi', sub: 'sub-123', exp: String(Math.floor(Date.now() / 1000) + 600) };
  let payload = good;
  const fake = async () => ({ ok: true, json: async () => payload });
  const g = await startServer({ GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com' }, fake);
  try {
    assert.equal((await g.client().get('/api/config')).data.google_client_id, 'cid.apps.googleusercontent.com');
    const c = g.client();
    const r = await c.post('/api/auth/google', { credential: 'tok' });
    assert.equal(r.status, 200); assert.equal(r.data.user.email, 'goo@exemplo.com'); assert.equal(r.data.user.has_password, false);
    assert.match(r.headers.get('set-cookie'), /Max-Age=5184000/);
    assert.equal((await c.get('/api/categories')).data.items.length, 12);
    assert.equal((await g.client().post('/api/auth/google', { credential: 'tok' })).data.user.id, r.data.user.id);
    assert.equal((await g.client().post('/api/auth/login', { email: 'goo@exemplo.com', password: PW })).status, 401);
    payload = { ...good, aud: 'outro-cliente' };
    assert.equal((await g.client().post('/api/auth/google', { credential: 'tok' })).status, 401);
    payload = { ...good, email_verified: 'false' };
    assert.equal((await g.client().post('/api/auth/google', { credential: 'tok' })).status, 401);
    assert.equal((await c.post('/api/auth/password', { next: 'Minha-Senha-456' })).status, 200);
    assert.equal((await g.client().post('/api/auth/login', { email: 'goo@exemplo.com', password: 'Minha-Senha-456' })).status, 200);
  } finally { await g.close(); }
});

test('"manter conectado": sessão longa por padrão e só de sessão quando desmarcado', async () => {
  await signup(s.client(), 'lembrar@exemplo.com');
  const a = await s.client().post('/api/auth/login', { email: 'lembrar@exemplo.com', password: PW });
  assert.match(a.headers.get('set-cookie'), /Max-Age=5184000/);
  const b = await s.client().post('/api/auth/login', { email: 'lembrar@exemplo.com', password: PW, remember: false });
  assert.doesNotMatch(b.headers.get('set-cookie'), /Max-Age/);
});
