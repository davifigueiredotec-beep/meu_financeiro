import { useEffect, useMemo, useState } from 'react';
import { del, get, post, put, errMsg } from '../api';
import { ConfirmDialog, ErrorState, IconButton, Loading, Segmented, SelectField, TextField, useAsync, useToast, Button } from '../components/ui';
import { FormModal, type FieldDef } from '../components/ResourcePage';
import { fmtDate } from '../format';
import { useSwipe } from '../components/fx';
import { parseHash } from '../router';
import { Money } from '../session';

type Cat = { id: number; name: string; kind: 'income' | 'expense' };
type Tx = { id: number; kind: 'income' | 'expense'; amount_cents: number; category_id: number | null; category: string | null; description: string | null; date: string };

function TxRow({ t, i, onEdit, onRemove }: { t: Tx; i: number; onEdit: () => void; onRemove: () => void }) {
  const sw = useSwipe(onRemove, onEdit);
  return (
    <tr {...sw} className="swipe-row" style={{ '--i': i } as React.CSSProperties}><td data-label="Data">{fmtDate(t.date)}</td><td data-label="Descrição"><span className={`pill-${t.kind}`} aria-hidden="true" /><span className="sr-only">{t.kind === 'income' ? 'Receita: ' : 'Despesa: '}</span>{t.description || '—'}</td><td data-label="Categoria">{t.category ?? '—'}</td>
      <td data-label="Valor" className="r"><Money cents={t.kind === 'income' ? t.amount_cents : -t.amount_cents} tone={t.kind} /></td>
      <td className="act"><IconButton icon="edit" label={`Editar movimentação de ${fmtDate(t.date)}`} onClick={onEdit} /><IconButton icon="trash" label={`Excluir movimentação de ${fmtDate(t.date)}`} onClick={onRemove} /></td></tr>
  );
}

