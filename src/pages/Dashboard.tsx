import { useState } from 'react';
import { get, post, del, errMsg } from '../api';
import { LineChart, MonthlyBars } from '../components/charts';
import { HelpTip } from '../components/fx';
import { Icon } from '../components/Icon';
import { Button, ErrorState, Loading, Progress, useAsync, useToast } from '../components/ui';
import { fmtDate, monthLabel, pct, thisMonth } from '../format';
import { go } from '../router';
import { Money, useSession } from '../session';

type Dash = {
  month: string; balance_cents: number; income_cents: number; expense_cents: number; net_worth_cents: number; has_data: boolean; has_demo: boolean;
  investments: { invested_cents: number; current_cents: number; result_cents: number };
  balance_series: { month: string; balance_cents: number }[]; series: { month: string; income_cents: number; expense_cents: number }[]; by_category: { name: string; total_cents: number }[];
  budgets: { id: number; category: string; limit_cents: number; spent_cents: number }[]; recent: { id: number; kind: 'income' | 'expense'; amount_cents: number; description: string | null; date: string; category: string | null }[];
  goals: { id: number; name: string; target_cents: number; current_cents: number; deadline: string | null }[];
};

export default function Dashboard() {
  const { user } = useSession(), toast = useToast();
  const [month, setMonth] = useState(thisMonth()), [busy, setBusy] = useState(false);
  const d = useAsync(() => get<Dash>(`/dashboard?month=${month}`), [month]);
  const demo = async (remove: boolean) => {
    setBusy(true);
    try { if (remove) { const r = await del<{ removed: number }>('/demo'); toast('success', `Dados de demonstração removidos (${r.removed} registros).`); } else { await post('/demo'); toast('success', 'Dados de demonstração carregados.'); } d.reload(); }
    catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); }
  };
  if (d.loading && !d.data) return <Loading />;
  if (d.error || !d.data) return <ErrorState message={d.error ?? 'Não foi possível carregar.'} onRetry={d.reload} />;
  const x = d.data, totalCat = x.by_category.reduce((a, c) => a + c.total_cents, 0), first = user?.name.split(' ')[0];
  return (
    <>
      <div className="page-head">
        <div><h1>Olá, {first}</h1><p>Resumo de {monthLabel(x.month)}. Os valores de receitas e despesas são do mês; saldo e patrimônio são acumulados.</p></div>
        <div className="actions"><label className="sr-only" htmlFor="mes">Mês</label><input id="mes" type="month" className="input" style={{ width: 'auto' }} value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          <Button variant="primary" icon="plus" onClick={() => go('/movimentacoes?novo=1')}>Nova movimentação</Button></div>
      </div>

      {x.has_demo && <div className="notice"><Icon name="alert" /><div className="row" style={{ flex: 1, flexWrap: 'wrap' }}><p>Você está vendo <strong>dados de demonstração</strong>. Remova-os para começar com seus próprios registros.</p><Button size="sm" loading={busy} onClick={() => demo(true)}>Remover demonstração</Button></div></div>}

      <section className="hero" aria-label="Resumo financeiro">
        <div className="lead"><span className="label">Saldo acumulado</span><span className="value"><Money cents={x.balance_cents} /></span><span className="xs">Receitas menos despesas registradas</span></div>
        <div><span className="label">Receitas do mês</span><span className="value"><Money cents={x.income_cents} tone="income" /></span></div>
        <div><span className="label">Despesas do mês</span><span className="value"><Money cents={x.expense_cents} tone="expense" /></span></div>
        <div><span className="label">Patrimônio <HelpTip text="Saldo acumulado + valor atual dos investimentos. Caixinhas são simulações e não entram." label="O que compõe o patrimônio" /></span><span className="value"><Money cents={x.net_worth_cents} /></span><span className="xs">Saldo + investimentos</span></div>
      </section>

      {!x.has_data ? (
        <div className="panel"><div className="empty"><h3>Comece registrando sua primeira movimentação</h3><p>Receitas e despesas alimentam o saldo, os gráficos e o assistente. Se preferir apenas explorar, carregue exemplos.</p>
          <div className="actions"><Button variant="primary" icon="plus" onClick={() => go('/movimentacoes?novo=1')}>Registrar movimentação</Button><Button loading={busy} onClick={() => demo(false)}>Carregar demonstração</Button></div></div></div>
      ) : (
        <>
          <div className="grid grid-dash">
            <section className="panel" aria-labelledby="h-fluxo"><div className="panel-head"><h2 id="h-fluxo">Receitas e despesas</h2><span className="xs">Últimos 6 meses</span></div><MonthlyBars data={x.series} /></section>
            <section className="panel" aria-labelledby="h-cat"><div className="panel-head"><h2 id="h-cat">Despesas por categoria</h2></div>
              {x.by_category.length === 0 ? <p className="muted">Sem despesas neste mês.</p> : (
                <ul className="list">{x.by_category.slice(0, 6).map((c) => (
                  <li key={c.name}><div className="row"><span>{c.name}</span><span className="small"><Money cents={c.total_cents} /> <span className="xs">({pct(c.total_cents, totalCat)}%)</span></span></div><Progress value={c.total_cents} max={totalCat} label={`${c.name}: ${pct(c.total_cents, totalCat)}% das despesas`} /></li>))}</ul>)}
            </section>
          </div>
          <section className="panel" aria-labelledby="h-evo"><div className="panel-head"><h2 id="h-evo">Evolução do saldo acumulado</h2><span className="xs">Fim de cada mês</span></div><LineChart data={x.balance_series} /></section>
          <div className="grid grid-2">
            <section className="panel" aria-labelledby="h-orc"><div className="panel-head"><h2 id="h-orc">Orçamentos do mês</h2><a className="small" href="#/orcamentos">Gerenciar</a></div>
              {x.budgets.length === 0 ? <p className="muted">Nenhum orçamento definido para este mês.</p> : <ul className="list">{x.budgets.map((b) => { const over = b.spent_cents > b.limit_cents; return (
                <li key={b.id}><div className="row"><span>{b.category}</span><span className="small"><Money cents={b.spent_cents} /> de <Money cents={b.limit_cents} /></span></div>
                  <Progress value={b.spent_cents} max={b.limit_cents} tone={over ? 'over' : undefined} label={`${b.category}: ${pct(b.spent_cents, b.limit_cents)}% do orçamento`} />{over && <span className="badge neg">Acima do limite</span>}</li>); })}</ul>}
            </section>
            <section className="panel" aria-labelledby="h-meta"><div className="panel-head"><h2 id="h-meta">Metas</h2><a className="small" href="#/metas">Gerenciar</a></div>
              {x.goals.length === 0 ? <p className="muted">Nenhuma meta criada.</p> : <ul className="list">{x.goals.map((g) => (
                <li key={g.id}><div className="row"><span>{g.name}</span><span className="small">{pct(g.current_cents, g.target_cents)}%</span></div><Progress value={g.current_cents} max={g.target_cents} tone={g.current_cents >= g.target_cents ? 'good' : undefined} label={`${g.name}: ${pct(g.current_cents, g.target_cents)}% concluído`} />
                  <span className="xs"><Money cents={g.current_cents} /> de <Money cents={g.target_cents} />{g.deadline ? ` · até ${fmtDate(g.deadline)}` : ''}</span></li>))}</ul>}
            </section>
          </div>
          <div className="grid grid-dash">
            <section className="panel" aria-labelledby="h-rec"><div className="panel-head"><h2 id="h-rec">Últimas movimentações</h2><a className="small" href="#/movimentacoes">Ver todas</a></div>
              <div className="table-wrap"><table className="res-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th className="r">Valor</th></tr></thead><tbody>
                {x.recent.map((t) => <tr key={t.id}><td data-label="Data">{fmtDate(t.date)}</td><td data-label="Descrição"><span className={`pill-${t.kind}`} aria-hidden="true" /><span className="sr-only">{t.kind === 'income' ? 'Receita: ' : 'Despesa: '}</span>{t.description || '—'}</td><td data-label="Categoria">{t.category ?? '—'}</td><td data-label="Valor" className="r"><Money cents={t.kind === 'income' ? t.amount_cents : -t.amount_cents} tone={t.kind} /></td></tr>)}
              </tbody></table></div></section>
            <section className="panel" aria-labelledby="h-inv"><div className="panel-head"><h2 id="h-inv">Investimentos</h2><a className="small" href="#/investimentos">Gerenciar</a></div>
              <div className="row"><span className="muted">Aplicado</span><Money cents={x.investments.invested_cents} /></div>
              <div className="row"><span className="muted">Valor atual</span><Money cents={x.investments.current_cents} /></div>
              <div className="row"><span className="muted">Resultado</span><span><Icon name="trend" /> <Money cents={x.investments.result_cents} tone="auto" /></span></div>
              <p className="xs">Valores informados por você; o app não consulta cotações.</p></section>
          </div>
        </>
      )}
    </>
  );
}
