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

/** "Continuar com Google". Só aparece se o servidor tiver GOOGLE_CLIENT_ID configurado. */
export function GoogleButton({ onResult, onError }: { onResult: (r: LoginResult) => void; onError: (m: string) => void }) {
  const box = useRef<HTMLDivElement>(null), cb = useRef({ onResult, onError });
  cb.current = { onResult, onError };
  const [clientId, setClientId] = useState<string | null>(null);
  useEffect(() => { let off = false; get<{ google_client_id: string | null }>('/config').then((c) => { if (!off) setClientId(c.google_client_id); }).catch(() => {}); return () => { off = true; }; }, []);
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
  if (!clientId) return null;
  return <><div className="auth-sep" role="separator"><span>ou</span></div><div ref={box} className="google-btn" /></>;
}
