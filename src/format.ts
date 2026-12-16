export const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "1.234,56" | "1234.56" | "R$ 50" -> centavos inteiros, ou null se inválido */
export function parseBRL(input: string): number | null {
  let s = input.trim().replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}
export const centsToInput = (c: number | null | undefined) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
export const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
export const monthLabel = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '');
};
export const todayISO = () => new Date().toISOString().slice(0, 10);
export const thisMonth = () => todayISO().slice(0, 7);
export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

/** Simulação de caixinha: rendimento = CDI anual × % do CDI, capitalização mensal. Não é saldo bancário. */
export function projectPiggy(balanceCents: number, monthlyCents: number, cdiAnualPct: number, cdiShare: number, months: number) {
  const annual = (cdiAnualPct / 100) * (cdiShare / 100);
  const r = Math.pow(1 + annual, 1 / 12) - 1;
  let bal = balanceCents, deposited = balanceCents;
  for (let i = 0; i < months; i++) { bal = bal * (1 + r) + monthlyCents; deposited += monthlyCents; }
  return { final_cents: Math.round(bal), deposited_cents: deposited, yield_cents: Math.round(bal - deposited) };
}

/** Máscara de moeda em tempo real: só dígitos, centavos à direita ("1050" -> "10,50"). */
export function maskMoney(input: string): string {
  const digits = input.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 14);
  if (!digits) return '';
  const n = Number(digits);
  return `${Math.floor(n / 100).toLocaleString('pt-BR')},${String(n % 100).padStart(2, '0')}`;
}
