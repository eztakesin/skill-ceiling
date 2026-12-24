import { describe, expect, it } from 'vitest';
import { gaussian, hashString, mulberry32, range, shuffle } from '../src/core/rng.ts';

describe('seeded random tools', () => {
  it('gives the same sequence for the same seed and a different one for another seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const c = mulberry32(43);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    const seqC = Array.from({ length: 20 }, () => c());
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
  });

  it('stays inside [0, 1) and is roughly uniform', () => {
    const r = mulberry32(7);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 20000).toBeGreaterThan(0.48);
    expect(sum / 20000).toBeLessThan(0.52);
  });

  it('range() respects its bounds', () => {
    const r = mulberry32(1);
    for (let i = 0; i < 1000; i++) {
      const v = range(r, -3, 9);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThan(9);
    }
  });

  it('shuffle() returns a permutation and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = shuffle(mulberry32(5), input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(out.slice().sort((x, y) => x - y)).toEqual(input);
  });

  it('gaussian() has mean near 0 and spread near 1', () => {
    const r = mulberry32(99);
    const n = 20000;
    let sum = 0;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      const v = gaussian(r);
      sum += v;
      sq += v * v;
    }
    expect(Math.abs(sum / n)).toBeLessThan(0.03);
    expect(Math.sqrt(sq / n)).toBeGreaterThan(0.97);
    expect(Math.sqrt(sq / n)).toBeLessThan(1.03);
  });

  it('hashString() is stable and separates near-identical inputs', () => {
    expect(hashString('GDC|2027-3-15')).toBe(hashString('GDC|2027-3-15'));
    expect(hashString('GDC|2027-3-15')).not.toBe(hashString('GDC|2027-3-16'));
    expect(hashString('')).toBe(0x811c9dc5);
  });
});
