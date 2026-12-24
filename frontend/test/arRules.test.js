import { describe, it, expect } from 'vitest';
import { START, applyCollect, drain, spendMedkit, finishHeal, outside } from '../src/pages/arRules.js';

describe('AR Survival rules', () => {
  it('collects items and caps meters at 100', () => {
    expect(applyCollect({ ...START, shield: 90 }, 'shield').shield).toBe(100);
    expect(applyCollect(START, 'supply')).toMatchObject({ medkits: 1, score: 20 });
  });
  it('drains shield before health', () => {
    expect(drain({ ...START, shield: 1 })).toMatchObject({ shield: 0, health: 70 });
    expect(drain(START).health).toBe(69);
  });
  it('spends a medkit only when it can help', () => {
    expect(spendMedkit(START)).toBe(START);
    expect(spendMedkit({ ...START, medkits: 1 }).medkits).toBe(0);
    expect(finishHeal({ ...START, health: 90 }).health).toBe(100);
  });
  it('does not heal or reward a downed player', () => {
    const down = { ...START, health: 0 };
    expect(finishHeal(down).health).toBe(0);
    expect(applyCollect(down, 'energy')).toBe(down);
  });
  it('detects leaving the play area, ignoring height', () => {
    expect(outside({ x: 0, z: 0 }, { x: 1, y: 9, z: 1 }, 1.5)).toBe(false);
    expect(outside({ x: 0, z: 0 }, { x: 2, z: 0 }, 1.5)).toBe(true);
  });
});

describe('AR energy', () => {
  it('spends and regenerates scan energy', async () => {
    const { spendScan, regen } = await import('../src/pages/arRules.js');
    expect(spendScan(START).energy).toBe(60);
    expect(spendScan({ ...START, energy: 39 }).energy).toBe(39);
    expect(regen({ ...START, energy: 99 }).energy).toBe(100);
  });
});
