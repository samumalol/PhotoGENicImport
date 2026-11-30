export const titles = {
  left: 'Move a little left.', right: 'Move a little right.',
  lower: 'Lower the camera.', raise: 'Raise the camera.',
  closer: 'Move a little closer.', back: 'Take a step back.',
  tilt_up: 'Tilt slightly up.', tilt_down: 'Tilt slightly down.', hold: 'Keep this angle.',
};

export function parseFeedback(response, importID) {
  if (response.importID !== importID) throw new Error('The response belongs to a different photograph.');
  const feedback = JSON.parse(response.feedback);
  if (!Object.hasOwn(titles, feedback.direction) || typeof feedback.reason !== 'string' ||
      !feedback.reason.trim() || [...feedback.reason.trim()].length > 140) {
    throw new Error('The backend returned unsupported guidance.');
  }
  return { direction: feedback.direction, reason: feedback.reason.trim() };
}

export async function preparePhoto(file) {
  if (file.size > 40 * 1024 * 1024) throw new Error('Choose a photo smaller than 40 MB.');
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const importID = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpegBase64 = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
    if (jpegBase64.length * 0.75 > 4 * 1024 * 1024) throw new Error('The resized photo exceeds the backend limit.');
    return { importID, jpegBase64, metadata: {} };
  } finally { bitmap.close(); }
}

export async function submitPhoto(payload, token, fetcher = fetch) {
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
  return parseFeedback(data, payload.importID);
}
