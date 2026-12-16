import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon';
import { GlideSelect, optionsFromChildren, useSwipe } from './fx';

/* ---------- botões ---------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; loading?: boolean; icon?: IconName; size?: 'sm' | 'md' };
export function Button({ variant = 'secondary', loading, icon, size = 'md', children, className = '', disabled, ...rest }: BtnProps) {
  const v = variant === 'secondary' ? '' : `btn-${variant}`;
  return (
    <button type="button" {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={`btn ${v} ${size === 'sm' ? 'btn-sm' : ''} ${className}`}>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}
export function IconButton({ icon, label, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return <button type="button" {...rest} aria-label={label} title={label} className={`btn btn-ghost btn-icon ${rest.className ?? ''}`}><Icon name={icon} /></button>;
}

/* ---------- campos ---------- */
type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string };
export function TextField({ label, error, hint, id, ...rest }: FieldProps) {
  const auto = useId(), fid = id ?? auto;
  return (
    <div className="field">
      <label htmlFor={fid}>{label}</label>
      <input id={fid} className="input" aria-invalid={!!error || undefined} aria-describedby={error ? `${fid}-e` : hint ? `${fid}-h` : undefined} {...rest} />
      {error ? <FieldError id={`${fid}-e`}>{error}</FieldError> : hint ? <span id={`${fid}-h`} className="hint">{hint}</span> : null}
    </div>
  );
}
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return <p id={id} className="err" role="alert"><Icon name="alert" />{children}</p>;
}
export function PasswordField({ label, error, hint, ...rest }: FieldProps) {
  const [show, setShow] = useState(false), id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <input id={id} className="input" type={show ? 'text' : 'password'} aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined} {...rest} />
        <IconButton icon={show ? 'eyeOff' : 'eye'} label={show ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={show} onClick={() => setShow(!show)} />
      </div>
      {error ? <FieldError id={`${id}-e`}>{error}</FieldError> : hint ? <span id={`${id}-h`} className="hint">{hint}</span> : null}
    </div>
  );
}
export function SelectField({ label, error, id, children, value, onChange, disabled }: { label: string; error?: string; id?: string; children: ReactNode; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const auto = useId(), fid = id ?? auto;
  return (
    <div className="field">
      <span className="label" id={`${fid}-l`} onClick={() => document.getElementById(fid)?.focus()}>{label}</span>
      <GlideSelect id={fid} labelId={`${fid}-l`} value={value} options={optionsFromChildren(children)} onChange={onChange} error={!!error} disabled={disabled} describedBy={error ? `${fid}-e` : undefined} />
      {error && <FieldError id={`${fid}-e`}>{error}</FieldError>}
    </div>
  );
}

/* ---------- seleção segmentada (radiogroup com setas) ---------- */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => { const n = (i + options.length) % options.length; onChange(options[n].value); refs.current[n]?.focus(); };
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i + 1); } if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i - 1); } }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- código de 6 dígitos ---------- */
export function CodeSlots({ length = 6, onComplete, onChange, disabled, error, label = 'Código de verificação' }: { length?: number; onComplete?: (code: string) => void; onChange?: (code: string) => void; disabled?: boolean; error?: boolean; label?: string }) {
  const [vals, setVals] = useState<string[]>(Array(length).fill(''));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const commit = (next: string[]) => { setVals(next); const code = next.join(''); onChange?.(code); if (code.length === length && next.every(Boolean)) onComplete?.(code); };
  const fill = (start: number, digits: string) => {
    const next = [...vals]; let i = start;
    for (const d of digits) { if (i >= length) break; next[i++] = d; }
    commit(next); refs.current[Math.min(i, length - 1)]?.focus();
  };
  return (
    <div role="group" aria-label={label}>
      <div className="slots">
        {vals.map((v, i) => (
          <input key={i} ref={(el) => { refs.current[i] = el; }} className="input" inputMode="numeric" pattern="[0-9]*" maxLength={1} autoComplete={i === 0 ? 'one-time-code' : 'off'}
            value={v} disabled={disabled} aria-label={`Dígito ${i + 1} de ${length}`} aria-invalid={error || undefined}
            onFocus={(e) => e.target.select()}
            onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); if (d.length > 1) return fill(i, d); const next = [...vals]; next[i] = d; commit(next); if (d && i < length - 1) refs.current[i + 1]?.focus(); }}
            onPaste={(e) => { e.preventDefault(); const d = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length); if (d) fill(d.length >= length ? 0 : i, d); }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !vals[i] && i > 0) { e.preventDefault(); const next = [...vals]; next[i - 1] = ''; commit(next); refs.current[i - 1]?.focus(); }
              if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); refs.current[i - 1]?.focus(); }
              if (e.key === 'ArrowRight' && i < length - 1) { e.preventDefault(); refs.current[i + 1]?.focus(); }
            }} />
        ))}
      </div>
    </div>
  );
}

