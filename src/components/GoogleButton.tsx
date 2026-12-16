import { useEffect, useRef, useState } from 'react';
import { errMsg, get, post, type User } from '../api';

export type LoginResult = { user?: User; needs_2fa?: boolean; challenge?: string };
declare global { interface Window { google?: any } }

let sdk: Promise<void> | null = null;
const loadSdk = () => (sdk ??= new Promise<void>((ok, fail) => {
  if (window.google?.accounts) return ok();
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => ok(); s.onerror = () => { sdk = null; fail(new Error('sdk')); };
  document.head.appendChild(s);
}));

/** Botões "Continuar com Google/Apple". Aparecem só se configurados no servidor. */
export function GoogleButton({ onResult, onError }: { onResult: (r: LoginResult) => void; onError: (m: string) => void }) {
  const box = useRef<HTMLDivElement>(null), cb = useRef({ onResult, onError });
  cb.current = { onResult, onError };
  const [clientId, setClientId] = useState<string | null>(null), [apple, setApple] = useState(false);
  useEffect(() => { let off = false; get<{ google_client_id: string | null; apple?: boolean }>('/config').then((c) => { if (!off) { setClientId(c.google_client_id); setApple(!!c.apple); } }).catch(() => {}); return () => { off = true; }; }, []);
  useEffect(() => {
    if (!clientId) return; let off = false;
    loadSdk().then(() => {
      if (off || !box.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId, ux_mode: 'popup', auto_select: false,
        callback: async (resp: { credential: string }) => { try { cb.current.onResult(await post<LoginResult>('/auth/google', { credential: resp.credential })); } catch (e) { cb.current.onError(errMsg(e)); } },
      });
      window.google.accounts.id.renderButton(box.current, { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', locale: 'pt-BR', width: Math.min(box.current.clientWidth || 320, 400) });
    }).catch(() => cb.current.onError('Não foi possível carregar o login do Google. Use e-mail e senha.'));
    return () => { off = true; };
  }, [clientId]);
  if (!clientId && !apple) return null;
  return <><div className="auth-sep" role="separator"><span>ou</span></div>
    {clientId && <div ref={box} className="google-btn" />}
    {apple && <a className="apple-btn" href="/api/auth/apple/start"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M16.37 12.62c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.73-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.1 8.79.73 1.06 1.6 2.25 2.74 2.21 1.1-.04 1.52-.71 2.85-.71s1.7.71 2.86.69c1.18-.02 1.93-1.08 2.65-2.15.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.5zM14.2 6.1c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.69-.92 2.68.97.08 1.96-.5 2.56-1.23z" /></svg>Continuar com a Apple</a>}</>;
}
