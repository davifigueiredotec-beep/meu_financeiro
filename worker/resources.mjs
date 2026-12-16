/** Definição declarativa dos recursos CRUD e validação de entrada. */
export class HttpError extends Error {
  constructor(status, message, fields) { super(message); this.status = status; this.fields = fields; }
}

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const MAX_CENTS = 1e13;

export const RESOURCES = {
  categories: { table: 'categories', order: 'kind, lower(name)', fields: {
    name: { t: 'str', max: 60, label: 'Nome' }, kind: { t: 'enum', v: ['income', 'expense'], label: 'Tipo' } } },
  transactions: { table: 'transactions', order: 'date DESC, id DESC', fields: {
    kind: { t: 'enum', v: ['income', 'expense'], label: 'Tipo' }, amount_cents: { t: 'money', min: 1, label: 'Valor' },
    category_id: { t: 'ref', table: 'categories', opt: true, label: 'Categoria' },
    description: { t: 'str', max: 200, opt: true, label: 'Descrição' }, date: { t: 'date', label: 'Data' } } },
  budgets: { table: 'budgets', order: 'month DESC, id DESC', listSql: `SELECT b.*, c.name category FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.user_id=? ORDER BY b.month DESC, lower(c.name)`, fields: {
    category_id: { t: 'ref', table: 'categories', label: 'Categoria' }, month: { t: 'month', label: 'Mês' },
    limit_cents: { t: 'money', min: 1, label: 'Limite' } } },
  goals: { table: 'goals', order: 'id DESC', fields: {
    name: { t: 'str', max: 80, label: 'Nome' }, target_cents: { t: 'money', min: 1, label: 'Valor da meta' },
    current_cents: { t: 'money', min: 0, def: 0, label: 'Valor atual' }, deadline: { t: 'date', opt: true, label: 'Prazo' } } },
  investments: { table: 'investments', order: 'id DESC', fields: {
    name: { t: 'str', max: 80, label: 'Nome' }, type: { t: 'str', max: 40, label: 'Tipo' },
    invested_cents: { t: 'money', min: 1, label: 'Valor aplicado' }, current_cents: { t: 'money', min: 0, label: 'Valor atual' },
    date: { t: 'date', opt: true, label: 'Data' } } },
  piggybanks: { table: 'piggybanks', order: 'id DESC', fields: {
    name: { t: 'str', max: 60, label: 'Nome' }, balance_cents: { t: 'money', min: 0, def: 0, label: 'Valor simulado' },
    cdi_percent: { t: 'num', min: 0, max: 300, def: 100, label: '% do CDI' },
    monthly_deposit_cents: { t: 'money', min: 0, def: 0, label: 'Aporte mensal' } } },
};

export async function validate(res, input, { db, userId }, partial = false) {
  const out = {}, errors = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Corpo da requisição inválido.');
  for (const [key, f] of Object.entries(res.fields)) {
    let v = input[key];
    const missing = v === undefined || v === null || v === '';
    if (missing) {
      if (partial && v === undefined) continue;
      if (f.opt) { out[key] = null; continue; }
      if (f.def !== undefined) { out[key] = f.def; continue; }
      errors[key] = `${f.label}: campo obrigatório.`; continue;
    }
    switch (f.t) {
      case 'str': v = String(v).trim(); if (!v && !f.opt) errors[key] = `${f.label}: campo obrigatório.`; else if (v.length > f.max) errors[key] = `${f.label}: máximo de ${f.max} caracteres.`; else out[key] = v || null; break;
      case 'enum': if (!f.v.includes(v)) errors[key] = `${f.label}: valor inválido.`; else out[key] = v; break;
      case 'money': if (!Number.isInteger(v) || v < f.min || v > MAX_CENTS) errors[key] = `${f.label}: informe um valor válido${f.min > 0 ? ' maior que zero' : ''}.`; else out[key] = v; break;
      case 'num': if (typeof v !== 'number' || !isFinite(v) || v < f.min || v > f.max) errors[key] = `${f.label}: use um número entre ${f.min} e ${f.max}.`; else out[key] = v; break;
      case 'date': if (!isDate(v)) errors[key] = `${f.label}: data inválida (use AAAA-MM-DD).`; else out[key] = v; break;
      case 'month': if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) errors[key] = `${f.label}: mês inválido (use AAAA-MM).`; else out[key] = v; break;
      case 'ref': {
        if (!db) { if (Number.isInteger(v) && v > 0 && v < 2147483647) out[key] = v; else errors[key] = `${f.label}: referência inválida.`; break; }
        const row = Number.isInteger(v) && v < 2147483647 ? await db.get(`SELECT id FROM ${f.table} WHERE id=? AND user_id=?`, v, userId) : null;
        if (!row) errors[key] = `${f.label}: item não encontrado.`; else out[key] = v; break;
      }
    }
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'Revise os campos destacados.', errors);
  return out;
}
