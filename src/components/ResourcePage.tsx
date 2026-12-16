import { useState, type ReactNode } from 'react';
import { del, get, post, put, errMsg, ApiError } from '../api';
import { centsToInput, maskMoney, parseBRL } from '../format';
import { useSwipe } from './fx';
import { Button, ConfirmDialog, ErrorState, IconButton, Loading, Modal, SelectField, TextField, useAsync, useToast } from './ui';
import { Icon } from './Icon';
import { Segmented } from './ui';

export type FieldDef = {
  name: string; label: string; type: 'text' | 'money' | 'date' | 'month' | 'select' | 'percent' | 'segment';
  required?: boolean; options?: (v: Record<string, string>) => { value: string; label: string }[]; hint?: string; def?: string; optionsKey?: string;
};
export type Col<T> = { label: string; render: (row: T) => ReactNode; right?: boolean };

export function useFormState(fields: FieldDef[], initial?: Record<string, any>) {
  const start: Record<string, string> = {};
  for (const f of fields) {
    const raw = initial?.[f.name];
    start[f.name] = raw == null ? f.def ?? '' : f.type === 'money' ? centsToInput(raw) : String(raw);
  }
  return useState(start);
}

/** Converte o formulário em payload da API e valida o que o navegador consegue validar. */
export function buildPayload(fields: FieldDef[], v: Record<string, string>) {
  const payload: Record<string, unknown> = {}, errors: Record<string, string> = {};
  for (const f of fields) {
    const s = (v[f.name] ?? '').trim();
    if (!s) { if (f.required) errors[f.name] = `${f.label}: campo obrigatório.`; else payload[f.name] = null; continue; }
    if (f.type === 'money') { const c = parseBRL(s); if (c == null) errors[f.name] = `${f.label}: informe um valor como 1.234,56.`; else payload[f.name] = c; }
    else if (f.type === 'percent') { const n = Number(s.replace(',', '.')); if (!isFinite(n)) errors[f.name] = `${f.label}: informe um número.`; else payload[f.name] = n; }
    else if (f.type === 'select' && /^\d+$/.test(s) && f.name.endsWith('_id')) payload[f.name] = Number(s);
    else payload[f.name] = s;
  }
  return { payload, errors };
}

