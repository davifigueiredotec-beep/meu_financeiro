import { useEffect, useState } from 'react';

export function parseHash(hash: string) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, q = ''] = raw.split('?');
  return { path: path || '/', params: new URLSearchParams(q) };
}
export function useRoute() {
  const [r, setR] = useState(() => parseHash(location.hash));
  useEffect(() => { const f = () => setR(parseHash(location.hash)); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return r;
}
export const go = (path: string) => { location.hash = '#' + path; };
