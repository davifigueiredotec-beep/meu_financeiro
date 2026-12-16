/* ---- JWT RS256 (login com a Apple) ---- */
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
