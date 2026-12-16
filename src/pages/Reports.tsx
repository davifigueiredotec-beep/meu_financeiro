import { useState } from 'react';
import { get } from '../api';
import { Donut, MonthlyBars } from '../components/charts';
import { HelpTip } from '../components/fx';
import { Button, ErrorState, Loading, TextField, useAsync } from '../components/ui';
import { brl, monthLabel, todayISO } from '../format';
import { Money } from '../session';

type Rep = { from: string; to: string; income_cents: number; expense_cents: number; net_cents: number; savings_rate: number | null; series: { month: string; income_cents: number; expense_cents: number }[]; by_category: { name: string; kind: 'income' | 'expense'; total_cents: number; count: number }[] };
const monthsAgo = (n: number) => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - n, 1); return d.toISOString().slice(0, 10); };

export default function Reports() {
  const [from, setFrom] = useState(monthsAgo(11)), [to, setTo] = useState(todayISO());
  const r = useAsync(() => get<Rep>(`/reports?from=${from}&to=${to}`), [from, to]);
  const d = r.data;
  const invalid = !from || !to || from > to;
  return (
    <>
      <div className="page-head"><div><h1>Relatórios</h1><p>Visão consolidada de um período, por mês e por categoria.</p></div><Button icon="print" onClick={() => window.print()}>Imprimir ou salvar em PDF</Button></div>
      <section className="panel" aria-label="Período"><div className="form-row">
        <TextField label="De" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><TextField label="Até" type="date" value={to} max={todayISO()} onChange={(e) => setTo(e.target.value)} error={from && to && from > to ? 'A data final deve ser depois da inicial.' : undefined} /></div></section>
      {invalid ? null : r.loading && !d ? <Loading /> : r.error || !d ? <ErrorState message={r.error ?? 'Erro'} onRetry={r.reload} /> : d.series.length === 0 ? <div className="panel"><div className="empty"><h3>Sem movimentações no período</h3><p>Escolha outro intervalo ou registre movimentações.</p></div></div> : (
        <>
          <section className="hero" aria-label="Totais do período" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
            <div className="lead"><span className="label">Resultado do período</span><span className="value"><Money cents={d.net_cents} tone="auto" /></span></div>
            <div><span className="label">Receitas</span><span className="value"><Money cents={d.income_cents} tone="income" /></span></div>
            <div><span className="label">Despesas</span><span className="value"><Money cents={d.expense_cents} tone="expense" /></span></div>
            <div><span className="label">Taxa de poupança <HelpTip text="Quanto da receita sobrou depois das despesas no período." label="O que é a taxa de poupança" /></span><span className="value num">{d.savings_rate == null ? '—' : `${String(d.savings_rate).replace('.', ',')}%`}</span><span className="xs">(receitas − despesas) ÷ receitas</span></div>
          </section>
          <section className="panel"><h2>Mês a mês</h2><MonthlyBars data={d.series} />
            <div className="table-wrap"><table className="res-table"><thead><tr><th>Mês</th><th className="r">Receitas</th><th className="r">Despesas</th><th className="r">Resultado</th></tr></thead><tbody>
              {d.series.map((m) => <tr key={m.month}><td data-label="Mês">{monthLabel(m.month)}</td><td data-label="Receitas" className="r"><Money cents={m.income_cents} tone="income" /></td><td data-label="Despesas" className="r"><Money cents={m.expense_cents} tone="expense" /></td><td data-label="Resultado" className="r"><Money cents={m.income_cents - m.expense_cents} tone="auto" /></td></tr>)}</tbody></table></div></section>
          <div className="grid grid-2">{(['expense', 'income'] as const).map((k) => { const rows = d.by_category.filter((c) => c.kind === k), tot = rows.reduce((a, c) => a + c.total_cents, 0); return (
            <section className="panel" key={k}><h2>{k === 'expense' ? 'Despesas por categoria' : 'Receitas por categoria'}</h2>
              {rows.length === 0 ? <p className="muted">Sem registros.</p> : <><Donut items={rows.slice(0, 8)} /><div className="table-wrap"><table className="res-table"><thead><tr><th>Categoria</th><th className="r">Total</th><th className="r">Parte</th></tr></thead><tbody>
                {rows.map((c) => <tr key={c.name}><td data-label="Categoria">{c.name} <span className="xs">({c.count})</span></td><td data-label="Total" className="r"><Money cents={c.total_cents} tone={k} /></td><td data-label="Parte" className="r">{tot ? Math.round((c.total_cents / tot) * 100) : 0}%</td></tr>)}</tbody></table></div></>}
              <span className="xs">Total: {brl(tot)}</span></section>); })}</div>
        </>
      )}
    </>
  );
}
