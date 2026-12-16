import { maskMoney, parseBRL, brl, projectPiggy, centsToInput, fmtDate } from './format';

describe('format', () => {
  it('converte valores em reais para centavos', () => {
    expect(parseBRL('1.234,56')).toBe(123456); expect(parseBRL('R$ 50')).toBe(5000); expect(parseBRL('10,5')).toBe(1050);
    expect(parseBRL('1.000')).toBe(100000); expect(parseBRL('abc')).toBeNull(); expect(parseBRL('')).toBeNull();
  });
  it('formata moeda e data', () => { expect(brl(123456).replace(/\s/g, ' ')).toMatch(/R\$\s?1\.234,56/); expect(fmtDate('2025-03-09')).toBe('09/03/2025'); expect(centsToInput(1050)).toBe('10,50'); });
  it('projeta caixinha com juros compostos mensais e aportes', () => {
    const p = projectPiggy(100000, 0, 12, 100, 12);
    expect(p.final_cents).toBeGreaterThan(111900); expect(p.final_cents).toBeLessThan(112100);
    expect(projectPiggy(0, 10000, 0, 100, 6).final_cents).toBe(60000);
  });
  it('aplica máscara de moeda', () => { expect(maskMoney('1050')).toBe('10,50'); expect(maskMoney('5')).toBe('0,05'); expect(maskMoney('123456789')).toMatch(/^1\.234\.567,89$/); expect(maskMoney('abc')).toBe(''); });
});
