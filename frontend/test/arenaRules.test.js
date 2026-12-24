import { describe, it, expect } from 'vitest';
import { MATCH, zoneRadius, hit, inArena } from '../src/pages/arenaRules.js';
describe('arena rules', () => {
  it('shrinks the zone after 30 seconds', () => {
    expect(zoneRadius(0)).toBe(22);
    expect(zoneRadius(MATCH)).toBe(4);
  });
  it('takes shield before health and never goes below zero', () => {
    expect(hit({ shield: 5, health: 50 }, 10)).toEqual({ shield: 0, health: 45 });
    expect(hit({ shield: 0, health: 3 }, 10).health).toBe(0);
  });
  it('keeps players inside the map', () => expect(inArena(99)).toBe(24));
});
