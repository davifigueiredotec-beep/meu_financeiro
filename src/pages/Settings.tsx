import { useState } from 'react';
import { del, errMsg, get, post, put, ApiError, type Prefs } from '../api';
import { Icon } from '../components/Icon';
import { Button, CodeSlots, ConfirmDialog, ErrorState, Loading, PasswordField, Segmented, TextField, useAsync, useToast } from '../components/ui';
import { go } from '../router';
import { useSession } from '../session';

const EVENT: Record<string, string> = { login: 'Login realizado', login_failed: 'Tentativa de login com senha errada', logout: 'Saída da conta', '2fa_enabled': 'Verificação em duas etapas ativada', '2fa_disabled': 'Verificação em duas etapas desativada', '2fa_failed': 'Código de duas etapas incorreto', password_changed: 'Senha alterada', password_reset: 'Senha redefinida', reset_requested: 'Redefinição de senha solicitada', sessions_revoked: 'Outras sessões encerradas', demo_loaded: 'Dados de demonstração carregados', csv_imported: 'CSV importado', backup_restored: 'Backup restaurado' };
const when = (s: string) => new Date(s.replace(' ', 'T') + 'Z').toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const device = (ua: string | null) => (ua ? (/Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador') + (/Windows/.test(ua) ? ' · Windows' : /Android/.test(ua) ? ' · Android' : /iPhone|iPad/.test(ua) ? ' · iOS' : /Mac/.test(ua) ? ' · macOS' : /Linux/.test(ua) ? ' · Linux' : '') : 'Dispositivo desconhecido');

export default function Settings() {
  const { user, refresh } = useSession();
  if (!user) return <></>;
  return (
    <>
      <div className="page-head"><div><h1>Configurações</h1><p>Preferências e segurança da conta de {user.email}.</p></div></div>
      <Profile /><Preferences /><Password /><TwoFactor onChanged={refresh} /><Sessions /><Activity /><DeleteAccount />
    </>
  );
}

function Profile() {
  const { user, setUser } = useSession(), toast = useToast();
  const [name, setName] = useState(user!.name), [email, setEmail] = useState(user!.email), [pw, setPw] = useState(''), [errs, setErrs] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  const changedEmail = email.trim().toLowerCase() !== user!.email;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); const er: Record<string, string> = {};
    if (!name.trim()) er.name = 'Informe seu nome.'; if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) er.email = 'Informe um e-mail válido.'; if (changedEmail && !pw) er.password = 'Informe sua senha atual para trocar o e-mail.';
    setErrs(er); if (Object.keys(er).length) return; setBusy(true);
    try { const r = await put<{ user: any }>('/profile', { name, email, password: pw || undefined }); setUser({ ...user!, ...r.user }); setPw(''); toast('success', 'Perfil atualizado.'); } catch (x) { if (x instanceof ApiError && x.fields) setErrs(x.fields); else toast('error', errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <section className="panel" aria-labelledby="h-prof"><h2 id="h-prof">Perfil</h2>
      <form className="form" onSubmit={submit} noValidate style={{ maxWidth: 420 }}>
        <TextField label="Nome" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errs.name} />
        <TextField label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={errs.email} />
        {changedEmail && <ConfirmField label="Senha atual (necessária para trocar o e-mail)" value={pw} onChange={setPw} error={errs.password} />}
        <div><Button type="submit" variant="primary" loading={busy}>Salvar perfil</Button></div>
      </form></section>
  );
}

function Preferences() {
  const { user, setPrefs } = useSession(), toast = useToast();
  const p = user!.prefs;
  const [cdi, setCdi] = useState(String(p.cdi_annual).replace('.', ',')), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async (patch: Partial<Prefs>, ok?: string) => {
    try { const r = await put<{ prefs: Prefs }>('/preferences', patch); setPrefs(r.prefs); if (ok) toast('success', ok); return true; } catch (e) { toast('error', errMsg(e)); return false; }
  };
  const saveCdi = async (e: React.FormEvent) => {
    e.preventDefault(); const n = Number(cdi.replace(',', '.')); if (!isFinite(n) || n < 0 || n > 50) { setErr('Use um valor entre 0 e 50.'); return; }
    setErr(''); setBusy(true); await save({ cdi_annual: n }, 'CDI atualizado.'); setBusy(false);
  };
  return (
    <section className="panel" aria-labelledby="h-pref"><h2 id="h-pref">Preferências</h2>
      <div className="grid grid-2">
        <div className="form"><div className="field"><span className="label" id="l-motion">Movimento da interface</span><Segmented label="Movimento da interface" value={p.motion} options={[{ value: 'system', label: 'Seguir o sistema' }, { value: 'reduce', label: 'Reduzir sempre' }]} onChange={(v) => save({ motion: v }, 'Preferência salva.')} /><span className="hint">O app já respeita a opção “reduzir movimento” do seu sistema operacional.</span></div>
          <div className="field"><span className="label">Privacidade</span><Segmented label="Valores na tela" value={p.hide_values ? 'hide' : 'show'} options={[{ value: 'show', label: 'Mostrar valores' }, { value: 'hide', label: 'Ocultar valores' }]} onChange={(v) => save({ hide_values: v === 'hide' }, v === 'hide' ? 'Valores ocultos.' : 'Valores visíveis.')} /></div></div>
        <form className="form" onSubmit={saveCdi} noValidate><TextField label="CDI anual estimado (%)" inputMode="decimal" value={cdi} onChange={(e) => setCdi(e.target.value)} error={err} hint="Usado só nas simulações das caixinhas. Consulte a taxa atual e informe aqui." /><div><Button type="submit" variant="primary" loading={busy}>Salvar CDI</Button></div></form>
      </div></section>
  );
}

