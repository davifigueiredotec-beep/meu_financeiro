import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');
if (!existsSync(resolve(root, '.dev.vars'))) console.warn('\n[AVISO] Falta o arquivo .dev.vars (copie de .dev.vars.example e preencha DATABASE_URL).\n');
mkdirSync(resolve(root, 'dist'), { recursive: true });
const run = (args) => spawn(process.execPath, args, { cwd: root, stdio: 'inherit' });
const api = run(['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', '3001', '--ip', '127.0.0.1']);
const web = run(['node_modules/vite/bin/vite.js']);
const stop = () => { api.kill(); web.kill(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
api.on('exit', (c) => { if (c) { console.error('\n[ERRO] A API encerrou. Veja a mensagem acima.'); web.kill(); process.exit(c); } });
web.on('exit', () => { api.kill(); process.exit(0); });
setTimeout(() => {
  const url = 'http://localhost:5173';
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
  else if (process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore' });
  else spawn('xdg-open', [url], { stdio: 'ignore' }).on('error', () => {});
}, 5000);
