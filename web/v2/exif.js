// Reads the camera settings a JPEG carries in its EXIF block, so the coach can judge
// distance and light. Only these tags are read: never GPS location or other personal data.
const IFD0 = { 0x010f: 'make', 0x0110: 'model', 0x8769: 'exifPointer' };
const EXIF_IFD = {
  0x829a: 'exposure', 0x829d: 'fNumber', 0x8827: 'iso', 0x9206: 'focusDistance', 0x9209: 'flash',
  0x920a: 'focalLength', 0xa405: 'focal35', 0xa434: 'lens',
};
const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function readTiff(view, start, end) {
  if (start + 8 > end) return {};
  const order = view.getUint16(start);
  if (order !== 0x4949 && order !== 0x4d4d) return {};
  const little = order === 0x4949;
  const u16 = at => view.getUint16(start + at, little);
  const u32 = at => view.getUint32(start + at, little);
  if (u16(2) !== 42) return {};
  const tags = {};

  function value(type, count, at) {
    if (type === 2) {
      let text = '';
      for (let i = 0; i < count; i++) {
        const code = view.getUint8(start + at + i);
        if (code === 0) break;
        text += String.fromCharCode(code);
      }
      return text.trim();
    }
    if (type === 3) return u16(at);
    if (type === 4) return u32(at);
    if (type === 9) return view.getInt32(start + at, little);
    if (type === 5 || type === 10) {
      const top = type === 5 ? u32(at) : view.getInt32(start + at, little);
      const bottom = type === 5 ? u32(at + 4) : view.getInt32(start + at + 4, little);
      return bottom ? top / bottom : null;
    }
    return null;
  }

  function readIfd(offset, wanted) {
    if (offset < 8 || start + offset + 2 > end) return;
    const count = u16(offset);
    for (let i = 0; i < count; i++) {
      const entry = offset + 2 + i * 12;
      if (start + entry + 12 > end) return;
      const name = wanted[u16(entry)];
      if (!name) continue;
      const type = u16(entry + 2), n = u32(entry + 4), bytes = (TYPE_SIZE[type] ?? 0) * n;
      const at = bytes <= 4 ? entry + 8 : u32(entry + 8);
      if (!bytes || start + at + bytes > end) continue;
      tags[name] = value(type, n, at);
    }
  }

  readIfd(u32(4), IFD0);
  if (tags.exifPointer) readIfd(tags.exifPointer, EXIF_IFD);
  return tags;
}

export function exifTags(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return {};
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset);
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break;
    const size = view.getUint16(offset + 2);
    if (marker === 0xffe1 && offset + 10 <= view.byteLength && view.getUint32(offset + 4) === 0x45786966 && view.getUint16(offset + 8) === 0) {
      return readTiff(view, offset + 10, Math.min(view.byteLength, offset + 2 + size));
    }
    offset += 2 + size;
  }
  return {};
}

const trimNumber = (n, digits = 1) => String(+n.toFixed(digits));

// The coach's metadata: short strings, at most 24 entries (the backend's limit).
export function cameraSettings(tags) {
  const settings = {};
  const make = tags.make || '', model = tags.model || '';
  const camera = model && make && model.toUpperCase().includes(make.split(' ')[0].toUpperCase()) ? model : `${make} ${model}`.trim();
  if (camera) settings.Camera = camera.slice(0, 120);
  if (tags.lens) settings.Lens = tags.lens.slice(0, 120);
  if (tags.focalLength > 0) settings['Focal length'] = `${trimNumber(tags.focalLength)} mm`;
  if (tags.focal35 > 0) settings['Focal length (35 mm equivalent)'] = `${tags.focal35} mm`;
  if (tags.fNumber > 0) settings.Aperture = `f/${trimNumber(tags.fNumber)}`;
  if (tags.exposure > 0) settings['Shutter speed'] = tags.exposure < 1 ? `1/${Math.round(1 / tags.exposure)} s` : `${trimNumber(tags.exposure)} s`;
  if (tags.iso > 0) settings.ISO = String(tags.iso);
  if (typeof tags.flash === 'number') settings.Flash = tags.flash & 1 ? 'Fired' : 'Did not fire';
  if (tags.focusDistance > 0 && tags.focusDistance < 1000) settings['Focus distance'] = `${trimNumber(tags.focusDistance)} m`;
  return settings;
}

export async function readCameraSettings(file) {
  if (file.type !== 'image/jpeg') return {};
  try {
    return cameraSettings(exifTags(await file.slice(0, 256 * 1024).arrayBuffer()));
  } catch {
    return {};
  }
}

// One readable line for the Last Shot sheet, e.g. "50 mm · f/4 · 1/250 s · ISO 400".
export function settingsSummary(settings) {
  return [settings['Focal length'], settings.Aperture, settings['Shutter speed'], settings.ISO && `ISO ${settings.ISO}`].filter(Boolean).join(' · ');
}
