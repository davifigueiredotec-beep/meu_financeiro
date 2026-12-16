import { addMonths, currentMonth } from './metrics.mjs';

export const DEFAULT_CATEGORIES = {
  income: ['Salário', 'Freelance', 'Rendimentos', 'Outras receitas'],
  expense: ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Assinaturas', 'Outras despesas'],
};
export async function seedCategories(db, userId) {
  const rows = [];
  for (const [kind, names] of Object.entries(DEFAULT_CATEGORIES)) for (const n of names) rows.push([n, kind]);
  await db.run(`INSERT INTO categories (user_id,name,kind) VALUES ${rows.map(() => '(?,?,?)').join(',')} ON CONFLICT DO NOTHING`, ...rows.flatMap(([n, k]) => [userId, n, k]));
}

export async function loadDemo(db, userId, today = new Date()) {
  if (await db.get(`SELECT 1 x FROM transactions WHERE user_id=? AND is_demo=1 LIMIT 1`, userId)) return false;
  await seedCategories(db, userId);
  const cats = Object.fromEntries((await db.all(`SELECT id,name,kind FROM categories WHERE user_id=?`, userId)).map((c) => [c.kind + c.name, c.id]));
  const cat = (n, k) => cats[k + n];
  const cur = currentMonth(today), todayDay = today.getUTCDate(), tx = [];
  for (let i = 5; i >= 0; i--) {
    const m = addMonths(cur, -i), wobble = ((i * 37) % 11) * 1000;
    const d = (day) => `${m}-${String(i === 0 ? Math.min(day, todayDay) : day).padStart(2, '0')}`;
    tx.push(['income', 850000, 'Salário', 'Salário mensal (demonstração)', d(5)]);
    if (i % 2 === 0) tx.push(['income', 120000 + wobble, 'Freelance', 'Projeto avulso (demonstração)', d(18)]);
    tx.push(['expense', 220000, 'Moradia', 'Aluguel (demonstração)', d(10)], ['expense', 130000 + wobble, 'Alimentação', 'Supermercado (demonstração)', d(12)],
      ['expense', 45000 + wobble / 4, 'Transporte', 'Combustível (demonstração)', d(15)], ['expense', 38000 + wobble / 2, 'Lazer', 'Saídas (demonstração)', d(20)],
      ['expense', 22000, 'Saúde', 'Plano de saúde (demonstração)', d(8)], ['expense', 12000, 'Assinaturas', 'Streaming e apps (demonstração)', d(3)]);
  }
  await db.tx(async (t) => {
    await t.run(`INSERT INTO transactions (user_id,kind,amount_cents,category_id,description,date,is_demo) VALUES ${tx.map(() => '(?,?,?,?,?,?,1)').join(',')}`,
      ...tx.flatMap(([k, a, c, desc, date]) => [userId, k, Math.round(a), cat(c, k), desc, date]));
    for (const [c, lim] of [['Alimentação', 150000], ['Lazer', 40000], ['Transporte', 50000]])
      await t.run(`INSERT INTO budgets (user_id,category_id,month,limit_cents,is_demo) VALUES (?,?,?,?,1) ON CONFLICT DO NOTHING`, userId, cat(c, 'expense'), cur, lim);
    await t.run(`INSERT INTO goals (user_id,name,target_cents,current_cents,deadline,is_demo) VALUES (?,?,?,?,?,1),(?,?,?,?,?,1)`,
      userId, 'Reserva de emergência (demonstração)', 3000000, 1250000, addMonths(cur, 8) + '-01', userId, 'Viagem (demonstração)', 800000, 210000, addMonths(cur, 5) + '-01');
    await t.run(`INSERT INTO investments (user_id,name,type,invested_cents,current_cents,date,is_demo) VALUES (?,?,?,?,?,?,1),(?,?,?,?,?,?,1)`,
      userId, 'Tesouro Selic (demonstração)', 'Renda fixa', 1000000, 1068000, addMonths(cur, -4) + '-10', userId, 'Fundo de ações (demonstração)', 'Renda variável', 500000, 472000, addMonths(cur, -3) + '-15');
    await t.run(`INSERT INTO piggybanks (user_id,name,balance_cents,cdi_percent,monthly_deposit_cents,is_demo) VALUES (?,?,?,?,?,1)`, userId, 'Caixinha viagem (demonstração)', 210000, 100, 50000);
  });
  return true;
}

export async function removeDemo(db, userId) {
  return db.tx(async (t) => {
    let n = 0;
    for (const tb of ['transactions', 'budgets', 'goals', 'investments', 'piggybanks', 'categories'])
      n += (await t.run(`DELETE FROM ${tb} WHERE user_id=? AND is_demo=1`, userId)).rowCount;
    return n;
  });
}
