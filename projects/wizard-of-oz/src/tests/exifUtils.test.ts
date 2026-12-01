// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseExifDateFromBuffer } from '../lib/exifUtils';

/**
 * Helper to build a minimal valid JPEG containing an APP1 EXIF segment
 * with optional IFD0 DateTime and ExifIFD DateTimeOriginal.
 */
function buildSyntheticExifJpeg(opts: {
  littleEndian?: boolean;
  dateTime?: string;
  dateTimeOriginal?: string;
}): ArrayBuffer {
  const le = opts.littleEndian ?? true;
  const buf = new ArrayBuffer(512);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // JPEG SOI
  view.setUint16(0, 0xffd8, false);
  // APP1 marker
  view.setUint16(2, 0xffe1, false);
  // APP1 length (includes the 2 length bytes)
  const app1Length = 400;
  view.setUint16(4, app1Length, false);

  // "Exif\0\0"
  bytes.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);

  const tiffStart = 12;
  // Byte order: "II" (little-endian) or "MM" (big-endian)
  bytes.set(le ? [0x49, 0x49] : [0x4d, 0x4d], tiffStart);
  // TIFF magic 42
  view.setUint16(tiffStart + 2, 42, le);
  // Offset to IFD0 = 8
  view.setUint32(tiffStart + 4, 8, le);

  const ifd0Offset = tiffStart + 8;
  const entries: Array<{ tag: number; type: number; count: number; value: number }> = [];
  let nextDataRel = 120; // relative to tiffStart

  const writeAscii = (str: string): { relOffset: number; count: number } => {
    const relOffset = nextDataRel;
    for (let i = 0; i < str.length; i++) {
      bytes[tiffStart + relOffset + i] = str.charCodeAt(i);
    }
    bytes[tiffStart + relOffset + str.length] = 0;
    const count = str.length + 1;
    nextDataRel += count + (count % 2);
    return { relOffset, count };
  };

  if (opts.dateTime) {
    const { relOffset, count } = writeAscii(opts.dateTime);
    entries.push({ tag: 0x0132, type: 2, count, value: relOffset });
  }

  const exifIfdRel = 220;
  if (opts.dateTimeOriginal) {
    entries.push({ tag: 0x8769, type: 4, count: 1, value: exifIfdRel });
  }

  view.setUint16(ifd0Offset, entries.length, le);
  entries.forEach((e, idx) => {
    const pos = ifd0Offset + 2 + idx * 12;
    view.setUint16(pos, e.tag, le);
    view.setUint16(pos + 2, e.type, le);
    view.setUint32(pos + 4, e.count, le);
    view.setUint32(pos + 8, e.value, le);
  });

  if (opts.dateTimeOriginal) {
    const exifPos = tiffStart + exifIfdRel;
    const { relOffset, count } = writeAscii(opts.dateTimeOriginal);
    view.setUint16(exifPos, 1, le);
    view.setUint16(exifPos + 2, 0x9003, le);
    view.setUint16(exifPos + 4, 2, le);
    view.setUint32(exifPos + 6, count, le);
    view.setUint32(exifPos + 10, relOffset, le);
  }

  return buf;
}

describe('parseExifDateFromBuffer', () => {
  it('extracts DateTimeOriginal from little-endian EXIF JPEG', () => {
    const buf = buildSyntheticExifJpeg({
      littleEndian: true,
      dateTimeOriginal: '2025:08:19 14:22:05',
    });
    expect(parseExifDateFromBuffer(buf)).toBe('2025-08-19');
  });

  it('extracts DateTimeOriginal from big-endian EXIF JPEG', () => {
    const buf = buildSyntheticExifJpeg({
      littleEndian: false,
      dateTimeOriginal: '2026:02:14 09:00:00',
    });
    expect(parseExifDateFromBuffer(buf)).toBe('2026-02-14');
  });

  it('prefers DateTimeOriginal over IFD0 DateTime', () => {
    const buf = buildSyntheticExifJpeg({
      littleEndian: true,
      dateTime: '2026:11:01 10:00:00',
      dateTimeOriginal: '2025:05:03 08:15:00',
    });
    expect(parseExifDateFromBuffer(buf)).toBe('2025-05-03');
  });

  it('falls back to IFD0 DateTime when ExifIFD is absent', () => {
    const buf = buildSyntheticExifJpeg({
      littleEndian: true,
      dateTime: '2025:12:25 07:30:00',
    });
    expect(parseExifDateFromBuffer(buf)).toBe('2025-12-25');
  });

  it('returns null for non-JPEG or corrupt buffers without throwing', () => {
    expect(parseExifDateFromBuffer(new ArrayBuffer(0))).toBeNull();
    expect(parseExifDateFromBuffer(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull();
  });

  it('rejects impossible calendar dates', () => {
    const buf = buildSyntheticExifJpeg({
      littleEndian: true,
      dateTimeOriginal: '2025:02:30 12:00:00',
    });
    expect(parseExifDateFromBuffer(buf)).toBeNull();
  });
});
