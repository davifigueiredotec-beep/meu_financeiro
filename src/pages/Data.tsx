import { useRef, useState } from 'react';
import { del, errMsg, post, get } from '../api';
import { Icon } from '../components/Icon';
import { Button, ConfirmDialog, Modal, useToast } from '../components/ui';
import { brl, fmtDate } from '../format';

type Preview = { total: number; valid: number; errors: { line: number; message: string }[]; sample: { date: string; kind: string; amount_cents: number; category: string; description: string }[] };
const MAX = 5 * 1024 * 1024;

async function readFile(f: File) {
  if (f.size > MAX) throw new Error('O arquivo passa do limite de 5 MB.');
  return f.text();
}

export default function Data() {
  const toast = useToast();
  const csvRef = useRef<HTMLInputElement>(null), bkRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState<{ text: string; name: string; preview: Preview } | null>(null);
  const [backup, setBackup] = useState<{ obj: any; name: string; counts: string } | null>(null);
  const [busy, setBusy] = useState(false), [confirmDemo, setConfirmDemo] = useState(false);

  const pickCsv = async (f?: File) => {
    if (!f) return; setBusy(true);
    try { const text = await readFile(f); setCsv({ text, name: f.name, preview: await post<Preview>('/import/csv', { csv: text }) }); } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); if (csvRef.current) csvRef.current.value = ''; }
  };
  const doImport = async () => {
    if (!csv) return; setBusy(true);
    try { const r = await post<{ imported: number; skipped: number }>('/import/csv', { csv: csv.text, commit: true }); toast('success', `${r.imported} movimentações importadas${r.skipped ? `; ${r.skipped} linhas ignoradas` : ''}.`); setCsv(null); } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); }
  };
  const pickBackup = async (f?: File) => {
    if (!f) return;
    try {
      const obj = JSON.parse(await readFile(f)); if (obj?.app !== 'meu-financeiro-web') throw new Error('Este arquivo não é um backup do Meu Financeiro.');
      const d = obj.data ?? {}; setBackup({ obj, name: f.name, counts: `${d.transactions?.length ?? 0} movimentações, ${d.categories?.length ?? 0} categorias, ${d.budgets?.length ?? 0} orçamentos, ${d.goals?.length ?? 0} metas, ${d.investments?.length ?? 0} investimentos e ${d.piggybanks?.length ?? 0} caixinhas` });
    } catch (e) { toast('error', e instanceof SyntaxError ? 'O arquivo não é um JSON válido.' : errMsg(e)); } finally { if (bkRef.current) bkRef.current.value = ''; }
  };
  const doRestore = async () => {
    if (!backup) return; setBusy(true);
    try { await post('/restore', { backup: backup.obj }); toast('success', 'Backup restaurado.'); setBackup(null); } catch (e) { toast('error', errMsg(e)); setBackup(null); } finally { setBusy(false); }
  };
  const removeDemo = async () => { setBusy(true); try { const r = await del<{ removed: number }>('/demo'); toast('success', r.removed ? `Dados de demonstração removidos (${r.removed} registros).` : 'Não havia dados de demonstração.'); setConfirmDemo(false); } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); } };

  return (
    <>
      <div className="page-head"><div><h1>Dados</h1><p>Exporte, importe e faça backup das suas informações. Tudo é processado neste computador.</p></div></div>
      <div className="grid grid-2">
        <section className="panel" aria-labelledby="h-exp"><h2 id="h-exp">Exportar</h2><p className="muted small">Baixe suas movimentações em planilha ou o conjunto completo em Excel.</p>
          <div className="actions"><a className="btn" href="/api/export/csv" download><Icon name="data" />CSV (movimentações)</a><a className="btn" href="/api/export/xlsx" download><Icon name="data" />Excel (tudo)</a></div></section>
        <section className="panel" aria-labelledby="h-bk"><h2 id="h-bk">Backup em JSON</h2><p className="muted small">O backup guarda todos os seus registros. Restaurar <strong>substitui</strong> os dados atuais.</p>
          <div className="actions"><a className="btn" href="/api/export/backup" download><Icon name="data" />Baixar backup</a>
            <Button icon="upload" onClick={() => bkRef.current?.click()}>Restaurar backup…</Button><input ref={bkRef} type="file" accept="application/json,.json" hidden aria-label="Selecionar arquivo de backup JSON" onChange={(e) => pickBackup(e.target.files?.[0])} /></div></section>
      </div>
      <section className="panel" aria-labelledby="h-imp"><h2 id="h-imp">Importar CSV</h2>
        <p className="muted small">Colunas aceitas: <code>data</code>, <code>tipo</code> (receita/despesa), <code>valor</code>, <code>categoria</code>, <code>descricao</code>. Sem a coluna de tipo, valores negativos viram despesas. Datas em AAAA-MM-DD ou DD/MM/AAAA. Você vê uma prévia antes de gravar.</p>
        <div className="actions"><Button icon="upload" loading={busy && !csv} onClick={() => csvRef.current?.click()}>Escolher arquivo CSV…</Button><input ref={csvRef} type="file" accept=".csv,text/csv" hidden aria-label="Selecionar arquivo CSV" onChange={(e) => pickCsv(e.target.files?.[0])} /></div></section>
      <section className="panel" aria-labelledby="h-demo"><h2 id="h-demo">Dados de demonstração</h2><p className="muted small">Remove somente os registros de exemplo. Seus próprios registros não são afetados.</p>
        <div className="actions"><Button variant="danger" icon="trash" onClick={() => setConfirmDemo(true)}>Remover demonstração</Button></div></section>

      {csv && <Modal title="Prévia da importação" onClose={() => setCsv(null)} footer={<><Button onClick={() => setCsv(null)} disabled={busy}>Cancelar</Button><Button variant="primary" loading={busy} disabled={csv.preview.valid === 0} onClick={doImport}>Importar {csv.preview.valid}</Button></>}>
        <p className="small"><strong>{csv.name}</strong>: {csv.preview.valid} de {csv.preview.total} linhas válidas.</p>
        {csv.preview.sample.length > 0 && <div className="table-wrap"><table><thead><tr><th>Data</th><th>Tipo</th><th className="r">Valor</th><th>Categoria</th></tr></thead><tbody>{csv.preview.sample.map((s, i) => <tr key={i}><td>{fmtDate(s.date)}</td><td>{s.kind === 'income' ? 'Receita' : 'Despesa'}</td><td className="r">{brl(s.amount_cents)}</td><td>{s.category || '—'}</td></tr>)}</tbody></table></div>}
        {csv.preview.errors.length > 0 && <div className="notice danger" role="alert"><Icon name="alert" /><div><p>{csv.preview.errors.length} {csv.preview.errors.length === 1 ? 'linha será ignorada' : 'linhas serão ignoradas'}:</p><ul className="small">{csv.preview.errors.slice(0, 8).map((e) => <li key={e.line}>Linha {e.line}: {e.message}</li>)}</ul></div></div>}
      </Modal>}
      {backup && <ConfirmDialog title="Restaurar backup?" confirmLabel="Substituir meus dados" busy={busy} onCancel={() => setBackup(null)} onConfirm={doRestore} message={<>O arquivo <strong>{backup.name}</strong> contém {backup.counts}. Todos os dados atuais serão substituídos. Se algo estiver inválido, nada é alterado.</>} />}
      {confirmDemo && <ConfirmDialog title="Remover dados de demonstração?" confirmLabel="Remover" busy={busy} onCancel={() => setConfirmDemo(false)} onConfirm={removeDemo} message="Os registros de exemplo serão excluídos. Os que você criou permanecem." />}
    </>
  );
}