function ConfirmField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  const { user } = useSession();
  return user?.has_password === false
    ? <TextField label="Digite seu e-mail atual para confirmar" type="email" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} error={error} />
    : <PasswordField label={label} autoComplete="current-password" value={value} onChange={(e) => onChange(e.target.value)} error={error} />;
}

function Password() {
  const toast = useToast(), { user } = useSession(), hasPw = user?.has_password !== false;
  const [cur, setCur] = useState(''), [next, setNext] = useState(''), [conf, setConf] = useState(''), [errs, setErrs] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); const er: Record<string, string> = {};
    if (hasPw && !cur) er.current = 'Informe a senha atual.'; if (next.length < 10 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) er.next = 'Use 10+ caracteres com letras e números.'; if (next !== conf) er.confirm = 'As senhas não coincidem.';
    setErrs(er); if (Object.keys(er).length) return; setBusy(true);
    try { await post('/auth/password', { current: cur, next }); toast('success', 'Senha alterada. Outras sessões foram encerradas.'); setCur(''); setNext(''); setConf(''); } catch (x) { if (x instanceof ApiError && x.fields) setErrs(x.fields); else toast('error', errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <section className="panel" aria-labelledby="h-pw"><h2 id="h-pw">{hasPw ? 'Alterar senha' : 'Definir uma senha'}</h2>
      <form className="form" onSubmit={submit} noValidate style={{ maxWidth: 420 }}>
        {hasPw && <PasswordField label="Senha atual" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} error={errs.current} />}
        <PasswordField label="Nova senha" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} error={errs.next} />
        <PasswordField label="Confirmar nova senha" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} error={errs.confirm} />
        <div><Button type="submit" variant="primary" loading={busy}>Alterar senha</Button></div>
      </form></section>
  );
}

function TwoFactor({ onChanged }: { onChanged: () => Promise<void> }) {
  const { user } = useSession(), toast = useToast();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null), [code, setCode] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [key, setKey] = useState(0), [disabling, setDisabling] = useState(false);
  const start = async () => { setBusy(true); try { setSetup(await post('/auth/2fa/setup')); } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); } };
  const act = async (path: string, body: object, ok: string) => {
    setBusy(true); setErr('');
    try { await post(path, body); toast('success', ok); setSetup(null); setDisabling(false); setCode(''); setPw(''); await onChanged(); } catch (e) { setErr(errMsg(e)); setKey((k) => k + 1); setCode(''); } finally { setBusy(false); }
  };
  return (
    <section className="panel" aria-labelledby="h-2fa"><div className="panel-head"><h2 id="h-2fa">Verificação em duas etapas</h2><span className={`badge ${user!.totp_enabled ? 'pos' : ''}`}>{user!.totp_enabled ? 'Ativa' : 'Desativada'}</span></div>
      {!user!.totp_enabled && !setup && <><p className="muted small">Exige um código de 6 dígitos de um app autenticador (Google Authenticator, Microsoft Authenticator, Authy…) além da senha.</p><div><Button variant="primary" icon="shield" loading={busy} onClick={start}>Configurar</Button></div></>}
      {setup && <div className="form" style={{ maxWidth: 460 }}>
        <p className="small">1. No app autenticador, adicione uma conta <strong>por chave</strong> e digite esta chave:</p>
        <p className="num" style={{ fontSize: 'var(--fs-lg)', letterSpacing: '0.08em', wordBreak: 'break-all', userSelect: 'all' }} aria-label={`Chave de configuração: ${setup.secret.split('').join(' ')}`}>{setup.secret.match(/.{1,4}/g)!.join(' ')}</p>
        <p className="small">2. Digite o código de 6 dígitos que o app mostrar:</p>
        <CodeSlots key={key} onChange={setCode} onComplete={(c) => act('/auth/2fa/enable', { code: c }, 'Verificação em duas etapas ativada.')} disabled={busy} error={!!err} />
        <div aria-live="assertive">{err && <p className="err" role="alert"><Icon name="alert" />{err}</p>}</div>
        <div className="actions"><Button variant="primary" loading={busy} onClick={() => act('/auth/2fa/enable', { code }, 'Verificação em duas etapas ativada.')}>Ativar</Button><Button variant="ghost" onClick={() => { setSetup(null); setErr(''); }}>Cancelar</Button></div></div>}
      {user!.totp_enabled && !disabling && <div><Button variant="danger" onClick={() => setDisabling(true)}>Desativar…</Button></div>}
      {disabling && <div className="form" style={{ maxWidth: 420 }}><ConfirmField label="Senha" value={pw} onChange={setPw} /><div className="field"><span className="label">Código atual</span><CodeSlots key={key} onChange={setCode} disabled={busy} error={!!err} /></div>
        <div aria-live="assertive">{err && <p className="err" role="alert"><Icon name="alert" />{err}</p>}</div>
        <div className="actions"><Button variant="danger" loading={busy} onClick={() => act('/auth/2fa/disable', { password: pw, code }, 'Verificação em duas etapas desativada.')}>Confirmar desativação</Button><Button variant="ghost" onClick={() => { setDisabling(false); setErr(''); }}>Cancelar</Button></div></div>}
    </section>
  );
}

