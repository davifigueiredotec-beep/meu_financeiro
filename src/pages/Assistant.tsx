import { useEffect, useRef, useState } from 'react';
import { errMsg, post } from '../api';
import { Icon } from '../components/Icon';
import { Button, TextField } from '../components/ui';

type Msg = { role: 'user' | 'bot'; text: string; note?: string };
const SUGGESTIONS = ['Qual é o meu saldo?', 'Quanto gastei neste mês?', 'Onde posso economizar?', 'Como estão meus orçamentos?', 'Como estão minhas metas?'];

export default function Assistant() {
  const [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);
  const ask = async (q: string) => {
    q = q.trim(); if (!q || busy) return;
    if (q.length > 1000) { setErr('Use no máximo 1.000 caracteres.'); return; }
    setErr(''); setMsgs((m) => [...m, { role: 'user', text: q }]); setText(''); setBusy(true);
    try {
      const r = await post<{ answer: string; mode: 'ai' | 'basic'; provider?: string; notice?: string }>('/assistant', { message: q });
      setMsgs((m) => [...m, { role: 'bot', text: r.answer, note: r.mode === 'ai' ? undefined : r.notice }]);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="page-head"><div><h1>Assistente financeiro</h1><p>Pergunte sobre seus registros. Ele interpreta seus dados, mas não movimenta dinheiro, não acessa bancos e não substitui orientação profissional.</p></div></div>
      <section className="panel" aria-label="Conversa">
        <div className="notice"><Icon name="shield" /><p>Para responder, é enviado ao provedor de IA (se configurado no servidor) apenas um resumo de totais e categorias da sua conta, sem descrições das movimentações.</p></div>
        <div className="chat" role="log" aria-live="polite" aria-label="Mensagens">
          {msgs.length === 0 && <p className="muted">Escolha uma sugestão ou escreva sua pergunta.</p>}
          {msgs.map((m, i) => <div key={i} className={`msg ${m.role}`}><span className="sr-only">{m.role === 'user' ? 'Você: ' : 'Assistente: '}</span>{m.text}{m.note && <p className="xs" style={{ marginTop: 6 }}>{m.note}</p>}</div>)}
          {busy && <div className="msg bot" role="status"><span className="spinner" aria-hidden="true" /> <span className="sr-only">O assistente está pensando…</span></div>}
          <div ref={end} />
        </div>
        <div className="chips" aria-label="Sugestões">{SUGGESTIONS.map((s) => <button key={s} type="button" className="chip" disabled={busy} onClick={() => ask(s)}>{s}</button>)}</div>
        <form className="form" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <TextField label="Sua pergunta" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} error={err} placeholder="Ex.: Em qual categoria gastei mais?" />
          <div className="actions"><Button type="submit" variant="primary" icon="send" loading={busy} disabled={!text.trim()}>Enviar</Button><Button icon="trash" disabled={busy || msgs.length === 0} onClick={() => { setMsgs([]); setErr(''); }}>Limpar conversa</Button></div>
        </form>
      </section>
    </>
  );
}
