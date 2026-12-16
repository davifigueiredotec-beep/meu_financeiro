import { get, post, errMsg } from '../api';
import { Button, TextField, useToast } from '../components/ui';
import { HelpTip } from '../components/fx';
import { InvestBars } from '../components/charts';
import { ResourcePage } from '../components/ResourcePage';
import { Icon } from '../components/Icon';
import { Progress, Segmented } from '../components/ui';
import { fmtDate, monthLabel, pct, projectPiggy, thisMonth, brl } from '../format';
import { Money, useSession } from '../session';
import { useState } from 'react';

const catOptions = (kind: 'income' | 'expense') => async () => (await get<{ items: { id: number; name: string; kind: string }[] }>('/categories')).items.filter((c) => c.kind === kind).map((c) => ({ value: String(c.id), label: c.name }));

export function Categories() {
  return <ResourcePage<{ id: number; name: string; kind: string }> title="Categorias" intro="Organize receitas e despesas. Ao excluir uma categoria, as movimentações dela ficam sem categoria." endpoint="/categories" singular="Categoria"
    emptyText="Crie categorias para classificar suas movimentações."
    fields={[{ name: 'name', label: 'Nome', type: 'text', required: true }, { name: 'kind', label: 'Tipo', type: 'segment', required: true, def: 'expense', options: () => [{ value: 'expense', label: 'Despesa' }, { value: 'income', label: 'Receita' }] }]}
    columns={[{ label: 'Nome', render: (r) => r.name }, { label: 'Tipo', render: (r) => <span className={`badge ${r.kind === 'income' ? 'pos' : 'neg'}`}>{r.kind === 'income' ? 'Receita' : 'Despesa'}</span> }]} />;
}

const addMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
export function Budgets() {
  const toast = useToast(), [month, setMonth] = useState(thisMonth()), [busy, setBusy] = useState(false);
  type B = { id: number; category_id: number; category: string; month: string; limit_cents: number };
  return <ResourcePage<B> title="Orçamentos" intro="Defina um limite mensal por categoria de despesa. O progresso aparece no painel." endpoint="/budgets" singular="Orçamento"
    emptyText="Defina quanto pretende gastar por categoria neste mês, ou copie os limites do mês anterior." optionLoaders={{ category_id: catOptions('expense') }} filterItems={(r) => r.month === month} formDefaults={{ month }}
    toolbar={({ reload }) => (
      <div className="panel"><div className="actions" style={{ alignItems: 'flex-end' }}>
        <Button icon="chevron" aria-label="Mês anterior" onClick={() => setMonth(addMonth(month, -1))} style={{ transform: 'rotate(90deg)' }} />
        <TextField label="Mês" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <Button icon="chevron" aria-label="Próximo mês" onClick={() => setMonth(addMonth(month, 1))} style={{ transform: 'rotate(-90deg)' }} />
        <Button icon="copy" loading={busy} onClick={async () => { setBusy(true); try { const r = await post<{ copied: number }>('/budgets/copy', { from: addMonth(month, -1), to: month }); toast(r.copied ? 'success' : 'error', r.copied ? `${r.copied} limites copiados de ${monthLabel(addMonth(month, -1))}.` : 'Nada para copiar: o mês anterior não tem limites novos para este mês.'); reload(); } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); } }}>Copiar do mês anterior</Button>
      </div></div>)}
    fields={[{ name: 'category_id', label: 'Categoria', type: 'select', required: true }, { name: 'month', label: 'Mês', type: 'month', required: true, def: thisMonth() }, { name: 'limit_cents', label: 'Limite (R$)', type: 'money', required: true }]}
    columns={[{ label: 'Mês', render: (r) => monthLabel(r.month) }, { label: 'Categoria', render: (r) => r.category }, { label: 'Limite', right: true, render: (r) => <Money cents={r.limit_cents} /> }]} />;
}

export function Goals() {
  return <ResourcePage<{ id: number; name: string; target_cents: number; current_cents: number; deadline: string | null }> title="Metas" intro="Acompanhe objetivos como reserva de emergência ou uma viagem. Atualize o valor atual sempre que guardar mais." endpoint="/goals" singular="Meta" quick={{ field: 'current_cents', mode: 'add', label: 'Adicionar aporte', modalTitle: 'Adicionar aporte à meta' }}
    emptyText="Crie uma meta com valor e prazo opcional."
    fields={[{ name: 'name', label: 'Nome', type: 'text', required: true }, { name: 'target_cents', label: 'Valor da meta (R$)', type: 'money', required: true }, { name: 'current_cents', label: 'Valor atual (R$)', type: 'money', def: '0,00' }, { name: 'deadline', label: 'Prazo', type: 'date' }]}
    columns={[{ label: 'Meta', render: (r) => r.name }, { label: 'Progresso', render: (r) => <div style={{ minWidth: 140 }}><Progress value={r.current_cents} max={r.target_cents} tone={r.current_cents >= r.target_cents ? 'good' : undefined} label={`${r.name}: ${pct(r.current_cents, r.target_cents)}%`} /><span className="xs">{pct(r.current_cents, r.target_cents)}%</span></div> },
      { label: 'Atual / Meta', right: true, render: (r) => <><Money cents={r.current_cents} /> / <Money cents={r.target_cents} /></> }, { label: 'Prazo', render: (r) => fmtDate(r.deadline) }]} />;
}

