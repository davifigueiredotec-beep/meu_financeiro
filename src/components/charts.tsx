import { monthLabel, brl } from '../format';

type Datum = { month: string; income_cents: number; expense_cents: number };

/** Barras agrupadas: receitas (verde) × despesas (vermelho). Inclui tabela equivalente para leitores de tela. */
export function MonthlyBars({ data }: { data: Datum[] }) {
  const W = 620, H = 230, L = 8, B = 28, T = 10, h = H - B - T;
  const max = Math.max(1, ...data.flatMap((d) => [d.income_cents, d.expense_cents]));
  const slot = (W - L) / Math.max(1, data.length), bw = Math.min(26, slot / 3);
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Gráfico de receitas e despesas por mês. Os mesmos dados estão na tabela a seguir.">
        {[0, 0.5, 1].map((t) => <line key={t} x1={L} x2={W} y1={T + h - h * t} y2={T + h - h * t} stroke="#223863" strokeDasharray={t ? '3 4' : undefined} />)}
        {data.map((d, i) => {
          const x = L + slot * i + slot / 2, hi = (d.income_cents / max) * h, he = (d.expense_cents / max) * h;
          return (
            <g key={d.month}>
              <rect x={x - bw - 2} y={T + h - hi} width={bw} height={hi} rx="3" fill="#3fbf8a"><title>{`Receitas ${monthLabel(d.month)}: ${brl(d.income_cents)}`}</title></rect>
              <rect x={x + 2} y={T + h - he} width={bw} height={he} rx="3" fill="#f0707a"><title>{`Despesas ${monthLabel(d.month)}: ${brl(d.expense_cents)}`}</title></rect>
              <text x={x} y={H - 8} textAnchor="middle">{monthLabel(d.month)}</text>
            </g>
          );
        })}
      </svg>
      <div className="legend" aria-hidden="true"><span><i style={{ background: '#3fbf8a' }} />Receitas</span><span><i style={{ background: '#f0707a' }} />Despesas</span></div>
      <table className="sr-only"><caption>Receitas e despesas por mês</caption><thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.month}><td>{monthLabel(d.month)}</td><td>{brl(d.income_cents)}</td><td>{brl(d.expense_cents)}</td></tr>)}</tbody></table>
    </div>
  );
}

export function LineChart({ data }: { data: { month: string; balance_cents: number }[] }) {
  const W = 620, H = 200, L = 8, T = 14, B = 28, h = H - T - B;
  const vals = data.map((d) => d.balance_cents), min = Math.min(0, ...vals), max = Math.max(1, ...vals), span = max - min || 1;
  const x = (i: number) => L + ((W - L * 2) * i) / Math.max(1, data.length - 1), y = (v: number) => T + h - ((v - min) / span) * h;
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.balance_cents)}`).join(' ');
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Evolução do saldo acumulado nos últimos meses. Os valores estão na tabela a seguir.">
        {min < 0 && <line x1={L} x2={W} y1={y(0)} y2={y(0)} stroke="#2f4c85" strokeDasharray="3 4" />}
        <path d={`${path} L${x(data.length - 1)},${T + h} L${x(0)},${T + h} Z`} fill="rgba(201,162,75,0.10)" />
        <path d={path} fill="none" stroke="#c9a24b" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => <g key={d.month}><circle cx={x(i)} cy={y(d.balance_cents)} r="3.5" fill="#0a1428" stroke="#c9a24b" strokeWidth="2"><title>{`${monthLabel(d.month)}: ${brl(d.balance_cents)}`}</title></circle><text x={x(i)} y={H - 8} textAnchor="middle">{monthLabel(d.month)}</text></g>)}
      </svg>
      <table className="sr-only"><caption>Saldo acumulado por mês</caption><thead><tr><th>Mês</th><th>Saldo</th></tr></thead><tbody>{data.map((d) => <tr key={d.month}><td>{monthLabel(d.month)}</td><td>{brl(d.balance_cents)}</td></tr>)}</tbody></table>
    </div>
  );
}

export const DONUT_COLORS = ['#c9a24b', '#5f7fb8', '#e2c887', '#3d5a94', '#a8812f', '#8aa6d6', '#2f4c85', '#d9b86a'];
export function Donut({ items }: { items: { name: string; total_cents: number }[] }) {
  const total = items.reduce((a, i) => a + i.total_cents, 0) || 1, R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label="Distribuição por categoria. Os valores estão na lista ao lado.">
        <circle cx="70" cy="70" r={R} fill="none" stroke="#0a1428" strokeWidth="18" />
        {items.map((it, i) => { const len = (it.total_cents / total) * C, el = <circle key={it.name} cx="70" cy="70" r={R} fill="none" stroke={DONUT_COLORS[i % DONUT_COLORS.length]} strokeWidth="18" strokeDasharray={`${Math.max(0, len - 1)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)"><title>{`${it.name}: ${brl(it.total_cents)}`}</title></circle>; acc += len; return el; })}
      </svg>
      <ul className="legend-list">{items.map((it, i) => <li key={it.name}><i style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} aria-hidden="true" />{it.name} <span className="xs">{Math.round((it.total_cents / total) * 100)}%</span></li>)}</ul>
    </div>
  );
}

export function InvestBars({ items }: { items: { name: string; invested_cents: number; current_cents: number }[] }) {
  const max = Math.max(1, ...items.flatMap((i) => [i.invested_cents, i.current_cents]));
  return (
    <ul className="list" aria-label="Aplicado e valor atual por investimento">
      {items.map((i) => (
        <li key={i.name + i.invested_cents}><span className="small">{i.name}</span>
          <div className="bar" role="img" aria-label={`${i.name}: aplicado ${brl(i.invested_cents)}`}><span style={{ width: `${(i.invested_cents / max) * 100}%`, background: 'var(--neutral-bar)' }} /></div>
          <div className={`bar ${i.current_cents >= i.invested_cents ? 'good' : 'over'}`} role="img" aria-label={`${i.name}: atual ${brl(i.current_cents)}`}><span style={{ width: `${(i.current_cents / max) * 100}%` }} /></div>
        </li>))}
      <li className="legend" aria-hidden="true"><span><i style={{ background: 'var(--neutral-bar)' }} />Aplicado</span><span><i style={{ background: 'var(--positive)' }} />Atual (ganho)</span><span><i style={{ background: 'var(--negative)' }} />Atual (perda)</span></li>
    </ul>
  );
}
