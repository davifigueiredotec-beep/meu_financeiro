import { test } from 'node:test';
import assert from 'node:assert/strict';
import { totp, verifyTotp, hashPassword, verifyPassword, passwordProblem, b32enc } from '../worker/security.mjs';
import { parseCsv, parseMoneyToCents, parseDateFlexible, csvCell, toCsv } from '../worker/csv.mjs';
import { buildXlsx } from '../worker/xlsx.mjs';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('TOTP segue o vetor de teste da RFC 6238', async () => {
  const secret = b32enc(Buffer.from('12345678901234567890'));
  assert.equal(await totp(secret, 59000), '287082');
  assert.equal(await totp(secret, 1111111109000), '081804');
  assert.ok(await verifyTotp(secret, '287082', 59000 + 30000));
  assert.ok(!(await verifyTotp(secret, '000000', 59000)));
  assert.ok(!(await verifyTotp(secret, 'abcdef', 59000)));
});
test('hash de senha: verifica e rejeita', async () => {
  const h = await hashPassword('Segredo12345');
  assert.ok(await verifyPassword('Segredo12345', h)); assert.ok(!(await verifyPassword('segredo12345', h)));
  assert.ok(!(await verifyPassword('x', 'lixo')));
});
test('política de senha', () => {
  assert.ok(passwordProblem('curta1')); assert.ok(passwordProblem('somenteletras'));
  assert.equal(passwordProblem('Senha-Segura-123'), null);
});
test('CSV: aspas, delimitadores e valores em formato brasileiro', () => {
  assert.deepEqual(parseCsv('a;b\n"x;1";"y ""q"""\n'), [['a', 'b'], ['x;1', 'y "q"']]);
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
  assert.equal(parseMoneyToCents('R$ 1.234,56'), 123456);
  assert.equal(parseMoneyToCents('1,234.56'), 123456);
  assert.equal(parseMoneyToCents('-50'), -5000);
  assert.equal(parseMoneyToCents('abc'), null);
  assert.equal(parseDateFlexible('31/12/2025'), '2025-12-31');
  assert.equal(parseDateFlexible('2025-02-30'), null);
});
test('CSV: neutraliza injeção de fórmula', () => {
  assert.equal(csvCell('=SOMA(A1)'), "'=SOMA(A1)");
  assert.ok(toCsv([['a', '-1']]).includes("'-1"));
});
test('XLSX gerado é um zip válido com as planilhas', () => {
  const buf = Buffer.from(buildXlsx([{ name: 'Transações', rows: [['Data', 'Valor'], ['2025-01-01', 10.5], ['<&>', null]] }]));
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  const f = join(mkdtempSync(join(tmpdir(), 'x-')), 't.xlsx'); writeFileSync(f, buf);
  try { const out = execFileSync('unzip', ['-t', f], { encoding: 'utf8' }); assert.match(out, /No errors detected/); assert.match(out, /sheet1\.xml/); }
  catch (e) { if (e.code === 'ENOENT') return; throw e; }
});
