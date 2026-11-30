import { describe, it, expect } from 'vitest';
import { parseCommand } from '../src/owl/owlCommands.js';
describe('owl voice commands', () => {
  it('navigates', () => {
    expect(parseCommand('Open messages')).toEqual({ type: 'nav', route: 'messages' });
    expect(parseCommand('take me to reels please')).toEqual({ type: 'nav', route: 'reels' });
    expect(parseCommand('settings')).toEqual({ type: 'nav', route: 'settings' });
    expect(parseCommand('அறிவிப்பு திற')).toEqual({ type: 'nav', route: 'notifications' });
  });
  it('actions', () => {
    expect(parseCommand('what is on this screen?').type).toBe('screen');
    expect(parseCommand('bye bye').type).toBe('bye');
    expect(parseCommand('dance!').type).toBe('dance');
    expect(parseCommand('hello').type).toBe('hello');
    expect(parseCommand('reply in Tamil').lang).toBe('ta');
    expect(parseCommand('what can you do').type).toBe('tour');
  });
  it('leaves questions for the AI', () => {
    expect(parseCommand('why is the sky blue')).toBeNull();
    expect(parseCommand('how do I play chess with my friend tonight')).toBeNull();
  });
});
