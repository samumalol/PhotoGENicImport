import test from 'node:test';
import assert from 'node:assert/strict';
import { readGuidance, requestGuidance, sceneFacts, formatDistance, moveAmount, subjectTip } from './coach.js';

const reply = extra => JSON.stringify({ direction: 'lower', reason: 'More sky behind the car.', ...extra });

test('reads scene estimates and keeps only valid ones', () => {
  const guidance = readGuidance(reply({
    move: { distance_m: 0.3 },
    scene: { subject_distance_m: 3.3, camera_height: 'chest', camera_pitch_deg: -5,
      light: [{ source: 'sun', from: 'back_left', role: 'key' }, { source: 'laser', from: 'left' }, { source: 'window', from: 'right', role: 'fill' }] },
  }));
  assert.equal(guidance.distance, 0.3);
  assert.equal(guidance.angle, null);
  assert.deepEqual(guidance.scene.lights, [{ source: 'sun', from: 'back_left', role: 'key' }, { source: 'window', from: 'right', role: 'fill' }]);
  assert.deepEqual(sceneFacts(guidance).map(fact => fact.text), [
    'Sun behind the subject, on your left', 'Window light from your right (fill)', 'Subject ≈ 3.5 m away', 'Camera at chest height, tilted ≈ 5° down',
  ]);
});

test('older two-field replies still work, with no estimates drawn', () => {
  const guidance = readGuidance(reply({}));
  assert.equal(moveAmount(guidance), null);
  assert.deepEqual(sceneFacts(guidance), []);
});

test('a distance never attaches to hold, and tilt gets an angle', () => {
  assert.equal(readGuidance(JSON.stringify({ direction: 'hold', reason: 'Keep it.', move: { distance_m: 1 } })).distance, null);
  assert.equal(moveAmount(readGuidance(JSON.stringify({ direction: 'tilt_up', reason: 'Show the trees.', move: { angle_deg: 10 } }))), '≈ 10°');
});

test('subject tips: the coach’s words first, a plain description as backup', () => {
  const both = readGuidance(reply({ subject: { face: 'chin_down', step: 'closer', say: 'Lower your chin and step toward me.' } }));
  assert.deepEqual(subjectTip(both), { say: 'Lower your chin and step toward me.', described: 'Ask them to lower their chin a little and step toward you.' });
  const describedOnly = readGuidance(reply({ subject: { face: 'turn_left', step: 'upstairs', say: 'x'.repeat(101) } }));
  assert.deepEqual(subjectTip(describedOnly), { say: null, described: 'Ask them to turn their head to your left.' });
  assert.equal(subjectTip(readGuidance(reply({}))), null);
});

test('distances read as approximate', () => {
  assert.equal(formatDistance(0.32), '≈ 30 cm');
  assert.equal(formatDistance(1.26), '≈ 1.5 m');
  assert.equal(formatDistance(14.2), '≈ 14 m');
});

test('rejects unsupported guidance and other photographs', async () => {
  assert.throws(() => readGuidance('{"direction":"spin","reason":"Turn"}'));
  await assert.rejects(requestGuidance({ importID: 'a' }, 't', async () => ({ ok: true, json: async () => ({ importID: 'b', feedback: reply({}) }) })));
});