export default function Transactions() {
  const toast = useToast();
  const [q, setQ] = useState(''), [dq, setDq] = useState(''), [kind, setKind] = useState<'all' | 'income' | 'expense'>('all'), [cat, setCat] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [limit, setLimit] = useState(50);
  const [editing, setEditing] = useState<Tx | 'new' | null>(() => (parseHash(location.hash).params.get('novo') ? 'new' : null));
  const [removing, setRemoving] = useState<Tx | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setLimit(50); }, 300); return () => clearTimeout(t); }, [q]);
  const cats = useAsync(() => get<{ items: Cat[] }>('/categories'), []);
  const qs = new URLSearchParams({ limit: String(limit) });
  if (dq) qs.set('q', dq); if (kind !== 'all') qs.set('kind', kind); if (cat) qs.set('category_id', cat); if (from) qs.set('from', from); if (to) qs.set('to', to);
  const list = useAsync(() => get<{ items: Tx[]; total: number; sums: { income_cents: number; expense_cents: number } }>(`/transactions?${qs}`), [dq, kind, cat, from, to, limit]);
  const all = cats.data?.items ?? [];
  const fields: FieldDef[] = useMemo(() => [
    { name: 'kind', label: 'Tipo', type: 'segment', required: true, def: 'expense', options: () => [{ value: 'expense', label: 'Despesa' }, { value: 'income', label: 'Receita' }] },
    { name: 'amount_cents', label: 'Valor (R$)', type: 'money', required: true, hint: 'Ex.: 1.234,56' },
    { name: 'category_id', label: 'Categoria', type: 'select', options: (v) => all.filter((c) => c.kind === v.kind).map((c) => ({ value: String(c.id), label: c.name })) },
    { name: 'description', label: 'Descrição', type: 'text' }, { name: 'date', label: 'Data', type: 'date', required: true, def: new Date().toISOString().slice(0, 10) },
  ], [all]);
  const save = async (payload: Record<string, unknown>) => {
    if (editing === 'new') await post('/transactions', payload); else await put(`/transactions/${(editing as Tx).id}`, payload);
    toast('success', editing === 'new' ? 'Movimentação registrada.' : 'Movimentação atualizada.'); setEditing(null); list.reload();
  };
  const remove = async () => {
    if (!removing) return; setBusy(true); const t = removing;
    try {
      await del(`/transactions/${t.id}`); setRemoving(null); list.reload();
      toast('success', 'Movimentação excluída.', { label: 'Desfazer', onClick: async () => {
        try { await post('/transactions', { kind: t.kind, amount_cents: t.amount_cents, category_id: t.category_id, description: t.description, date: t.date }); toast('success', 'Movimentação restaurada.'); list.reload(); } catch (e) { toast('error', errMsg(e)); } } });
    } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); }
  };
  const clear = () => { setQ(''); setKind('all'); setCat(''); setFrom(''); setTo(''); };
  const filtered = !!(dq || kind !== 'all' || cat || from || to);
  const d = list.data;
  return (
    <>
      <div className="page-head"><div><h1>Movimentações</h1><p>Receitas e despesas. Use os filtros para encontrar registros.</p></div><Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Nova movimentação</Button></div>
      <section className="panel" aria-label="Filtros">
        <div className="form-row">
          <TextField label="Pesquisar" type="search" placeholder="Descrição ou categoria" value={q} onChange={(e) => setQ(e.target.value)} />
          <SelectField label="Categoria" value={cat} onChange={(v) => { setCat(v); setLimit(50); }}><option value="">Todas</option>{all.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind === 'income' ? 'receita' : 'despesa'})</option>)}</SelectField>
          <TextField label="De" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><TextField label="Até" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <Segmented label="Tipo" value={kind} options={[{ value: 'all', label: 'Todas' }, { value: 'income', label: 'Receitas' }, { value: 'expense', label: 'Despesas' }]} onChange={(v) => { setKind(v); setLimit(50); }} />
          {filtered && <Button variant="ghost" onClick={clear}>Limpar filtros</Button>}
        </div>
      </section>
      {list.loading && !d ? <Loading /> : list.error || !d ? <ErrorState message={list.error ?? 'Erro'} onRetry={list.reload} /> : (
        <section className="panel" aria-live="polite">
          <div className="panel-head"><h2>{d.total} {d.total === 1 ? 'registro' : 'registros'}</h2><p className="small muted">Receitas <Money cents={d.sums.income_cents} tone="income" /> · Despesas <Money cents={d.sums.expense_cents} tone="expense" /></p></div>
          {d.items.length === 0 ? <div className="empty"><h3>{filtered ? 'Nada encontrado' : 'Nenhuma movimentação'}</h3><p>{filtered ? 'Nenhum registro corresponde aos filtros.' : 'Registre sua primeira receita ou despesa.'}</p>{filtered ? <Button onClick={clear}>Limpar filtros</Button> : <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Registrar</Button>}</div> : (
            <div className="table-wrap"><table className="res-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th className="r">Valor</th><th className="r">Ações</th></tr></thead><tbody>
              {d.items.map((t, i) => <TxRow key={t.id} t={t} i={i} onEdit={() => setEditing(t)} onRemove={() => setRemoving(t)} />)}
            </tbody></table></div>)}
          {d.items.length < d.total && <Button onClick={() => setLimit(limit + 50)}>Mostrar mais</Button>}
        </section>
      )}
      {editing && <FormModal title={editing === 'new' ? 'Nova movimentação' : 'Editar movimentação'} fields={fields} initial={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSave={save} />}
      {removing && <ConfirmDialog title="Excluir movimentação?" message={<>Você vai excluir {removing.kind === 'income' ? 'a receita' : 'a despesa'} de <Money cents={removing.amount_cents} /> em {fmtDate(removing.date)}. Esta ação não pode ser desfeita.</>} busy={busy} onConfirm={remove} onCancel={() => setRemoving(null)} />}
    </>
  );
}