/* ---------- etapas ---------- */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="stepper" aria-label="Progresso">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined} data-state={i < current ? 'done' : undefined}>
          <span><span className="sr-only">{i < current ? 'Concluída: ' : i === current ? 'Etapa atual: ' : 'Próxima: '}</span>{i + 1}. {s}</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- diálogo ---------- */
export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), tid = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input,select,textarea,button:not([data-close])') ?? ref.current;
    first?.focus();
    return () => prev?.focus();
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    if (e.key === 'Tab' && ref.current) {
      const f = [...ref.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')];
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className="dialog" role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1} onKeyDown={onKey}>
        <div className="panel-head"><h2 id={tid}>{title}</h2><IconButton data-close icon="x" label="Fechar" onClick={onClose} /></div>
        {children}
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>
  );
}
export function ConfirmDialog({ title, message, confirmLabel = 'Excluir', onConfirm, onCancel, busy }: { title: string; message: ReactNode; confirmLabel?: string; onConfirm: () => void; onCancel: () => void; busy?: boolean }) {
  return (
    <Modal title={title} onClose={onCancel} footer={<><Button onClick={onCancel} disabled={busy}>Cancelar</Button><Button variant="danger" loading={busy} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <div className="muted">{message}</div>
    </Modal>
  );
}

/* ---------- avisos (toast) ---------- */
export type ToastAction = { label: string; onClick: () => void };
type Toast = { id: number; kind: 'success' | 'error'; text: string; action?: ToastAction };
const ToastCtx = createContext<(kind: Toast['kind'], text: string, action?: ToastAction) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
function ToastItem({ t, close }: { t: Toast; close: () => void }) {
  const sw = useSwipe(close, close); // deslizar para dispensar; o botão "Dispensar aviso" é a alternativa
  return (
    <div className={`toast ${t.kind}`} {...sw}>
      <Icon name={t.kind === 'error' ? 'alert' : 'check'} /><p>{t.text}</p>
      {t.action && <Button size="sm" icon="undo" onClick={() => { t.action!.onClick(); close(); }}>{t.action.label}</Button>}
      <IconButton icon="x" label="Dispensar aviso" onClick={close} />
    </div>
  );
}
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string, action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l.slice(-3), { id, kind, text, action }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === 'error' ? 8000 : action ? 9000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">{list.map((t) => <ToastItem key={t.id} t={t} close={() => setList((l) => l.filter((x) => x.id !== t.id))} />)}</div>
    </ToastCtx.Provider>
  );
}

/* ---------- diversos ---------- */
export const Loading = ({ text = 'Carregando…' }: { text?: string }) => (
  <div role="status" aria-busy="true" className="skeletons"><span className="sr-only">{text}</span>
    <div className="skeleton" style={{ height: 96 }} /><div className="skeleton" style={{ height: 180 }} /><div className="skeleton" style={{ height: 120 }} /></div>
);
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="notice danger" role="alert"><Icon name="alert" /><div><p>{message}</p>{onRetry && <Button size="sm" onClick={onRetry}>Tentar de novo</Button>}</div></div>;
}
export function Progress({ value, max, tone, label }: { value: number; max: number; tone?: 'over' | 'good'; label: string }) {
  const p = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return <div className={`bar ${tone ?? ''}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}><span style={{ width: `${p}%` }} /></div>;
}
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true; set((s) => ({ ...s, loading: true, error: undefined }));
    fn().then((data) => live && set({ data, loading: false }), (e) => live && set({ error: e?.message ?? 'Erro', loading: false }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}
