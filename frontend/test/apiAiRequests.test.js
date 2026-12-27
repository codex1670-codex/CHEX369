import { describe, it, expect, vi, afterEach } from 'vitest';
import { api } from '../src/api.js';

// regression: uploads and AI chat threw "real is not defined" before sending anything
describe('upload and AI requests', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('sends an upload', async () => {
    const send = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
    vi.stubGlobal('fetch', send);
    await expect(api.aiUpload(new Blob(['x']))).resolves.toEqual({ ok: true });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('sends an AI chat message', async () => {
    const send = vi.fn(async () => new Response('', { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', send);
    await api.aiChat({ message: 'hello' }, () => {});
    expect(send).toHaveBeenCalledTimes(1);
  });
});
