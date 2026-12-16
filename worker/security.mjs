/* Criptografia com WebCrypto (roda no Cloudflare Workers e no Node). */
const enc = new TextEncoder();
const subtle = globalThis.crypto.subtle;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const sha256 = async (s) => hex(await subtle.digest('SHA-256', enc.encode(s)));
export const token = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

const ITER = 100000; // limite do Workers para PBKDF2
async function pbkdf2(pw, salt, iter) {
  const key = await subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await pbkdf2(pw, salt, ITER))}`;
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
export async function verifyPassword(pw, stored) {
  try {
    const [algo, iter, s, h] = String(stored).split('$');
    if (algo !== 'pbkdf2') return false;
    const expected = unb64(h);
    return same(new Uint8Array(await pbkdf2(pw, unb64(s), Number(iter))), expected);
  } catch { return false; }
}
let dummy;
export const dummyHash = async () => (dummy ??= await hashPassword('senha-inexistente-para-igualar-tempo'));

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Use pelo menos 10 caracteres.';
  if (pw.length > 128) return 'Use no máximo 128 caracteres.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Combine letras e números.';
  return null;
}

/* ---- TOTP (RFC 6238), 6 dígitos, janela de 30 s ---- */
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function b32enc(buf) {
  let bits = '', out = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}
export function b32dec(s) {
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Uint8Array.from(out);
}
export const newTotpSecret = () => b32enc(crypto.getRandomValues(new Uint8Array(20)));
export async function totp(secret, t = Date.now(), step = 30) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, BigInt(Math.floor(t / 1000 / step)));
  const key = await subtle.importKey('raw', b32dec(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new Uint8Array(await subtle.sign('HMAC', key, buf));
  const o = h[19] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
}
export async function verifyTotp(secret, code, t = Date.now()) {
  if (!secret || !/^\d{6}$/.test(String(code))) return false;
  for (const d of [-1, 0, 1]) if ((await totp(secret, t + d * 30000)) === String(code)) return true;
  return false;
}

/* ---- JWT RS256 (usado no login com a Apple): confere assinatura pelas chaves públicas do emissor ---- */
const unb64url = (s) => unb64(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
const jsonPart = (s) => JSON.parse(new TextDecoder().decode(unb64url(s)));
export async function verifyJwtRS256(jwt, jwksUrl, fetchImpl = fetch) {
  const [h, p, sig] = String(jwt).split('.');
  if (!h || !p || !sig) throw new Error('jwt');
  const header = jsonPart(h);
  if (header.alg !== 'RS256') throw new Error('alg');
  const jwk = ((await (await fetchImpl(jwksUrl)).json()).keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('kid');
  const key = await subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(sig), enc.encode(`${h}.${p}`)))) throw new Error('assinatura');
  return jsonPart(p);
}
