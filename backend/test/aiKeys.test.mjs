import test from 'node:test';
import assert from 'node:assert/strict';
import { aiConfig } from '../src/codexai/config.js';

test('pasted AI keys are cleaned before use', () => {
  const c = aiConfig({ GROQ_API_KEY: ' "gsk_x"\n', CLOUDFLARE_ACCOUNT_ID: 'abc ', CLOUDFLARE_API_TOKEN: 'Bearer tok\r\n' });
  const all = JSON.stringify(c);
  for (const good of ['"gsk_x"', '"abc"', '"tok"']) assert.ok(all.includes(good), good);
});
