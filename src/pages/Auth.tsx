import { useEffect, useRef, useState } from 'react';
import { ApiError, errMsg, post, type User } from '../api';
import { Icon } from '../components/Icon';
import { Button, CodeSlots, PasswordField, Stepper, TextField, useToast } from '../components/ui';
import { go } from '../router';
import { MagicRings } from '../components/fx';
import { GoogleButton, type LoginResult } from '../components/GoogleButton';
import { useSession } from '../session';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function passwordProblem(pw: string) {
  if (pw.length < 10) return 'Use pelo menos 10 caracteres.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Combine letras e números.';
  return '';
}

function Shell({ title, subtitle, children, steps, step }: { title: string; subtitle?: string; children: React.ReactNode; steps?: string[]; step?: number }) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h.current?.focus(); }, [title, step]);
  return (
    <main className="auth" id="main">
      <MagicRings />
      <div className="auth-box">
        <a className="brand" href="#/entrar"><Icon name="shield" />Meu Financeiro</a>
        <div className="auth-card">
          {steps && <Stepper steps={steps} current={step ?? 0} />}
          <div><h1 ref={h} tabIndex={-1}>{title}</h1>{subtitle && <p className="muted" style={{ marginTop: 4 }}>{subtitle}</p>}</div>
          {children}
        </div>
        <p className="xs" style={{ textAlign: 'center' }}>Seus dados ficam na sua conta, protegidos. Nada é enviado a bancos.</p>
      </div>
    </main>
  );
}
const FormError = ({ msg }: { msg: string }) => (msg ? <div className="notice danger" role="alert"><Icon name="alert" /><p>{msg}</p></div> : null);

export function Login() {
  const { setUser, expired } = useSession();
  const hq = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const saved = (() => { try { return localStorage.getItem('mf:email') ?? ''; } catch { return ''; } })();
  const [email, setEmail] = useState(saved), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [keep, setKeep] = useState(true);
  const [errs, setErrs] = useState<Record<string, string>>({}), [formErr, setFormErr] = useState(hq.get('erro') === 'apple_email' ? 'A Apple não informou seu e-mail. Use outra forma de entrar.' : hq.get('erro') ? 'Não foi possível entrar com a Apple. Tente novamente.' : ''), [challenge, setChallenge] = useState(hq.get('challenge') ?? '');
  const done = (r: LoginResult, mail?: string) => {
    if (mail) { try { localStorage.setItem('mf:email', mail.trim().toLowerCase()); } catch { /* ignora */ } }
    if (r.needs_2fa) setChallenge(r.challenge!); else { setUser(r.user!); go('/'); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); const er: Record<string, string> = {};
    if (!EMAIL_RE.test(email.trim())) er.email = 'Informe um e-mail válido.';
    if (!password) er.password = 'Informe sua senha.';
    setErrs(er); setFormErr(''); if (Object.keys(er).length) return;
    setBusy(true);
    try {
      done(await post<LoginResult>('/auth/login', { email, password, remember: keep }), email);
    } catch (x) { setFormErr(errMsg(x)); } finally { setBusy(false); }
  };
  if (challenge) return <TwoFactor challenge={challenge} onBack={() => setChallenge('')} />;
  return (
    <Shell title="Entrar" subtitle="Acesse sua conta para ver suas finanças.">
      <form className="form" onSubmit={submit} noValidate>
        {expired && <div className="notice" role="status"><Icon name="lock" /><p>Sua sessão expirou ou foi encerrada em outro dispositivo. Entre novamente.</p></div>}
        <FormError msg={formErr} />
        <TextField label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={errs.email} />
        <PasswordField label="Senha" autoComplete="current-password" autoFocus={!!saved} value={password} onChange={(e) => setPassword(e.target.value)} error={errs.password} />
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /><span>Manter conectado neste dispositivo</span></label>
        <Button type="submit" variant="primary" loading={busy}>Entrar</Button>
      </form>
      <GoogleButton onResult={(r) => done(r)} onError={setFormErr} />
      <div className="auth-links"><a href="#/recuperar">Esqueci minha senha</a><a href="#/cadastro">Criar conta</a></div>
    </Shell>
  );
}

function TwoFactor({ challenge, onBack }: { challenge: string; onBack: () => void }) {
  const { setUser } = useSession();
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [code, setCode] = useState(''), [key, setKey] = useState(0);
  const verify = async (c: string) => {
    if (c.length !== 6) { setErr('Digite os 6 dígitos do código.'); return; }
    setBusy(true); setErr('');
    try { const r = await post<{ user: User }>('/auth/login/2fa', { challenge, code: c }); setUser(r.user); go('/'); }
    catch (x) { setErr(errMsg(x)); setKey((k) => k + 1); setCode(''); } finally { setBusy(false); }
  };
  return (
    <Shell title="Verificação em duas etapas" subtitle="Digite o código de 6 dígitos do seu app autenticador.">
      <div className="form">
        <CodeSlots key={key} onChange={setCode} onComplete={verify} disabled={busy} error={!!err} />
        <div aria-live="assertive">{err && <p className="err" role="alert"><Icon name="alert" />{err}</p>}</div>
        <Button variant="primary" loading={busy} onClick={() => verify(code)}>Verificar</Button>
        <Button variant="ghost" onClick={onBack}>Voltar ao login</Button>
      </div>
    </Shell>
  );
}

