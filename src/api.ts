export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); }
}

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: { 'x-requested-with': 'fetch', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Não foi possível falar com o servidor. Confirme se ele está em execução e tente de novo.');
  }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('session-expired'));
    throw new ApiError(res.status, data?.error?.message ?? 'Algo deu errado. Tente novamente.', data?.error?.fields);
  }
  return data as T;
}
export const get = <T = any>(p: string) => api<T>('GET', p);
export const post = <T = any>(p: string, b: unknown = {}) => api<T>('POST', p, b);
export const put = <T = any>(p: string, b: unknown) => api<T>('PUT', p, b);
export const del = <T = any>(p: string, b: unknown = {}) => api<T>('DELETE', p, b);
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Erro inesperado.');

export type Prefs = { cdi_annual: number; motion: 'system' | 'reduce'; hide_values: boolean };
export type User = { id: number; email: string; name: string; totp_enabled: boolean; has_password: boolean; prefs: Prefs; created_at: string };
