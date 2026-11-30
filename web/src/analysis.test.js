import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeedback, submitPhoto, titles } from './analysis.js';

test('all supported directions parse; unrelated or malformed replies fail', () => {
  for (const direction of Object.keys(titles)) {
    assert.equal(parseFeedback({ importID: 'id', feedback: JSON.stringify({ direction, reason: 'Clear the background.' }) }, 'id').direction, direction);
  }
  assert.throws(() => parseFeedback({ importID: 'other' }, 'id'));
  assert.throws(() => parseFeedback({ importID: 'id', feedback: '{"direction":"spin","reason":"Turn"}' }, 'id'));
});
test('submits existing API envelope with app token and returns real guidance', async () => {
  const payload = { importID: 'abc', jpegBase64: 'jpeg', metadata: {} };
  const result = await submitPhoto(payload, 'test-token', async (url, options) => {
    assert.equal(url, '/api/analyze');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.deepEqual(JSON.parse(options.body), payload);
    return { ok: true, json: async () => ({ importID: 'abc', feedback: '{"direction":"right","reason":"Separate the subject from the tree."}' }) };
  });
  assert.equal(result.direction, 'right');
});
test('authentication failures permit correction; uncertain outcomes do not retry', async () => {
  for (const status of [401, 409, 502]) {
    let calls = 0;
    await assert.rejects(submitPhoto({}, 'token', async () => {
      calls++;
      return { ok: false, status, json: async () => ({ error: 'Request failed' }) };
    }), error => error.safeToRetry === (status === 401));
    assert.equal(calls, 1);
  }
});