export function FormModal({ title, fields, initial, onClose, onSave, extraOptions }: {
  title: string; fields: FieldDef[]; initial?: Record<string, any>; onClose: () => void; onSave: (payload: Record<string, unknown>) => Promise<void>; extraOptions?: Record<string, { value: string; label: string }[]>;
}) {
  const [v, setV] = useFormState(fields, initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false), [formErr, setFormErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { payload, errors: errs } = buildPayload(fields, v);
    setErrors(errs); setFormErr('');
    if (Object.keys(errs).length) return;
    setBusy(true);
    try { await onSave(payload); } catch (er) { if (er instanceof ApiError && er.fields) setErrors(er.fields); setFormErr(errMsg(er)); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        {formErr && <p className="err" role="alert"><Icon name="alert" />{formErr}</p>}
        {fields.map((f) => {
          const set = (val: string) => setV((s) => ({ ...s, [f.name]: val }));
          const err = errors[f.name];
          const opts = f.options ? f.options(v) : extraOptions?.[f.optionsKey ?? f.name] ?? [];
          if (f.type === 'segment') return <div className="field" key={f.name}><span className="label">{f.label}</span><Segmented label={f.label} value={v[f.name]} options={opts as any} onChange={(x) => { set(x); }} /></div>;
          if (f.type === 'select') return (
            <SelectField key={f.name} label={f.label + (f.required ? '' : ' (opcional)')} value={v[f.name]} error={err} onChange={set}>
              {!f.required && <option value="">Sem categoria</option>}{f.required && <option value="">Selecione…</option>}
              {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectField>
          );
          return (
            <TextField key={f.name} label={f.label + (f.required ? '' : ' (opcional)')} error={err} hint={f.hint} value={v[f.name]} onChange={(e) => set(f.type === 'money' ? maskMoney(e.target.value) : e.target.value)}
              type={f.type === 'date' ? 'date' : f.type === 'month' ? 'month' : 'text'} inputMode={f.type === 'money' || f.type === 'percent' ? 'decimal' : undefined}
              placeholder={f.type === 'money' ? '0,00' : undefined} required={f.required} />
          );
        })}
        <div className="dialog-foot"><Button onClick={onClose} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>Salvar</Button></div>
      </form>
    </Modal>
  );
}

export type Quick = { field: string; mode: 'add' | 'set'; label: string; modalTitle: string };
type Props<T extends { id: number }> = {
  title: string; intro?: ReactNode; endpoint: string; singular: string; fields: FieldDef[]; columns: Col<T>[]; emptyText: string; notice?: ReactNode; aside?: (items: T[]) => ReactNode;
  optionLoaders?: Record<string, () => Promise<{ value: string; label: string }[]>>;
  quick?: Quick; toolbar?: (api: { items: T[]; reload: () => void }) => ReactNode; filterItems?: (row: T) => boolean; formDefaults?: Record<string, string>;
};

function Row<T extends { id: number }>({ row, index, columns, singular, onEdit, onRemove, onQuick, quick }: { row: T; index: number; columns: Col<T>[]; singular: string; onEdit: () => void; onRemove: () => void; onQuick: () => void; quick?: Quick }) {
  const sw = useSwipe(onRemove, onEdit);
  return (
    <tr {...sw} className="swipe-row" style={{ '--i': index } as React.CSSProperties}>
      {columns.map((c) => <td key={c.label} data-label={c.label} className={c.right ? 'r' : ''}>{c.render(row)}</td>)}
      <td className="act">
        {quick && <Button size="sm" icon={quick.mode === 'add' ? 'plus' : 'edit'} onClick={onQuick} aria-label={`${quick.label}: ${(row as any).name ?? singular}`}>{quick.label}</Button>}
        <IconButton icon="edit" label={`Editar ${singular.toLowerCase()}`} onClick={onEdit} /><IconButton icon="trash" label={`Excluir ${singular.toLowerCase()}`} onClick={onRemove} />
      </td>
    </tr>
  );
}

function QuickModal({ title, label, onClose, onSave }: { title: string; label: string; onClose: () => void; onSave: (cents: number) => Promise<void> }) {
  const [v, setV] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); const c = parseBRL(v); if (c == null || c < 0) { setErr('Informe um valor como 1.234,56.'); return; }
    setBusy(true); try { await onSave(c); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <TextField label={label} inputMode="decimal" placeholder="0,00" value={v} error={err} onChange={(e) => setV(maskMoney(e.target.value))} />
        <div className="dialog-foot"><Button onClick={onClose} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>Salvar</Button></div>
      </form>
    </Modal>
  );
}

/** Página de listagem com criar/editar/excluir (com desfazer) para recursos simples. */
export function ResourcePage<T extends { id: number }>({ title, intro, endpoint, singular, fields, columns, emptyText, notice, aside, optionLoaders, quick, toolbar, filterItems, formDefaults }: Props<T>) {
  const toast = useToast();
  const list = useAsync(async () => {
    const [r, ...opts] = await Promise.all([get<{ items: T[] }>(endpoint), ...Object.values(optionLoaders ?? {}).map((f) => f())]);
    const keys = Object.keys(optionLoaders ?? {});
    return { items: r.items, options: Object.fromEntries(keys.map((k, i) => [k, opts[i]])) };
  }, [endpoint]);
  const [editing, setEditing] = useState<T | 'new' | null>(null), [removing, setRemoving] = useState<T | null>(null), [busy, setBusy] = useState(false), [quickRow, setQuickRow] = useState<T | null>(null);
  const save = async (payload: Record<string, unknown>) => {
    if (editing === 'new') await post(endpoint, payload); else await put(`${endpoint}/${(editing as T).id}`, payload);
    toast('success', editing === 'new' ? `${singular} criado.` : `${singular} atualizado.`); setEditing(null); list.reload();
  };
  const remove = async () => {
    if (!removing) return; setBusy(true); const row = removing as any;
    try {
      await del(`${endpoint}/${removing.id}`); setRemoving(null); list.reload();
      toast('success', `${singular} excluído.`, { label: 'Desfazer', onClick: async () => {
        const back: Record<string, unknown> = {}; for (const f of fields) if (row[f.name] != null) back[f.name] = row[f.name];
        try { await post(endpoint, back); toast('success', `${singular} restaurado.`); list.reload(); } catch (e) { toast('error', errMsg(e)); } } });
    } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); }
  };
  const applyQuick = async (cents: number) => {
    if (!quickRow || !quick) return; const cur = Number((quickRow as any)[quick.field] ?? 0);
    await put(`${endpoint}/${quickRow.id}`, { [quick.field]: quick.mode === 'add' ? cur + cents : cents });
    toast('success', quick.mode === 'add' ? 'Valor adicionado.' : 'Valor atualizado.'); setQuickRow(null); list.reload();
  };
  const all = list.data?.items ?? [], items = filterItems ? all.filter(filterItems) : all;
  return (
    <>
      <div className="page-head"><div><h1>{title}</h1>{intro && <p>{intro}</p>}</div><Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Novo</Button></div>
      {notice}
      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : (
        <>
          {aside?.(items)}{toolbar?.({ items: all, reload: list.reload })}
          <div className="panel">
            {items.length === 0 ? <div className="empty"><h3>Nada por aqui ainda</h3><p>{emptyText}</p><Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Criar {singular.toLowerCase()}</Button></div> : (
              <div className="table-wrap"><table className="res-table">
                <thead><tr>{columns.map((c) => <th key={c.label} className={c.right ? 'r' : ''}>{c.label}</th>)}<th className="r">Ações</th></tr></thead>
                <tbody>{items.map((row, i) => <Row key={row.id} row={row} index={i} columns={columns} singular={singular} quick={quick} onEdit={() => setEditing(row)} onRemove={() => setRemoving(row)} onQuick={() => setQuickRow(row)} />)}</tbody>
              </table></div>)}
            {items.length > 0 && <p className="xs sw-hint">No celular, deslize uma linha para a direita para editar ou para a esquerda para excluir. Os botões fazem o mesmo.</p>}
          </div>
        </>
      )}
      {editing && <FormModal title={editing === 'new' ? `Novo: ${singular.toLowerCase()}` : `Editar ${singular.toLowerCase()}`} fields={fields} initial={editing === 'new' ? formDefaults : (editing as any)} extraOptions={list.data?.options} onClose={() => setEditing(null)} onSave={save} />}
      {removing && <ConfirmDialog title={`Excluir ${singular.toLowerCase()}?`} message="Depois de excluir, você poderá desfazer por alguns segundos." busy={busy} onConfirm={remove} onCancel={() => setRemoving(null)} />}
      {quickRow && quick && <QuickModal title={quick.modalTitle} label={quick.label} onClose={() => setQuickRow(null)} onSave={applyQuick} />}
    </>
  );
}