export function Investments() {
  type I = { id: number; name: string; type: string; invested_cents: number; current_cents: number; result_cents: number };
  return <ResourcePage<I> title="Investimentos" intro="Registre quanto aplicou e o valor atual. Você atualiza os valores manualmente; o app não consulta cotações de mercado." endpoint="/investments" singular="Investimento" quick={{ field: 'current_cents', mode: 'set', label: 'Atualizar valor', modalTitle: 'Atualizar valor atual' }}
    emptyText="Adicione seus investimentos para acompanhar o resultado."
    fields={[{ name: 'name', label: 'Nome', type: 'text', required: true }, { name: 'type', label: 'Tipo (ex.: Renda fixa)', type: 'text', required: true, def: 'Renda fixa' }, { name: 'invested_cents', label: 'Valor aplicado (R$)', type: 'money', required: true }, { name: 'current_cents', label: 'Valor atual (R$)', type: 'money', required: true }, { name: 'date', label: 'Data da aplicação', type: 'date' }]}
    columns={[{ label: 'Nome', render: (r) => r.name }, { label: 'Tipo', render: (r) => r.type }, { label: 'Aplicado', right: true, render: (r) => <Money cents={r.invested_cents} /> }, { label: 'Atual', right: true, render: (r) => <Money cents={r.current_cents} /> },
      { label: 'Resultado', right: true, render: (r) => <><Money cents={r.result_cents} tone="auto" /> <span className="xs">({r.invested_cents ? ((r.result_cents / r.invested_cents) * 100).toFixed(1).replace('.', ',') : '0'}%)</span></> }]}
    aside={(items) => { const a = items.reduce((s, i) => s + i.invested_cents, 0), c = items.reduce((s, i) => s + i.current_cents, 0); return items.length ? <><div className="hero" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}><div><span className="label">Aplicado</span><span className="value"><Money cents={a} /></span></div><div><span className="label">Valor atual</span><span className="value"><Money cents={c} /></span></div><div><span className="label">Resultado</span><span className="value"><Money cents={c - a} tone="auto" /></span></div></div><section className="panel"><h2>Aplicado × atual</h2><InvestBars items={items} /></section></> : null; }} />;
}

export function Piggybanks() {
  const { user } = useSession();
  const cdi = user?.prefs.cdi_annual ?? 14.5;
  const [horizon, setHorizon] = useState<'6' | '12' | '24'>('12');
  type P = { id: number; name: string; balance_cents: number; cdi_percent: number; monthly_deposit_cents: number };
  return <ResourcePage<P> title="Caixinhas (simulação)" endpoint="/piggybanks" singular="Caixinha" quick={{ field: 'balance_cents', mode: 'add', label: 'Adicionar', modalTitle: 'Adicionar à caixinha (simulação)' }} emptyText="Crie uma caixinha para simular o rendimento de uma reserva."
    intro={<>Simule quanto uma reserva renderia com base no CDI. Ajuste o CDI anual (hoje {String(cdi).replace('.', ',')}% ao ano) em Configurações.</>}
    notice={<div className="notice"><Icon name="alert" /><p><strong>Isto é uma simulação.</strong> <HelpTip text="Rendimento anual = CDI anual × % do CDI, com capitalização mensal. Não considera impostos, taxas nem dias úteis." label="Como a simulação funciona" /> As caixinhas não representam saldo bancário real, não movimentam dinheiro e não entram no patrimônio. O CDI é uma estimativa configurada por você; o rendimento real depende da instituição e pode diferir.</p></div>}
    fields={[{ name: 'name', label: 'Nome', type: 'text', required: true }, { name: 'balance_cents', label: 'Valor simulado hoje (R$)', type: 'money', def: '0,00' }, { name: 'cdi_percent', label: '% do CDI', type: 'percent', def: '100', required: true, hint: 'Ex.: 100 para 100% do CDI' }, { name: 'monthly_deposit_cents', label: 'Aporte mensal simulado (R$)', type: 'money', def: '0,00' }]}
    columns={[{ label: 'Nome', render: (r) => r.name }, { label: 'Valor simulado', right: true, render: (r) => <Money cents={r.balance_cents} /> }, { label: '% do CDI', right: true, render: (r) => `${String(r.cdi_percent).replace('.', ',')}%` }, { label: 'Aporte mensal', right: true, render: (r) => <Money cents={r.monthly_deposit_cents} /> },
      { label: `Em ${horizon} meses`, right: true, render: (r) => { const p = projectPiggy(r.balance_cents, r.monthly_deposit_cents, cdi, r.cdi_percent, Number(horizon)); return <><Money cents={p.final_cents} tone="income" /> <span className="xs">(+{brl(p.yield_cents)} de rendimento)</span></>; } }]}
    aside={() => <div className="actions"><span className="small muted">Projeção para:</span><Segmented label="Horizonte da projeção" value={horizon} options={[{ value: '6', label: '6 meses' }, { value: '12', label: '12 meses' }, { value: '24', label: '24 meses' }]} onChange={setHorizon} /></div>} />;
}
