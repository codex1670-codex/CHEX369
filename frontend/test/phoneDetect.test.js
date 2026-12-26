import { describe, it, expect } from 'vitest';
import { phoneInCrosshair } from '../src/pages/phoneDetect.js';
const phone = (bbox, score = .8, cls = 'cell phone') => [{ class: cls, score, bbox }];
describe('phone in crosshair', () => {
  it('needs a confident phone over the centre', () => {
    expect(phoneInCrosshair(phone([600, 330, 80, 60]), 1280, 720)).toBe(true);
    expect(phoneInCrosshair(phone([50, 50, 80, 60]), 1280, 720)).toBe(false);
    expect(phoneInCrosshair(phone([600, 330, 80, 60], .2), 1280, 720)).toBe(false);
    expect(phoneInCrosshair(phone([600, 330, 80, 60], .9, 'cup'), 1280, 720)).toBe(false);
    expect(phoneInCrosshair([], 1280, 720)).toBe(false);
  });
});
