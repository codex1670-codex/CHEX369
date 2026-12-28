import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/codexai/router.js';

const engine = (text) => routeRequest({ text }).engine;

test('everyday picture requests reach Image AI', () => {
  for (const text of ['generate a picture of a dog', 'create dog pic', 'generate images of dogs', 'dog picture', 'i want a picture of a dog', 'oru dog photo venum', 'dog image create pannu']) {
    assert.equal(engine(text), 'image', text);
  }
});
test('talk about pictures does not', () => {
  for (const text of ['how do I change my profile picture', 'my picture', 'delete photo', 'explain this image format', 'hello']) assert.notEqual(engine(text), 'image', text);
});
