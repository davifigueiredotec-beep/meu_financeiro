import { useEffect, useState } from 'react';
import { Icon, type IconName } from './components/Icon';
import { Button, IconButton, Loading, ToastProvider } from './components/ui';
import { Forgot, Login, Register, Reset } from './pages/Auth';
import Assistant from './pages/Assistant';
import Dashboard from './pages/Dashboard';
import Data from './pages/Data';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import Transactions from './pages/Transactions';
import { Budgets, Categories, Goals, Investments, Piggybanks } from './pages/Resources';
import { go, useRoute } from './router';
import { useBorderGlow } from './components/fx';
import { SessionProvider, useSession } from './session';

const NAV: { path: string; label: string; icon: IconName; el: () => JSX.Element }[] = [
  { path: '/', label: 'Painel', icon: 'home', el: Dashboard }, { path: '/movimentacoes', label: 'Movimentações', icon: 'swap', el: Transactions },
  { path: '/categorias', label: 'Categorias', icon: 'tag', el: Categories }, { path: '/orcamentos', label: 'Orçamentos', icon: 'wallet', el: Budgets },
  { path: '/metas', label: 'Metas', icon: 'target', el: Goals }, { path: '/investimentos', label: 'Investimentos', icon: 'trend', el: Investments },
  { path: '/caixinhas', label: 'Caixinhas', icon: 'piggy', el: Piggybanks }, { path: '/relatorios', label: 'Relatórios', icon: 'chart', el: Reports },
  { path: '/dados', label: 'Dados', icon: 'data', el: Data }, { path: '/assistente', label: 'Assistente', icon: 'chat', el: Assistant },
  { path: '/configuracoes', label: 'Configurações', icon: 'settings', el: Settings },
];
const GROUPS: { title?: string; paths: string[] }[] = [
  { paths: ['/', '/movimentacoes'] },
  { title: 'Planejamento', paths: ['/orcamentos', '/metas', '/investimentos', '/caixinhas'] },
  { title: 'Análise', paths: ['/relatorios', '/assistente'] },
  { title: 'Conta', paths: ['/categorias', '/dados', '/configuracoes'] },
];
const PUBLIC = ['/entrar', '/cadastro', '/recuperar', '/redefinir'];

function NotFound() {
  return <div className="panel"><div className="empty"><h1>Página não encontrada</h1><p>O endereço não existe neste aplicativo.</p><Button variant="primary" icon="home" onClick={() => go('/')}>Voltar ao painel</Button></div></div>;
}

function Shell() {
  useBorderGlow();
  const { user, ready, logout } = useSession();
  const { path, params } = useRoute();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }, [path]);
  useEffect(() => { if (ready && !user && !PUBLIC.includes(path)) go('/entrar'); if (ready && user && PUBLIC.includes(path)) go('/'); }, [ready, user, path]);
  if (!ready) return <Loading text="Carregando…" />;
  if (!user) {
    if (path === '/cadastro') return <Register />;
    if (path === '/recuperar') return <Forgot />;
    if (path === '/redefinir') return <Reset token={params.get('token') ?? ''} />;
    return <Login />;
  }
  const found = NAV.find((n) => n.path === path), cur = found ?? NAV[0];
  const Page = found ? found.el : NotFound;
  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Ir para o conteúdo</a>
      <div className="topbar"><a className="brand" href="#/"><Icon name="shield" />Meu Financeiro</a><IconButton icon={open ? 'x' : 'menu'} label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)} /></div>
      <aside className={`side ${open ? 'open' : ''}`} id="menu">
        <a className="brand" href="#/"><Icon name="shield" />Meu Financeiro</a>
        <nav className="nav" aria-label="Principal">{GROUPS.map((g) => <div className="nav-group" key={g.title ?? 'main'}>{g.title && <p className="nav-title">{g.title}</p>}{g.paths.map((p) => NAV.find((n) => n.path === p)!).map((n) => <a key={n.path} href={'#' + n.path} aria-current={found && n.path === cur.path ? 'page' : undefined}><Icon name={n.icon} />{n.label}</a>)}</div>)}</nav>
        <div className="side-foot"><p className="xs">{user.name}<br />{user.email}</p><Button icon="logout" onClick={logout}>Sair</Button></div>
      </aside>
      <main className="main" id="main" tabIndex={-1}><Page /></main>
      <nav className="bottom-nav" aria-label="Atalhos">
        {NAV.filter((n) => ['/', '/movimentacoes', '/assistente'].includes(n.path)).map((n) => <a key={n.path} href={'#' + n.path} aria-current={found && n.path === cur.path ? 'page' : undefined}><Icon name={n.icon} /><span>{n.label}</span></a>)}
        <button type="button" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}><Icon name="menu" /><span>Menu</span></button>
      </nav>
    </div>
  );
}

export default function App() { return <ToastProvider><SessionProvider><Shell /></SessionProvider></ToastProvider>; }
