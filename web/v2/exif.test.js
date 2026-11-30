import test from 'node:test';
import assert from 'node:assert/strict';
import { exifTags, cameraSettings, readCameraSettings, settingsSummary } from './exif.js';

// Builds a minimal JPEG whose APP1 block holds IFD0 (make, model) and an Exif IFD.
function jpegWithExif(little) {
  const entries0 = [[0x010f, 2, 'NIKON CORPORATION'], [0x0110, 2, 'NIKON Z 6_2'], [0x8769, 4, 0]];
  const entries1 = [[0x829a, 5, [1, 250]], [0x829d, 5, [40, 10]], [0x8827, 3, 400], [0x9209, 3, 16],
    [0x920a, 5, [500, 10]], [0xa405, 3, 50], [0xa434, 2, 'NIKKOR Z 24-70mm f/4 S']];
  const tiff = new DataView(new ArrayBuffer(1024));
  const u16 = (at, v) => tiff.setUint16(at, v, little), u32 = (at, v) => tiff.setUint32(at, v, little);
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d); u16(2, 42); u32(4, 8);
  let data = 600;
  const writeIfd = (at, entries) => {
    u16(at, entries.length);
    entries.forEach(([tag, type, value], i) => {
      const entry = at + 2 + i * 12;
      u16(entry, tag); u16(entry + 2, type);
      if (type === 2) {
        const bytes = [...value].map(c => c.charCodeAt(0)).concat(0);
        u32(entry + 4, bytes.length);
        const target = bytes.length <= 4 ? entry + 8 : data;
        if (bytes.length > 4) { u32(entry + 8, data); data += bytes.length; }
        bytes.forEach((b, j) => tiff.setUint8(target + j, b));
      } else if (type === 5) {
        u32(entry + 4, 1); u32(entry + 8, data); u32(data, value[0]); u32(data + 4, value[1]); data += 8;
      } else {
        u32(entry + 4, 1);
        if (type === 3) u16(entry + 8, value); else u32(entry + 8, value);
      }
    });
    u32(at + 2 + entries.length * 12, 0);
  };
  const exifAt = 8 + 2 + entries0.length * 12 + 4;
  entries0[2][2] = exifAt;
  writeIfd(8, entries0);
  writeIfd(exifAt, entries1);
  const app1 = new Uint8Array(2 + 2 + 6 + 1024);
  const view = new DataView(app1.buffer);
  view.setUint16(0, 0xffe1); view.setUint16(2, 2 + 6 + 1024);
  [0x45, 0x78, 0x69, 0x66, 0, 0].forEach((b, i) => app1[4 + i] = b);
  app1.set(new Uint8Array(tiff.buffer), 10);
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, ...app1, 0xff, 0xd9]);
}

for (const little of [false, true]) {
  test(`reads Nikon-style camera settings (${little ? 'little' : 'big'}-endian)`, () => {
    const settings = cameraSettings(exifTags(jpegWithExif(little).buffer));
    assert.deepEqual(settings, {
      Camera: 'NIKON Z 6_2', Lens: 'NIKKOR Z 24-70mm f/4 S', 'Focal length': '50 mm',
      'Focal length (35 mm equivalent)': '50 mm', Aperture: 'f/4', 'Shutter speed': '1/250 s', ISO: '400', Flash: 'Did not fire',
    });
    assert.equal(settingsSummary(settings), '50 mm · f/4 · 1/250 s · ISO 400');
  });
}

test('files without EXIF, and non-JPEGs, give no settings', async () => {
  assert.deepEqual(exifTags(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer), {});
  assert.deepEqual(exifTags(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), {});
  assert.deepEqual(await readCameraSettings(new File([jpegWithExif(false)], 'a.png', { type: 'image/png' })), {});
  assert.equal((await readCameraSettings(new File([jpegWithExif(false)], 'a.jpg', { type: 'image/jpeg' }))).ISO, '400');
});

test('a truncated EXIF block never throws', async () => {
  const cut = jpegWithExif(true).slice(0, 60);
  assert.deepEqual(await readCameraSettings(new File([cut], 'cut.jpg', { type: 'image/jpeg' })), {});
});