export function Register() {
  const { setUser } = useSession();
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [formErr, setFormErr] = useState('');
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [demo, setDemo] = useState(true);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const next = () => {
    const er: Record<string, string> = {};
    if (step === 0) { if (!name.trim()) er.name = 'Informe seu nome.'; if (!EMAIL_RE.test(email.trim())) er.email = 'Informe um e-mail válido.'; }
    if (step === 1) { const p = passwordProblem(pw); if (p) er.password = p; if (pw2 !== pw) er.confirm = 'As senhas não coincidem.'; }
    setErrs(er); if (!Object.keys(er).length) setStep(step + 1);
  };
  const submit = async () => {
    setBusy(true); setFormErr('');
    try { const r = await post<{ user: User }>('/auth/register', { name, email, password: pw, demo }); setUser(r.user); go('/'); }
    catch (x) { if (x instanceof ApiError && x.fields) { setErrs(x.fields); setStep(x.fields.password ? 1 : 0); } setFormErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Shell title={['Seus dados', 'Crie uma senha', 'Revise e conclua'][step]} subtitle={step === 1 ? 'Ela protege suas informações financeiras.' : undefined} steps={['Dados', 'Senha', 'Conclusão']} step={step}>
      <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); step < 2 ? next() : submit(); }}>
        <FormError msg={formErr} />
        {step === 0 && <><TextField label="Nome" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errs.name} />
          <TextField label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={errs.email} /></>}
        {step === 1 && <><PasswordField label="Senha" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} error={errs.password} hint="Mínimo de 10 caracteres, com letras e números." />
          <PasswordField label="Confirmar senha" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} error={errs.confirm} /></>}
        {step === 2 && <>
          <dl className="small" style={{ margin: 0, display: 'grid', gap: 6 }}><div className="row"><dt className="muted">Nome</dt><dd style={{ margin: 0 }}>{name}</dd></div><div className="row"><dt className="muted">E-mail</dt><dd style={{ margin: 0 }}>{email}</dd></div></dl>
          <label className="check"><input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} /><span>Carregar dados de demonstração para conhecer o app. Você pode removê-los quando quiser em Dados.</span></label></>}
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          {step > 0 ? <Button variant="ghost" onClick={() => { setStep(step - 1); setErrs({}); }}>Voltar</Button> : <span />}
          <Button type="submit" variant="primary" loading={busy}>{step < 2 ? 'Continuar' : 'Criar conta'}</Button>
        </div>
      </form>
      {step === 0 && <GoogleButton onResult={(r) => { if (r.user) { setUser(r.user); go('/'); } else setFormErr('Esta conta usa verificação em duas etapas. Entre pela tela de login.'); }} onError={setFormErr} />}
      <div className="auth-links"><span className="muted">Já tem conta?</span><a href="#/entrar">Entrar</a></div>
    </Shell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState<{ message: string; dev_link?: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!EMAIL_RE.test(email.trim())) { setErr('Informe um e-mail válido.'); return; }
    setBusy(true); setErr('');
    try { setDone(await post('/auth/forgot', { email })); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Shell title="Recuperar acesso" subtitle="Informe o e-mail da sua conta para receber o link de redefinição." steps={['Pedir link', 'Nova senha']} step={0}>
      {done ? (
        <div className="form" role="status">
          <div className="notice"><Icon name="check" /><p>{done.message}</p></div>
          {done.dev_link && <div className="notice"><Icon name="alert" /><div><p><strong>Modo local:</strong> não há envio de e-mail. Use este link para continuar:</p><p><a href={done.dev_link.replace(/^https?:\/\/[^/]+\/?/, '')}>Redefinir minha senha</a></p></div></div>}
          <a href="#/entrar">Voltar ao login</a>
        </div>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          <TextField label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={err} />
          <Button type="submit" variant="primary" loading={busy}>Enviar link</Button>
          <a href="#/entrar">Voltar ao login</a>
        </form>
      )}
    </Shell>
  );
}

export function Reset({ token }: { token: string }) {
  const toast = useToast();
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [errs, setErrs] = useState<Record<string, string>>({}), [formErr, setFormErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); const er: Record<string, string> = {}; const p = passwordProblem(pw);
    if (p) er.password = p; if (pw !== pw2) er.confirm = 'As senhas não coincidem.';
    setErrs(er); setFormErr(''); if (Object.keys(er).length) return;
    setBusy(true);
    try { await post('/auth/reset', { token, password: pw }); toast('success', 'Senha redefinida. Entre com a nova senha.'); go('/entrar'); }
    catch (x) { setFormErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Shell title="Defina uma nova senha" steps={['Pedir link', 'Nova senha']} step={1}>
      {!token ? <div className="notice danger" role="alert"><Icon name="alert" /><p>Link incompleto. <a href="#/recuperar">Peça um novo link</a>.</p></div> : (
        <form className="form" onSubmit={submit} noValidate>
          <FormError msg={formErr} />
          <PasswordField label="Nova senha" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} error={errs.password} hint="Mínimo de 10 caracteres, com letras e números." />
          <PasswordField label="Confirmar nova senha" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} error={errs.confirm} />
          <Button type="submit" variant="primary" loading={busy}>Redefinir senha</Button>
          <p className="xs">Por segurança, todas as sessões abertas serão encerradas.</p>
        </form>
      )}
    </Shell>
  );
}
