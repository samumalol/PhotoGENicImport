// Reads the coach's reply, including its scene estimates. src/analysis.js (v1) stays as
// the record; this adds the optional move and scene fields without changing it.
import { titles } from '../src/analysis.js';

export { titles };

const MOVES = new Set(['left', 'right', 'lower', 'raise', 'closer', 'back']);
const TILTS = new Set(['tilt_up', 'tilt_down']);
const SOURCES = { sun: 'Sun', sky: 'Sky light', window: 'Window light', lamp: 'Lamp', street_light: 'Street light', screen: 'Screen glow', flash: 'Flash', mixed: 'Mixed light' };
const FROM = {
  front: 'behind you', front_left: 'behind you, on your left', left: 'from your left',
  back_left: 'behind the subject, on your left', back: 'behind the subject',
  back_right: 'behind the subject, on your right', right: 'from your right',
  front_right: 'behind you, on your right', above: 'overhead',
};
const HEIGHTS = { ground: 'at ground level', low: 'held low', waist: 'at waist height', chest: 'at chest height', eye: 'at eye level', high: 'above eye level' };
// Subject tips, left/right as seen from the camera.
const FACE = {
  turn_left: 'turn their head to your left', turn_right: 'turn their head to your right',
  tilt_left: 'tilt their head to your left', tilt_right: 'tilt their head to your right',
  chin_up: 'lift their chin a little', chin_down: 'lower their chin a little',
};
const STEPS = { left: 'step to your left', right: 'step to your right', closer: 'step toward you', back: 'step back' };

const number = (value, low, high) => (typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high ? value : null);

export function readGuidance(text) {
  const value = JSON.parse(text);
  if (!value || typeof value !== 'object' || !Object.hasOwn(titles, value.direction) || typeof value.reason !== 'string' ||
      !value.reason.trim() || [...value.reason.trim()].length > 140) {
    throw new Error('The backend returned unsupported guidance.');
  }
  const move = value.move && typeof value.move === 'object' ? value.move : {};
  const scene = value.scene && typeof value.scene === 'object' ? value.scene : {};
  const subject = value.subject && typeof value.subject === 'object' ? value.subject : {};
  const say = typeof subject.say === 'string' && subject.say.trim() && [...subject.say.trim()].length <= 100 ? subject.say.trim() : null;
  return {
    subject: {
      face: Object.hasOwn(FACE, subject.face) ? subject.face : null,
      step: Object.hasOwn(STEPS, subject.step) ? subject.step : null,
      say,
    },
    direction: value.direction,
    reason: value.reason.trim(),
    distance: MOVES.has(value.direction) ? number(move.distance_m, 0.1, 10) : null,
    angle: TILTS.has(value.direction) ? number(move.angle_deg, 1, 60) : null,
    scene: {
      subjectDistance: number(scene.subject_distance_m, 0.2, 200),
      cameraHeight: Object.hasOwn(HEIGHTS, scene.camera_height) ? scene.camera_height : null,
      cameraPitch: number(scene.camera_pitch_deg, -90, 90),
      lights: (Array.isArray(scene.light) ? scene.light : [])
        .filter(light => light && Object.hasOwn(SOURCES, light.source) && Object.hasOwn(FROM, light.from))
        .slice(0, 2)
        .map(light => ({ source: light.source, from: light.from, role: light.role === 'fill' ? 'fill' : 'key' })),
    },
  };
}

export async function requestGuidance(payload, token, fetcher = fetch) {
  const response = await fetcher('/api/analyze', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(65000),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || `Analysis failed (${response.status}).`);
    error.safeToRetry = [400, 401, 413, 415].includes(response.status);
    throw error;
  }
  if (data.importID !== payload.importID) throw new Error('The response belongs to a different photograph.');
  return readGuidance(data.feedback);
}

// Estimates read as approximate on purpose: the coach saw one photo and measured nothing.
export function formatDistance(meters) {
  if (meters < 1) return `≈ ${Math.max(5, Math.round(meters * 20) * 5)} cm`;
  if (meters < 10) return `≈ ${Math.round(meters * 2) / 2} m`;
  return `≈ ${Math.round(meters)} m`;
}

export const formatAngle = degrees => `≈ ${Math.round(degrees)}°`;

export function moveAmount(guidance) {
  if (guidance.distance) return formatDistance(guidance.distance);
  if (guidance.angle) return formatAngle(guidance.angle);
  return null;
}

const SHORT_SOURCES = { sun: 'Sun', sky: 'Sky', window: 'Window', lamp: 'Lamp', street_light: 'Street light', screen: 'Screen', flash: 'Flash', mixed: 'Light' };
export const lightLabel = light => SHORT_SOURCES[light.source];
export const LIGHT_DIRECTIONS = FROM;

// What to tell the person in the photo: the coach's own words when it gave them,
// otherwise a plain sentence built from the head and step suggestions.
export function subjectTip(guidance) {
  const { face, step, say } = guidance.subject ?? {};
  const actions = [face && FACE[face], step && STEPS[step]].filter(Boolean);
  if (!say && !actions.length) return null;
  const described = actions.length ? `Ask them to ${actions.join(' and ')}.` : null;
  return { say, described };
}

export function sceneFacts(guidance) {
  const { lights = [], subjectDistance, cameraHeight, cameraPitch } = guidance.scene ?? {};
  const facts = lights.map(light => ({
    kind: 'light',
    text: `${SOURCES[light.source]} ${FROM[light.from]}${light.role === 'fill' ? ' (fill)' : ''}`,
  }));
  if (subjectDistance) facts.push({ kind: 'distance', text: `Subject ${formatDistance(subjectDistance)} away` });
  const camera = [];
  if (cameraHeight) camera.push(HEIGHTS[cameraHeight]);
  if (cameraPitch !== null && cameraPitch !== undefined) {
    camera.push(Math.abs(cameraPitch) <= 2 ? 'level' : `tilted ${formatAngle(Math.abs(cameraPitch))} ${cameraPitch > 0 ? 'up' : 'down'}`);
  }
  if (camera.length) facts.push({ kind: 'camera', text: `Camera ${camera.join(', ')}` });
  return facts;
}
