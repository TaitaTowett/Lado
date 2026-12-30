import {
  calculateKesAmount,
  calculateKesFloorAmount,
  kenyaDate,
} from './pricing';

describe('domain quote pricing', () => {
  it('converts the provider charge plus the separate Lado fee and rounds up once', () => {
    const total = calculateKesAmount('10.00', '2.00', '130.400000');
    const provider = calculateKesFloorAmount('10.00', '130.400000');

    expect(total).toBe(1565);
    expect(provider).toBe(1304);
    expect(total - provider).toBe(261);
  });

  it('rounds a fractional shilling up to the payable whole shilling', () => {
    expect(calculateKesAmount('0.01', '2.00', '130.000000')).toBe(262);
  });

  it('uses the Kenya-local calendar date for the daily exchange rate', () => {
    expect(kenyaDate(new Date('2026-03-01T22:30:00.000Z'))).toBe('2026-03-02');
  });
});
