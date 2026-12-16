import { neonDb, isUnique, allow } from './db.mjs';
import { HttpError, RESOURCES, validate } from './resources.mjs';
import { hashPassword, verifyPassword, dummyHash, passwordProblem, token, sha256, newTotpSecret, verifyTotp, verifyJwtRS256 } from './security.mjs';
import { dashboard, report, currentMonth } from './metrics.mjs';
import { seedCategories, loadDemo, removeDemo } from './demo.mjs';
import { toCsv, parseCsv, parseMoneyToCents, parseDateFlexible } from './csv.mjs';
import { buildXlsx } from './xlsx.mjs';
import { askAssistant } from './ai.mjs';

const DAY_MS = 24 * 3600e3;
const SESSION_MS = 60 * DAY_MS; // "Manter conectado": 60 dias, renovados a cada uso
const DEFAULT_PREFS = { cdi_annual: 14.5, motion: 'system', hide_values: false };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const cents2 = (c) => Math.round(c) / 100;
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export function createApp({ db, env = {}, fetchImpl = globalThis.fetch }) {
  const routes = [];
  const route = (method, path, handler, opts = {}) => routes.push({ method, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, auth: opts.auth !== false });

  const event = (userId, kind, ip) => db.run(`INSERT INTO events (user_id,kind,ip) VALUES (?,?,?)`, userId, kind, ip);
  const prefsOf = (u) => ({ ...DEFAULT_PREFS, ...JSON.parse(u.prefs || '{}') });
  const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, totp_enabled: !!u.totp_enabled, has_password: !!u.pass_hash, prefs: prefsOf(u), created_at: u.created_at });
  const fieldError = (field, msg) => new HttpError(400, msg, { [field]: msg });
  const getUser = (id) => db.get(`SELECT * FROM users WHERE id=?`, id);
  const cookie = (ctx, value, maxAge) => `sid=${value}; HttpOnly; SameSite=Lax; Path=/${maxAge != null ? `; Max-Age=${maxAge}` : ''}${ctx.url.protocol === 'https:' ? '; Secure' : ''}`;
  /** Contas criadas só com Google não têm senha: a confirmação é digitar o próprio e-mail. */
  const confirmIdentity = async (u, value) => u.pass_hash ? verifyPassword(String(value ?? ''), u.pass_hash) : String(value ?? '').trim().toLowerCase() === u.email;

  async function startSession(ctx, userId, remember = true) {
    const t = token(), id = await sha256(t), ttl = remember ? SESSION_MS : DAY_MS;
    await Promise.all([
      db.run(`INSERT INTO sessions (id,user_id,expires_at,remember,ip,ua) VALUES (?,?,?,?,?,?)`, id, userId, Date.now() + ttl, remember ? 1 : 0, ctx.ip, (ctx.req.headers.get('user-agent') || '').slice(0, 200)),
      event(userId, 'login', ctx.ip),
    ]);
    ctx.cookie = cookie(ctx, t, remember ? ttl / 1000 : null);
  }
  /** Conclui o login (com 2FA, se ativo). */
  async function finishLogin(ctx, u, remember) {
    if (u.totp_enabled) {
      const t = token();
      await db.run(`INSERT INTO tokens (user_id,kind,hash,expires_at) VALUES (?,?,?,?)`, u.id, `challenge:${remember ? 1 : 0}`, await sha256(t), Date.now() + 5 * 60e3);
      return { needs_2fa: true, challenge: t };
    }
    await startSession(ctx, u.id, remember);
    return { user: publicUser(u) };
  }

  route('GET', '/api/config', () => ({ google_client_id: env.GOOGLE_CLIENT_ID || null, apple: !!env.APPLE_CLIENT_ID }), { auth: false });

  /* ---------- autenticação ---------- */
  route('POST', '/api/auth/register', async (ctx) => {
    if (!(await allow(db, `reg:${ctx.ip}`, Number(env.REGISTER_LIMIT) || 20, 3600e3))) throw new HttpError(429, 'Muitas tentativas. Aguarde um pouco.');
    const { name, email, password } = ctx.body, errors = {};
    const n = String(name ?? '').trim(), e = String(email ?? '').trim().toLowerCase();
    if (!n) errors.name = 'Informe seu nome.'; else if (n.length > 80) errors.name = 'Use no máximo 80 caracteres.';
    if (!EMAIL_RE.test(e)) errors.email = 'Informe um e-mail válido.';
    const pp = passwordProblem(password); if (pp) errors.password = pp;
    if (Object.keys(errors).length) throw new HttpError(400, 'Revise os campos destacados.', errors);
    if (await db.get(`SELECT 1 x FROM users WHERE email=?`, e)) throw fieldError('email', 'Este e-mail já está cadastrado.');
    const { id } = await db.get(`INSERT INTO users (email,name,pass_hash) VALUES (?,?,?) RETURNING id`, e, n, await hashPassword(password));
    await seedCategories(db, id);
    if (ctx.body.demo === true) await loadDemo(db, id);
    await startSession(ctx, id, ctx.body.remember !== false);
    ctx.status = 201;
    return { user: publicUser(await getUser(id)) };
  }, { auth: false });

  route('POST', '/api/auth/login', async (ctx) => {
    const e = String(ctx.body.email ?? '').trim().toLowerCase(), pw = String(ctx.body.password ?? '');
    if (!(await allow(db, `login:${ctx.ip}:${e}`, 8, 15 * 60e3))) throw new HttpError(429, 'Muitas tentativas de login. Tente novamente em alguns minutos.');
    const u = await db.get(`SELECT * FROM users WHERE email=?`, e);
    const ok = (await verifyPassword(pw, u?.pass_hash || await dummyHash())) && u && u.pass_hash;
    if (!ok) {
      if (u) await event(u.id, 'login_failed', ctx.ip);
      if (u && !u.pass_hash) throw new HttpError(401, 'Esta conta entra com o Google. Use o botão "Continuar com Google".');
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    }
    return finishLogin(ctx, u, ctx.body.remember !== false);
  }, { auth: false });

  route('POST', '/api/auth/google', async (ctx) => {
    if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'Login com Google ainda não está configurado.');
    if (!(await allow(db, `google:${ctx.ip}`, 30, 15 * 60e3))) throw new HttpError(429, 'Muitas tentativas. Tente novamente em alguns minutos.');
    const cred = String(ctx.body.credential ?? '');
    if (!cred) throw new HttpError(400, 'Credencial do Google ausente.');
    const r = await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(cred)}`);
    const g = r.ok ? await r.json() : null;
    const verified = g && (g.email_verified === true || g.email_verified === 'true');
    if (!g || g.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(g.iss) || !verified || !g.email || Number(g.exp) * 1000 < Date.now())
      throw new HttpError(401, 'Não foi possível validar sua conta Google. Tente novamente.');
    const email = String(g.email).toLowerCase();
    let u = await db.get(`SELECT * FROM users WHERE google_sub=?`, g.sub) ?? await db.get(`SELECT * FROM users WHERE email=?`, email);
    if (!u) {
      u = await db.get(`INSERT INTO users (email,name,google_sub) VALUES (?,?,?) RETURNING *`, email, String(g.name || email.split('@')[0]).slice(0, 80), g.sub);
      await seedCategories(db, u.id);
    } else if (!u.google_sub) {
      await db.run(`UPDATE users SET google_sub=? WHERE id=?`, g.sub, u.id);
      u.google_sub = g.sub;
    }
    return finishLogin(ctx, u, true);
  }, { auth: false });


  /* ---------- Entrar com a Apple (fluxo por redirecionamento) ---------- */
  const appBase = (ctx) => env.APP_URL || ctx.url.origin;
  route('GET', '/api/auth/apple/start', (ctx) => {
    if (!env.APPLE_CLIENT_ID) throw new HttpError(503, 'Login com a Apple ainda não está configurado.');
    const nonce = token(16);
    const q = new URLSearchParams({ client_id: env.APPLE_CLIENT_ID, redirect_uri: `${appBase(ctx)}/api/auth/apple/callback`, response_type: 'code id_token', response_mode: 'form_post', scope: 'name email', state: nonce, nonce });
    ctx.cookie = `apple_n=${nonce}; HttpOnly; Secure; SameSite=None; Path=/api/auth/apple; Max-Age=600`;
    return { __redirect: `https://appleid.apple.com/auth/authorize?${q}` };
  }, { auth: false });

  route('POST', '/api/auth/apple/callback', async (ctx) => {
    const b = ctx.body, home = appBase(ctx), fail = (c = 'apple') => ({ __redirect: `${home}/#/entrar?erro=${c}` });
    const n = /(?:^|;\s*)apple_n=([^;]+)/.exec(ctx.req.headers.get('cookie') || '')?.[1];
    ctx.cookie2 = 'apple_n=; HttpOnly; Secure; SameSite=None; Path=/api/auth/apple; Max-Age=0';
    if (!env.APPLE_CLIENT_ID || b.error || !n || b.state !== n || !b.id_token) return fail();
    if (!(await allow(db, `apple:${ctx.ip}`, 30, 15 * 60e3))) return fail();
    let p; try { p = await verifyJwtRS256(String(b.id_token), 'https://appleid.apple.com/auth/keys', fetchImpl); } catch { return fail(); }
    if (p.iss !== 'https://appleid.apple.com' || p.aud !== env.APPLE_CLIENT_ID || p.nonce !== n || Number(p.exp) * 1000 < Date.now() || !p.sub) return fail();
    const verified = p.email_verified === true || p.email_verified === 'true', email = p.email ? String(p.email).toLowerCase() : '';
    let u = await db.get(`SELECT * FROM users WHERE apple_sub=?`, p.sub);
    if (!u && email && verified) u = await db.get(`SELECT * FROM users WHERE email=?`, email);
    if (!u) {
      if (!email) return fail('apple_email');
      let name = email.split('@')[0];
      try { const w = JSON.parse(b.user || '{}').name; if (w) name = [w.firstName, w.lastName].filter(Boolean).join(' ') || name; } catch { /* nome só vem no 1º acesso */ }
      u = await db.get(`INSERT INTO users (email,name,apple_sub) VALUES (?,?,?) RETURNING *`, email, name.slice(0, 80), p.sub);
      await seedCategories(db, u.id);
    } else if (!u.apple_sub) { await db.run(`UPDATE users SET apple_sub=? WHERE id=?`, p.sub, u.id); }
    const r = await finishLogin(ctx, u, true);
    return { __redirect: r.needs_2fa ? `${home}/#/entrar?challenge=${r.challenge}` : `${home}/` };
  }, { auth: false });

  route('POST', '/api/auth/login/2fa', async (ctx) => {
    const h = await sha256(String(ctx.body.challenge ?? ''));
    if (!(await allow(db, `2fa:${h}`, 5, 5 * 60e3))) throw new HttpError(429, 'Muitas tentativas. Volte ao login e tente de novo.');
    const row = await db.get(`SELECT * FROM tokens WHERE hash=? AND kind LIKE 'challenge:%' AND used=0 AND expires_at>?`, h, Date.now());
    if (!row) throw new HttpError(401, 'A verificação expirou. Entre novamente.');
    const u = await getUser(row.user_id);
    if (!(await verifyTotp(u.totp_secret, String(ctx.body.code ?? '')))) { await event(u.id, '2fa_failed', ctx.ip); throw fieldError('code', 'Código incorreto ou expirado.'); }
    await db.run(`UPDATE tokens SET used=1 WHERE id=?`, row.id);
    await startSession(ctx, u.id, row.kind.endsWith(':1'));
    return { user: publicUser(u) };
  }, { auth: false });

  route('POST', '/api/auth/logout', async (ctx) => {
    await db.run(`DELETE FROM sessions WHERE id=?`, ctx.session.id);
    await event(ctx.user.id, 'logout', ctx.ip);
    ctx.cookie = cookie(ctx, '', 0);
    return { ok: true };
  });

  route('POST', '/api/auth/forgot', async (ctx) => {
    const e = String(ctx.body.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(e)) throw fieldError('email', 'Informe um e-mail válido.');
    if (!(await allow(db, `forgot:${ctx.ip}`, 10, 3600e3))) throw new HttpError(429, 'Muitas solicitações. Tente mais tarde.');
    const u = await db.get(`SELECT * FROM users WHERE email=?`, e);
    const out = { ok: true, message: 'Se o e-mail estiver cadastrado, enviamos as instruções de redefinição.' };
    if (u) {
      const t = token();
      await db.run(`INSERT INTO tokens (user_id,kind,hash,expires_at) VALUES (?,?,?,?)`, u.id, 'reset', await sha256(t), Date.now() + 3600e3);
      const link = `${env.APP_URL || ctx.url.origin}/#/redefinir?token=${t}`;
      if (env.RESEND_API_KEY) {
        await fetchImpl('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
          body: JSON.stringify({ from: env.MAIL_FROM || 'Meu Financeiro <onboarding@resend.dev>', to: [u.email], subject: 'Redefinição de senha', text: `Use este link em até 1 hora para criar uma nova senha:\n${link}\n\nSe não foi você, ignore este e-mail.` }) }).catch(() => {});
      }
      await event(u.id, 'reset_requested', ctx.ip);
      if (env.DEV_MAILBOX === 'true') out.dev_link = link;
    }
    return out;
  }, { auth: false });

  route('POST', '/api/auth/reset', async (ctx) => {
    const pp = passwordProblem(ctx.body.password); if (pp) throw fieldError('password', pp);
    const row = await db.get(`SELECT * FROM tokens WHERE hash=? AND kind='reset' AND used=0 AND expires_at>?`, await sha256(String(ctx.body.token ?? '')), Date.now());
    if (!row) throw new HttpError(400, 'O link de redefinição é inválido ou expirou. Solicite um novo.');
    const hash = await hashPassword(ctx.body.password);
    await db.tx(async (t) => {
      await t.run(`UPDATE users SET pass_hash=? WHERE id=?`, hash, row.user_id);
      await t.run(`UPDATE tokens SET used=1 WHERE user_id=? AND kind='reset'`, row.user_id);
      await t.run(`DELETE FROM sessions WHERE user_id=?`, row.user_id);
    });
    await event(row.user_id, 'password_reset', ctx.ip);
    return { ok: true };
  }, { auth: false });

  route('GET', '/api/auth/me', (ctx) => ({ user: publicUser(ctx.user) }));

  route('POST', '/api/auth/password', async (ctx) => {
    if (ctx.user.pass_hash && !(await verifyPassword(String(ctx.body.current ?? ''), ctx.user.pass_hash))) throw fieldError('current', 'Senha atual incorreta.');
    const pp = passwordProblem(ctx.body.next); if (pp) throw fieldError('next', pp);
    await db.run(`UPDATE users SET pass_hash=? WHERE id=?`, await hashPassword(ctx.body.next), ctx.user.id);
    await db.run(`DELETE FROM sessions WHERE user_id=? AND id<>?`, ctx.user.id, ctx.session.id);
    await event(ctx.user.id, 'password_changed', ctx.ip);
    return { ok: true };
  });

  route('POST', '/api/auth/2fa/setup', async (ctx) => {
    if (ctx.user.totp_enabled) throw new HttpError(409, 'A verificação em duas etapas já está ativa.');
    const secret = newTotpSecret();
    await db.run(`UPDATE users SET totp_secret=? WHERE id=?`, secret, ctx.user.id);
    return { secret, uri: `otpauth://totp/Meu%20Financeiro:${encodeURIComponent(ctx.user.email)}?secret=${secret}&issuer=Meu%20Financeiro&digits=6&period=30` };
  });
  route('POST', '/api/auth/2fa/enable', async (ctx) => {
    if (!ctx.user.totp_secret || !(await verifyTotp(ctx.user.totp_secret, String(ctx.body.code ?? '')))) throw fieldError('code', 'Código incorreto. Confira o app autenticador e tente de novo.');
    await db.run(`UPDATE users SET totp_enabled=1 WHERE id=?`, ctx.user.id);
    await event(ctx.user.id, '2fa_enabled', ctx.ip);
    return { ok: true };
  });
  route('POST', '/api/auth/2fa/disable', async (ctx) => {
    if (!(await confirmIdentity(ctx.user, ctx.body.password))) throw fieldError('password', ctx.user.pass_hash ? 'Senha incorreta.' : 'Digite seu e-mail para confirmar.');
    if (!(await verifyTotp(ctx.user.totp_secret, String(ctx.body.code ?? '')))) throw fieldError('code', 'Código incorreto ou expirado.');
    await db.run(`UPDATE users SET totp_enabled=0, totp_secret=NULL WHERE id=?`, ctx.user.id);
    await event(ctx.user.id, '2fa_disabled', ctx.ip);
    return { ok: true };
  });

  route('GET', '/api/sessions', async (ctx) => ({ items: (await db.all(`SELECT id,created_at,last_seen,ip,ua FROM sessions WHERE user_id=? ORDER BY last_seen DESC`, ctx.user.id)).map((s) => ({ ...s, current: s.id === ctx.session.id })) }));
  route('POST', '/api/sessions/revoke-others', async (ctx) => {
    const n = (await db.run(`DELETE FROM sessions WHERE user_id=? AND id<>?`, ctx.user.id, ctx.session.id)).rowCount;
    await event(ctx.user.id, 'sessions_revoked', ctx.ip);
    return { revoked: n };
  });
  route('DELETE', '/api/sessions/:id', async (ctx) => {
    if (ctx.params.id === ctx.session.id) throw new HttpError(400, 'Para encerrar esta sessão, use "Sair".');
    if (!(await db.run(`DELETE FROM sessions WHERE id=? AND user_id=?`, ctx.params.id, ctx.user.id)).rowCount) throw new HttpError(404, 'Sessão não encontrada.');
    return { ok: true };
  });
  route('GET', '/api/security/events', async (ctx) => ({ items: await db.all(`SELECT kind,ip,created_at FROM events WHERE user_id=? ORDER BY id DESC LIMIT 25`, ctx.user.id) }));
  route('DELETE', '/api/account', async (ctx) => {
    if (!(await confirmIdentity(ctx.user, ctx.body.password))) throw fieldError('password', ctx.user.pass_hash ? 'Senha incorreta.' : 'Digite seu e-mail para confirmar.');
    await db.run(`DELETE FROM users WHERE id=?`, ctx.user.id);
    ctx.cookie = cookie(ctx, '', 0);
    return { ok: true };
  });

  route('PUT', '/api/preferences', async (ctx) => {
    const b = ctx.body, p = prefsOf(ctx.user);
    if (b.cdi_annual !== undefined) { if (typeof b.cdi_annual !== 'number' || b.cdi_annual < 0 || b.cdi_annual > 50) throw fieldError('cdi_annual', 'Use um CDI anual entre 0 e 50%.'); p.cdi_annual = b.cdi_annual; }
    if (b.motion !== undefined) { if (!['system', 'reduce'].includes(b.motion)) throw fieldError('motion', 'Valor inválido.'); p.motion = b.motion; }
    if (b.hide_values !== undefined) p.hide_values = !!b.hide_values;
    await db.run(`UPDATE users SET prefs=? WHERE id=?`, JSON.stringify(p), ctx.user.id);
    return { prefs: p };
  });

  route('PUT', '/api/profile', async (ctx) => {
    const n = String(ctx.body.name ?? ctx.user.name).trim(), e = String(ctx.body.email ?? ctx.user.email).trim().toLowerCase();
    if (!n || n.length > 80) throw fieldError('name', 'Informe um nome de até 80 caracteres.');
    if (!EMAIL_RE.test(e)) throw fieldError('email', 'Informe um e-mail válido.');
    if (e !== ctx.user.email) {
      if (!(await confirmIdentity(ctx.user, ctx.body.password))) throw fieldError('password', ctx.user.pass_hash ? 'Para trocar o e-mail, informe sua senha atual.' : 'Para trocar o e-mail, digite o e-mail atual.');
      if (await db.get(`SELECT 1 x FROM users WHERE email=? AND id<>?`, e, ctx.user.id)) throw fieldError('email', 'Este e-mail já está em uso.');
    }
    await db.run(`UPDATE users SET name=?, email=? WHERE id=?`, n, e, ctx.user.id);
    await event(ctx.user.id, 'profile_updated', ctx.ip);
    return { user: publicUser(await getUser(ctx.user.id)) };
  });

  route('POST', '/api/budgets/copy', async (ctx) => {
    const { from, to } = ctx.body;
    if (!MONTH_RE.test(from) || !MONTH_RE.test(to) || from === to) throw new HttpError(400, 'Meses inválidos.');
    const r = await db.run(`INSERT INTO budgets (user_id,category_id,month,limit_cents) SELECT user_id,category_id,?::text,limit_cents FROM budgets WHERE user_id=? AND month=? ON CONFLICT DO NOTHING`, to, ctx.user.id, from);
    return { copied: r.rowCount };
  });

  /* ---------- dados ---------- */
  route('GET', '/api/dashboard', (ctx) => {
    const m = ctx.query.get('month') || currentMonth();
    if (!MONTH_RE.test(m)) throw fieldError('month', 'Mês inválido.');
    return dashboard(db, ctx.user.id, m);
  });
  route('GET', '/api/reports', (ctx) => {
    const to = ctx.query.get('to') || new Date().toISOString().slice(0, 10);
    const d = new Date(to + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 11, 1);
    const from = ctx.query.get('from') || d.toISOString().slice(0, 10);
    if (!parseDateFlexible(from) || !parseDateFlexible(to)) throw new HttpError(400, 'Período inválido.');
    return report(db, ctx.user.id, from, to);
  });

  const checkTxCategory = async (row) => {
    if (row.category_id) {
      const c = await db.get(`SELECT kind FROM categories WHERE id=?`, row.category_id);
      if (c && c.kind !== row.kind) throw fieldError('category_id', 'A categoria não corresponde ao tipo (receita/despesa).');
    }
  };

  route('GET', '/api/transactions', async (ctx) => {
    const q = ctx.query, where = ['t.user_id=?'], args = [ctx.user.id];
    if (q.get('q')) { where.push(`(t.description ILIKE ? ESCAPE '\\' OR c.name ILIKE ? ESCAPE '\\')`); const l = `%${q.get('q').replace(/[%_\\]/g, '\\$&')}%`; args.push(l, l); }
    if (['income', 'expense'].includes(q.get('kind'))) { where.push('t.kind=?'); args.push(q.get('kind')); }
    if (q.get('category_id')) { where.push('t.category_id=?'); args.push(Number(q.get('category_id'))); }
    if (q.get('from')) { where.push('t.date>=?'); args.push(q.get('from')); }
    if (q.get('to')) { where.push('t.date<=?'); args.push(q.get('to')); }
    const limit = Math.min(Number(q.get('limit')) || 100, 500), offset = Math.max(Number(q.get('offset')) || 0, 0);
    const base = `FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE ${where.join(' AND ')}`;
    const [tot, items, sums] = await Promise.all([
      db.get(`SELECT COUNT(*) n ${base}`, ...args),
      db.all(`SELECT t.*, c.name category ${base} ORDER BY t.date DESC, t.id DESC LIMIT ? OFFSET ?`, ...args, limit, offset),
      db.get(`SELECT COALESCE(SUM(CASE WHEN t.kind='income' THEN t.amount_cents END),0) income_cents, COALESCE(SUM(CASE WHEN t.kind='expense' THEN t.amount_cents END),0) expense_cents ${base}`, ...args),
    ]);
    return { total: tot.n, items, sums };
  });

  for (const [name, res] of Object.entries(RESOURCES)) {
    const decorate = (r) => name === 'investments' ? { ...r, result_cents: r.current_cents - r.invested_cents } : r;
    const wrap = async (fn) => { try { return await fn(); } catch (e) { if (isUnique(e)) throw new HttpError(409, 'Já existe um registro igual a este.'); throw e; } };
    if (name !== 'transactions') route('GET', `/api/${name}`, async (ctx) => ({ items: (await db.all(res.listSql ?? `SELECT * FROM ${res.table} WHERE user_id=? ORDER BY ${res.order}`, ctx.user.id)).map(decorate) }));
    route('POST', `/api/${name}`, (ctx) => wrap(async () => {
      const v = await validate(res, ctx.body, { db, userId: ctx.user.id });
      if (name === 'transactions') await checkTxCategory(v);
      const cols = Object.keys(v);
      const row = await db.get(`INSERT INTO ${res.table} (user_id,${cols.join(',')}) VALUES (?,${cols.map(() => '?').join(',')}) RETURNING *`, ctx.user.id, ...cols.map((c) => v[c]));
      ctx.status = 201;
      return decorate(row);
    }));
    route('PUT', `/api/${name}/:id`, (ctx) => wrap(async () => {
      const id = Number(ctx.params.id);
      const cur = Number.isInteger(id) && id < 2147483647 ? await db.get(`SELECT * FROM ${res.table} WHERE id=? AND user_id=?`, id, ctx.user.id) : null;
      if (!cur) throw new HttpError(404, 'Registro não encontrado.');
      const v = await validate(res, ctx.body, { db, userId: ctx.user.id }, true), cols = Object.keys(v);
      if (name === 'transactions') await checkTxCategory({ ...cur, ...v });
      const row = cols.length ? await db.get(`UPDATE ${res.table} SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=? RETURNING *`, ...cols.map((c) => v[c]), cur.id) : cur;
      return decorate(row);
    }));
    route('DELETE', `/api/${name}/:id`, async (ctx) => {
      const id = Number(ctx.params.id);
      if (!Number.isInteger(id) || id >= 2147483647 || !(await db.run(`DELETE FROM ${res.table} WHERE id=? AND user_id=?`, id, ctx.user.id)).rowCount) throw new HttpError(404, 'Registro não encontrado.');
      return { ok: true };
    });
  }

  route('POST', '/api/demo', async (ctx) => { if (!(await loadDemo(db, ctx.user.id))) throw new HttpError(409, 'Os dados de demonstração já foram carregados.'); await event(ctx.user.id, 'demo_loaded', ctx.ip); return { ok: true }; });
  route('DELETE', '/api/demo', async (ctx) => ({ removed: await removeDemo(db, ctx.user.id) }));

  /* ---------- exportação / importação ---------- */
  const TABLES = ['categories', 'transactions', 'budgets', 'goals', 'investments', 'piggybanks'];
  const allRows = async (uid) => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.all(`SELECT * FROM ${t} WHERE user_id=? ORDER BY id`, uid)])));
  const txRows = (uid) => db.all(`SELECT t.date,t.kind,t.amount_cents,c.name category,t.description FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? ORDER BY t.date,t.id`, uid);

  route('GET', '/api/export/csv', async (ctx) => ({ __file: toCsv([['data', 'tipo', 'valor', 'categoria', 'descricao'], ...(await txRows(ctx.user.id)).map((r) => [r.date, r.kind === 'income' ? 'receita' : 'despesa', cents2(r.amount_cents).toFixed(2), r.category, r.description])]), type: 'text/csv; charset=utf-8', name: 'transacoes.csv' }));
  route('GET', '/api/export/xlsx', async (ctx) => {
    const a = await allRows(ctx.user.id), cn = Object.fromEntries(a.categories.map((c) => [c.id, c.name]));
    return { __file: buildXlsx([
      { name: 'Transações', rows: [['Data', 'Tipo', 'Valor', 'Categoria', 'Descrição'], ...a.transactions.map((r) => [r.date, r.kind === 'income' ? 'Receita' : 'Despesa', cents2(r.amount_cents), cn[r.category_id] ?? '', r.description ?? ''])] },
      { name: 'Orçamentos', rows: [['Mês', 'Categoria', 'Limite'], ...a.budgets.map((r) => [r.month, cn[r.category_id] ?? '', cents2(r.limit_cents)])] },
      { name: 'Metas', rows: [['Meta', 'Objetivo', 'Atual', 'Prazo'], ...a.goals.map((r) => [r.name, cents2(r.target_cents), cents2(r.current_cents), r.deadline ?? ''])] },
      { name: 'Investimentos', rows: [['Nome', 'Tipo', 'Aplicado', 'Atual', 'Resultado'], ...a.investments.map((r) => [r.name, r.type, cents2(r.invested_cents), cents2(r.current_cents), cents2(r.current_cents - r.invested_cents)])] },
      { name: 'Caixinhas (simulação)', rows: [['Nome', 'Valor simulado', '% do CDI', 'Aporte mensal'], ...a.piggybanks.map((r) => [r.name, cents2(r.balance_cents), r.cdi_percent, cents2(r.monthly_deposit_cents)])] },
    ]), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name: 'meu-financeiro.xlsx' };
  });
  route('GET', '/api/export/backup', async (ctx) => {
    const a = await allRows(ctx.user.id);
    for (const t of TABLES) a[t] = a[t].map(({ user_id, is_demo, ...r }) => r);
    return { __file: JSON.stringify({ app: 'meu-financeiro-web', version: 1, exported_at: new Date().toISOString(), data: a }, null, 2), type: 'application/json', name: 'meu-financeiro-backup.json' };
  });

  /** INSERT em lotes (poucas idas ao banco, mesmo com milhares de linhas). */
  async function bulkInsert(t, table, cols, rows, size = 300) {
    for (const part of chunk(rows, size))
      await t.run(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${part.map(() => `(${cols.map(() => '?').join(',')})`).join(',')}`, ...part.flat());
  }

  route('POST', '/api/import/csv', async (ctx) => {
    const rows = parseCsv(String(ctx.body.csv ?? ''));
    if (rows.length < 2) throw new HttpError(400, 'O arquivo precisa ter um cabeçalho e ao menos uma linha.');
    if (rows.length > 5001) throw new HttpError(400, 'Limite de 5.000 linhas por importação.');
    const norm = (s) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const head = rows[0].map(norm), find = (...n) => head.findIndex((h) => n.includes(h));
    const ix = { date: find('data', 'date'), kind: find('tipo', 'type'), amount: find('valor', 'amount'), cat: find('categoria', 'category'), desc: find('descricao', 'description') };
    if (ix.date < 0 || ix.amount < 0) throw new HttpError(400, 'Cabeçalho não reconhecido. Use as colunas: data, tipo, valor, categoria, descricao.');
    const valid = [], errors = [];
    rows.slice(1).forEach((r, i) => {
      const line = i + 2, date = parseDateFlexible(r[ix.date]), raw = parseMoneyToCents(r[ix.amount]);
      const k = ix.kind >= 0 ? norm(r[ix.kind] || '') : '';
      let kind = /^(receita|income|entrada)/.test(k) ? 'income' : /^(despesa|expense|saida)/.test(k) ? 'expense' : null;
      if (!date) return errors.push({ line, message: 'Data inválida.' });
      if (raw == null || raw === 0) return errors.push({ line, message: 'Valor inválido.' });
      if (!kind) { if (k) return errors.push({ line, message: 'Tipo inválido (use receita ou despesa).' }); kind = raw < 0 ? 'expense' : 'income'; }
      const desc = ix.desc >= 0 ? (r[ix.desc] || '').trim().slice(0, 200) : '', cat = ix.cat >= 0 ? (r[ix.cat] || '').trim().slice(0, 60) : '';
      valid.push({ date, kind, amount_cents: Math.abs(raw), category: cat, description: desc });
    });
    if (ctx.body.commit !== true) return { total: rows.length - 1, valid: valid.length, errors: errors.slice(0, 50), sample: valid.slice(0, 10) };
    const uid = ctx.user.id;
    await db.tx(async (t) => {
      const cats = [...new Map(valid.filter((v) => v.category).map((v) => [v.kind + '|' + v.category, [uid, v.category, v.kind]])).values()];
      for (const part of chunk(cats, 300)) await t.run(`INSERT INTO categories (user_id,name,kind) VALUES ${part.map(() => '(?,?,?)').join(',')} ON CONFLICT DO NOTHING`, ...part.flat());
      const map = Object.fromEntries((await t.all(`SELECT id,name,kind FROM categories WHERE user_id=?`, uid)).map((c) => [c.kind + '|' + c.name, c.id]));
      await bulkInsert(t, 'transactions', ['user_id', 'kind', 'amount_cents', 'category_id', 'description', 'date'],
        valid.map((v) => [uid, v.kind, v.amount_cents, v.category ? map[v.kind + '|' + v.category] : null, v.description || null, v.date]));
    });
    await event(uid, 'csv_imported', ctx.ip);
    return { imported: valid.length, skipped: errors.length };
  });

  route('POST', '/api/restore', async (ctx) => {
    const b = ctx.body.backup;
    if (!b || b.app !== 'meu-financeiro-web' || b.version !== 1 || typeof b.data !== 'object') throw new HttpError(400, 'Arquivo de backup inválido ou de versão não suportada.');
    for (const t of TABLES) if (!Array.isArray(b.data[t] ?? [])) throw new HttpError(400, `Backup inválido: "${t}" deve ser uma lista.`);
    if (TABLES.reduce((n, t) => n + (b.data[t]?.length ?? 0), 0) > 20000) throw new HttpError(400, 'Backup grande demais (limite de 20.000 registros).');
    const uid = ctx.user.id, counts = {};
    try {
      const clean = {};
      for (const t of TABLES) clean[t] = await Promise.all((b.data[t] ?? []).map((r) => validate(RESOURCES[t], r, { db: null })));
      await db.tx(async (t) => {
        for (const tb of [...TABLES].reverse()) await t.run(`DELETE FROM ${tb} WHERE user_id=?`, uid);
        const map = new Map();
        for (const [i, c] of (b.data.categories ?? []).entries()) {
          const row = await t.get(`INSERT INTO categories (user_id,name,kind) VALUES (?,?,?) RETURNING id`, uid, clean.categories[i].name, clean.categories[i].kind);
          map.set(c.id, row.id);
        }
        counts.categories = map.size;
        for (const tb of TABLES.slice(1)) {
          const rows = clean[tb];
          for (const v of rows) if ('category_id' in v && v.category_id != null) {
            if (!map.has(v.category_id)) { if (tb === 'budgets') throw new HttpError(400, 'Backup inconsistente: orçamento com categoria inexistente.'); v.category_id = null; } else v.category_id = map.get(v.category_id);
          }
          if (rows.length) { const cols = Object.keys(rows[0]); await bulkInsert(t, tb, ['user_id', ...cols], rows.map((v) => [uid, ...cols.map((c) => v[c])])); }
          counts[tb] = rows.length;
        }
      });
    } catch (e) {
      if (e instanceof HttpError) throw new HttpError(400, `Backup rejeitado, nada foi alterado. ${e.message}`, e.fields);
      throw e;
    }
    await event(uid, 'backup_restored', ctx.ip);
    return { restored: counts };
  });

  route('POST', '/api/assistant', async (ctx) => {
    const message = String(ctx.body.message ?? '').trim();
    if (!message) throw fieldError('message', 'Escreva sua pergunta.');
    if (message.length > 1000) throw fieldError('message', 'Use no máximo 1.000 caracteres.');
    if (!(await allow(db, `ai:${ctx.user.id}`, 20, 60e3))) throw new HttpError(429, 'Muitas perguntas seguidas. Aguarde um minuto.');
    return askAssistant({ env, fetchImpl, db, userId: ctx.user.id, message });
  });

  /* ---------- tratamento de requisições ---------- */
  return async function handle(req) {
    const url = new URL(req.url);
    const base = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };
    const send = (status, body, headers = {}, cookie) => { const h = new Headers({ ...base, ...headers }); for (const c of [].concat(cookie ?? [])) if (c) h.append('set-cookie', c); return new Response(body, { status, headers: h }); };
    const json = (status, obj, cookie) => send(status, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8' }, cookie);
    try {
      const method = req.method;
      if (!['GET', 'HEAD'].includes(method) && url.pathname !== '/api/auth/apple/callback') {
        const origin = req.headers.get('origin');
        if (req.headers.get('x-requested-with') !== 'fetch' || (origin && new URL(origin).host !== url.host && !(env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN) && !/^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin)))
          throw new HttpError(403, 'Requisição bloqueada por segurança.');
      }
      let match = null;
      for (const r of routes) { if (r.method !== method) continue; const m = r.re.exec(url.pathname); if (m) { match = { r, params: m.groups || {} }; break; } }
      if (!match) throw new HttpError(404, 'Rota não encontrada.');
      const ctx = { req, url, query: url.searchParams, params: match.params, ip: req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'local', status: 200, cookie: null, body: {} };
      if (method !== 'GET') {
        const txt = await req.text();
        if (txt.length > 6 * 1024 * 1024) throw new HttpError(413, 'Arquivo grande demais (limite de 6 MB).');
        if (txt && (req.headers.get('content-type') || '').includes('application/x-www-form-urlencoded')) ctx.body = Object.fromEntries(new URLSearchParams(txt));
        else if (txt) { try { ctx.body = JSON.parse(txt); } catch { throw new HttpError(400, 'JSON inválido.'); } }
      }
      if (match.r.auth) {
        const sid = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.get('cookie') || '')?.[1];
        const row = sid && await db.get(`SELECT s.id session_id, s.expires_at, s.last_seen, s.remember, u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?`, await sha256(sid));
        if (!row || row.expires_at < Date.now()) { if (row) await db.run(`DELETE FROM sessions WHERE id=?`, row.session_id); throw new HttpError(401, 'Sua sessão expirou. Entre novamente.'); }
        ctx.session = { id: row.session_id, remember: row.remember }; ctx.user = row;
        if (Date.now() - new Date(row.last_seen).getTime() > 3600e3) { // renovação deslizante: quem usa o app não precisa logar de novo
          const ttl = row.remember ? SESSION_MS : DAY_MS;
          await db.run(`UPDATE sessions SET last_seen=now(), expires_at=? WHERE id=?`, Date.now() + ttl, row.session_id);
          if (row.remember) ctx.cookie = cookie(ctx, sid, ttl / 1000);
        }
      }
      const out = await match.r.handler(ctx), ck = [ctx.cookie, ctx.cookie2];
      if (out && out.__redirect) return send(302, null, { location: out.__redirect }, ck);
      if (out && out.__file !== undefined) return send(200, out.__file, { 'content-type': out.type, 'content-disposition': `attachment; filename="${out.name}"` }, ck);
      return json(ctx.status, out, ck);
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: { message: e.message, fields: e.fields } });
      console.error('[erro interno]', e);
      return json(500, { error: { message: 'Erro interno. Tente novamente.' } });
    }
  };
}

let app;
export default {
  fetch(req, env) {
    if (!env.DATABASE_URL) return new Response(JSON.stringify({ error: { message: 'DATABASE_URL não configurada.' } }), { status: 500, headers: { 'content-type': 'application/json' } });
    app ??= createApp({ db: neonDb(env.DATABASE_URL), env });
    return app(req);
  },
};
