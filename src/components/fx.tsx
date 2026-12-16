import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { Icon } from './Icon';

const calc = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) || document.documentElement.dataset.motion === 'reduce';
export function useReducedMotion() {
  const [r, setR] = useState(calc);
  useEffect(() => {
    const f = () => setR(calc());
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    mq?.addEventListener('change', f);
    const ob = new MutationObserver(f); ob.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    return () => { mq?.removeEventListener('change', f); ob.disconnect(); };
  }, []);
  return r;
}

/** Brilho de borda que acompanha o cursor. Desligado com movimento reduzido ou toque. */
export function useBorderGlow() {
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || calc()) return;
      const el = (e.target as Element | null)?.closest?.('.hero, .panel') as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    document.addEventListener('pointermove', move);
    return () => document.removeEventListener('pointermove', move);
  }, []);
}

/** Anéis dourados decorativos de fundo (pulsação lenta; estáticos com movimento reduzido). */
export function MagicRings() {
  return (
    <svg className="rings" viewBox="0 0 600 600" aria-hidden="true" focusable="false">
      {[90, 150, 210, 270].map((r, i) => <circle key={r} cx="300" cy="300" r={r} className="ring" style={{ animationDelay: `${i * 1.2}s`, opacity: 0.5 - i * 0.09 }} />)}
    </svg>
  );
}

/** Dica de ajuda acessível: aparece em hover/foco, some com Esc; liga-se ao gatilho por aria-describedby. */
export function Tooltip({ text, children }: { text: string; children: ReactElement<any> }) {
  const id = useId(), [open, setOpen] = useState(false);
  return (
    <span className="tip" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      {cloneElement(children, { 'aria-describedby': id })}
      <span id={id} role="tooltip" className="tip-body" data-open={open}>{text}</span>
    </span>
  );
}
export const HelpTip = ({ text, label = 'Ajuda' }: { text: string; label?: string }) => (
  <Tooltip text={text}><button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={label} style={{ width: 24, minHeight: 24 }}><Icon name="info" /></button></Tooltip>
);

/** Deslizar a linha (toque): esquerda = excluir, direita = editar. Sempre existe botão equivalente. */
export function useSwipe(onLeft?: () => void, onRight?: () => void) {
  const st = useRef<{ x: number; y: number } | null>(null), dx = useRef(0);
  return {
    onPointerDown(e: RPointerEvent<HTMLElement>) { if (e.pointerType !== 'touch' || calc()) return; st.current = { x: e.clientX, y: e.clientY }; dx.current = 0; (e.currentTarget as HTMLElement).style.transition = 'none'; },
    onPointerMove(e: RPointerEvent<HTMLElement>) {
      if (!st.current) return; const d = e.clientX - st.current.x;
      if (Math.abs(e.clientY - st.current.y) > 24 && Math.abs(d) < 12) { st.current = null; return; }
      dx.current = Math.max(-140, Math.min(140, d)); (e.currentTarget as HTMLElement).style.transform = `translateX(${dx.current}px)`;
    },
    onPointerUp(e: RPointerEvent<HTMLElement>) {
      if (!st.current) return; st.current = null; const el = e.currentTarget as HTMLElement;
      el.style.transition = 'transform 200ms'; el.style.transform = '';
      if (dx.current <= -90) onLeft?.(); else if (dx.current >= 90) onRight?.();
    },
    onPointerCancel(e: RPointerEvent<HTMLElement>) { st.current = null; const el = e.currentTarget as HTMLElement; el.style.transition = 'transform 200ms'; el.style.transform = ''; },
  };
}

/* ---------- seletor com lista (padrão combobox/listbox do WAI-ARIA) ---------- */
export type Opt = { value: string; label: string };
const text = (n: ReactNode): string => (Array.isArray(n) ? n.map(text).join('') : typeof n === 'string' || typeof n === 'number' ? String(n) : '');
export function optionsFromChildren(children: ReactNode): Opt[] {
  const out: Opt[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const p = c.props as any;
    if (c.type === 'option') out.push({ value: String(p.value ?? text(p.children)), label: text(p.children) });
    else if (p.children) out.push(...optionsFromChildren(p.children));
  });
  return out;
}
export function GlideSelect({ id, labelId, value, options, onChange, error, disabled, describedBy }: { id: string; labelId: string; value: string; options: Opt[]; onChange: (v: string) => void; error?: boolean; disabled?: boolean; describedBy?: string }) {
  const [open, setOpen] = useState(false), [active, setActive] = useState(0), root = useRef<HTMLDivElement>(null), type = useRef({ s: '', t: 0 });
  const sel = Math.max(0, options.findIndex((o) => o.value === value)), lid = `${id}-list`;
  useEffect(() => { if (!open) return; const f = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, [open]);
  useEffect(() => { if (open) document.getElementById(`${id}-o${active}`)?.scrollIntoView?.({ block: 'nearest' }); }, [active, open, id]);
  const show = () => { setActive(sel); setOpen(true); };
  const pick = (i: number) => { if (options[i]) onChange(options[i].value); setOpen(false); };
  const key = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); open ? setActive((a) => Math.min(options.length - 1, a + 1)) : show(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); open ? setActive((a) => Math.max(0, a - 1)) : show(); }
    else if (e.key === 'Home' && open) { e.preventDefault(); setActive(0); } else if (e.key === 'End' && open) { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open ? pick(active) : show(); }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
    else if (e.key === 'Tab' && open) setOpen(false);
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const now = Date.now(); type.current.s = now - type.current.t > 700 ? e.key.toLowerCase() : type.current.s + e.key.toLowerCase(); type.current.t = now;
      const i = options.findIndex((o) => o.label.toLowerCase().startsWith(type.current.s)); if (i >= 0) { if (!open) onChange(options[i].value); setActive(i); }
    }
  };
  return (
    <div className="glide" ref={root}>
      <button type="button" id={id} className="input glide-btn" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={lid} aria-labelledby={labelId} aria-describedby={describedBy}
        aria-activedescendant={open ? `${id}-o${active}` : undefined} aria-invalid={error || undefined} disabled={disabled} onClick={() => (open ? setOpen(false) : show())} onKeyDown={key}>
        <span>{options[sel]?.label ?? 'Selecione…'}</span><Icon name="chevron" />
      </button>
      {open && (
        <ul id={lid} role="listbox" aria-labelledby={labelId} className="glide-list" tabIndex={-1}>
          <li aria-hidden="true" className="glide-hl" style={{ transform: `translateY(${active * 38}px)` }} />
          {options.map((o, i) => <li key={o.value + i} id={`${id}-o${i}`} role="option" aria-selected={i === sel} className="glide-opt" data-active={i === active} onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)}>{o.label}{i === sel && <Icon name="check" />}</li>)}
        </ul>
      )}
    </div>
  );
}
