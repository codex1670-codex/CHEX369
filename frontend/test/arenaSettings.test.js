import { describe, it, expect } from 'vitest';
import { autoQuality, readSettings, saveSettings } from '../src/pages/arenaSettings.js';
describe('arena settings', () => {
  it('picks low graphics for weak phones', () => {
    expect(autoQuality(2, 8)).toBe('low');
    expect(autoQuality(8, 8)).toBe('medium');
  });
  it('remembers choices and ignores a bad quality value', () => {
    saveSettings({ quality: 'high', tolerance: 'easy', sound: false });
    expect(readSettings()).toMatchObject({ quality: 'high', tolerance: 'easy', sound: false });
    saveSettings({ quality: 'ultra' });
    expect(['low', 'medium']).toContain(readSettings().quality);
  });
});
