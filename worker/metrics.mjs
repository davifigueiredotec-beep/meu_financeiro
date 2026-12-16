export const currentMonth = (d = new Date()) => d.toISOString().slice(0, 7);
export function addMonths(m, n) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
}
const SIGNED = `CASE WHEN kind='income' THEN amount_cents ELSE -amount_cents END`;

export async function dashboard(db, userId, month = currentMonth()) {
  const first = addMonths(month, -5), end = addMonths(month, 1) + '-01';
  const [monthly, before, all, inv, byCategory, budgets, recent, goals, flags] = await Promise.all([
    db.all(`SELECT substr(date,1,7) m, kind, SUM(amount_cents) s FROM transactions WHERE user_id=? AND date>=? AND date<? GROUP BY 1,2`, userId, first + '-01', end),
    db.get(`SELECT COALESCE(SUM(${SIGNED}),0) s FROM transactions WHERE user_id=? AND date<?`, userId, first + '-01'),
    db.get(`SELECT COALESCE(SUM(${SIGNED}),0) s FROM transactions WHERE user_id=?`, userId),
    db.get(`SELECT COALESCE(SUM(invested_cents),0) a, COALESCE(SUM(current_cents),0) c FROM investments WHERE user_id=?`, userId),
    db.all(`SELECT COALESCE(c.name,'Sem categoria') name, SUM(t.amount_cents) total_cents
      FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
      WHERE t.user_id=? AND t.kind='expense' AND substr(t.date,1,7)=? GROUP BY 1 ORDER BY 2 DESC`, userId, month),
    db.all(`SELECT b.id, c.name category, b.limit_cents,
        COALESCE((SELECT SUM(amount_cents) FROM transactions t WHERE t.user_id=b.user_id AND t.kind='expense' AND t.category_id=b.category_id AND substr(t.date,1,7)=b.month),0) spent_cents
      FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.user_id=? AND b.month=? ORDER BY c.name`, userId, month),
    db.all(`SELECT t.id,t.kind,t.amount_cents,t.description,t.date,c.name category FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? ORDER BY t.date DESC, t.id DESC LIMIT 8`, userId),
    db.all(`SELECT id,name,target_cents,current_cents,deadline FROM goals WHERE user_id=? ORDER BY id DESC LIMIT 4`, userId),
    db.get(`SELECT (SELECT COUNT(*) FROM transactions WHERE user_id=?) n,
      (EXISTS (SELECT 1 FROM transactions WHERE user_id=? AND is_demo=1) OR EXISTS (SELECT 1 FROM goals WHERE user_id=? AND is_demo=1)
        OR EXISTS (SELECT 1 FROM investments WHERE user_id=? AND is_demo=1) OR EXISTS (SELECT 1 FROM piggybanks WHERE user_id=? AND is_demo=1)
        OR EXISTS (SELECT 1 FROM budgets WHERE user_id=? AND is_demo=1) OR EXISTS (SELECT 1 FROM categories WHERE user_id=? AND is_demo=1)) demo`,
      userId, userId, userId, userId, userId, userId, userId),
  ]);
  const cell = {}; for (const r of monthly) cell[r.m + r.kind] = r.s;
  const series = [], balanceSeries = []; let run = before.s;
  for (let i = 5; i >= 0; i--) {
    const m = addMonths(month, -i), income = cell[m + 'income'] ?? 0, expense = cell[m + 'expense'] ?? 0;
    series.push({ month: m, income_cents: income, expense_cents: expense });
    run += income - expense; balanceSeries.push({ month: m, balance_cents: run });
  }
  const cur = series[series.length - 1];
  return {
    month, balance_cents: all.s, income_cents: cur.income_cents, expense_cents: cur.expense_cents,
    investments: { invested_cents: inv.a, current_cents: inv.c, result_cents: inv.c - inv.a },
    net_worth_cents: all.s + inv.c, series, balance_series: balanceSeries, by_category: byCategory, budgets, recent, goals,
    has_data: flags.n > 0, has_demo: flags.demo === true,
  };
}

export async function report(db, userId, from, to) {
  const [monthly, byCat] = await Promise.all([
    db.all(`SELECT substr(date,1,7) AS month, kind, SUM(amount_cents) AS total FROM transactions WHERE user_id=? AND date>=? AND date<=? GROUP BY 1,2 ORDER BY 1`, userId, from, to),
    db.all(`SELECT COALESCE(c.name,'Sem categoria') name, t.kind, SUM(t.amount_cents) total_cents, COUNT(*) AS count
      FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.date>=? AND t.date<=? GROUP BY 1,2 ORDER BY 3 DESC`, userId, from, to),
  ]);
  const months = {};
  for (const r of monthly) (months[r.month] ??= { month: r.month, income_cents: 0, expense_cents: 0 })[r.kind + '_cents'] = r.total;
  const series = Object.values(months);
  const income = series.reduce((a, m) => a + m.income_cents, 0), expense = series.reduce((a, m) => a + m.expense_cents, 0);
  return { from, to, series, by_category: byCat, income_cents: income, expense_cents: expense, net_cents: income - expense,
    savings_rate: income > 0 ? Math.round(((income - expense) / income) * 1000) / 10 : null };
}