function Sessions() {
  const toast = useToast();
  const s = useAsync(() => get<{ items: { id: string; created_at: string; last_seen: string; ip: string | null; ua: string | null; current: boolean }[] }>('/sessions'), []);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>, ok: string) => { setBusy(true); try { await fn(); toast('success', ok); s.reload(); } catch (e) { toast('error', errMsg(e)); } finally { setBusy(false); } };
  return (
    <section className="panel" aria-labelledby="h-ses"><div className="panel-head"><h2 id="h-ses">Sessões ativas</h2><Button variant="danger" size="sm" loading={busy} disabled={(s.data?.items.length ?? 0) < 2} onClick={() => run(() => post('/sessions/revoke-others'), 'Outras sessões encerradas.')}>Encerrar as outras sessões</Button></div>
      {s.loading && !s.data ? <Loading /> : s.error ? <ErrorState message={s.error} onRetry={s.reload} /> : <ul className="list">{s.data!.items.map((x) => (
        <li key={x.id}><div className="row"><span>{device(x.ua)} {x.current && <span className="badge gold">Esta sessão</span>}</span>{!x.current && <Button size="sm" disabled={busy} onClick={() => run(() => del(`/sessions/${x.id}`), 'Sessão encerrada.')}>Encerrar</Button>}</div><span className="xs">Último uso: {when(x.last_seen)} · IP {x.ip ?? '—'}</span></li>))}</ul>}
    </section>
  );
}

function Activity() {
  const a = useAsync(() => get<{ items: { kind: string; ip: string | null; created_at: string }[] }>('/security/events'), []);
  return (
    <section className="panel" aria-labelledby="h-act"><h2 id="h-act">Atividade de segurança</h2>
      {a.loading && !a.data ? <Loading /> : a.error ? <ErrorState message={a.error} onRetry={a.reload} /> : <ul className="list">{a.data!.items.map((e, i) => <li key={i} className="row"><span className="small">{EVENT[e.kind] ?? e.kind}</span><span className="xs">{when(e.created_at)}</span></li>)}</ul>}
    </section>
  );
}

function DeleteAccount() {
  const { setUser } = useSession(), toast = useToast();
  const [open, setOpen] = useState(false), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const run = async () => { if (!pw) { setErr('Preencha para confirmar.'); return; } setBusy(true); try { await del('/account', { password: pw }); setUser(null); go('/entrar'); toast('success', 'Conta excluída.'); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); } };
  return (
    <section className="panel" aria-labelledby="h-del"><h2 id="h-del">Excluir conta</h2><p className="muted small">Apaga sua conta e todos os seus dados. Faça um backup antes, se quiser guardar algo.</p>
      <div><Button variant="danger" icon="trash" onClick={() => setOpen(true)}>Excluir minha conta…</Button></div>
      {open && <ConfirmDialog title="Excluir conta permanentemente?" confirmLabel="Excluir tudo" busy={busy} onCancel={() => { setOpen(false); setPw(''); setErr(''); }} onConfirm={run}
        message={<div className="form"><p>Esta ação não pode ser desfeita. Confirme para continuar.</p><ConfirmField label="Senha" value={pw} onChange={setPw} error={err} /></div>} />}
    </section>
  );
}
