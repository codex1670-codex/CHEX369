import { describe, it, expect } from 'vitest';
import { phones } from '../src/pages/phoneDetect.js';
describe('phone detection filter', () => {
  it('keeps only confident phones', () => {
    const list = [{ class: 'cell phone', score: .8 }, { class: 'cell phone', score: .2 }, { class: 'cup', score: .9 }];
    expect(phones(list)).toEqual([list[0]]);
  });
});
