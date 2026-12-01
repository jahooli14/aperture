/**
 * Lightweight, zero-dependency JPEG EXIF date extractor.
 * Parses APP1 (0xFFE1) "Exif\0\0" TIFF IFD0 -> ExifIFD (0x8769) ->
 * DateTimeOriginal (0x9003) / DateTimeDigitized (0x9004) / IFD0 DateTime (0x0132).
 */

const TAG_DATE_TIME = 0x0132;
const TAG_EXIF_IFD_POINTER = 0x8769;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_DATE_TIME_DIGITIZED = 0x9004;

// Only read the first 512 KB of a File — EXIF APP1 is always near the start.
const MAX_HEADER_READ_BYTES = 512 * 1024;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const maxYear = new Date().getFullYear() + 1;
  if (year < 1990 || year > maxYear) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;

  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function normalizeExifDateString(raw: string | null): string | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{4})[:-](\d{2})[:-](\d{2})/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;

  return `${match[1]}-${match[2]}-${match[3]}`;
}

function readAsciiTagValue(
  view: DataView,
  tiffStart: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): string | null {
  if (count <= 0) return null;
  const maxLen = Math.min(count, 64);

  let strOffset: number;
  if (count <= 4) {
    strOffset = entryOffset + 8;
  } else {
    if (entryOffset + 12 > view.byteLength) return null;
    const relOffset = view.getUint32(entryOffset + 8, littleEndian);
    strOffset = tiffStart + relOffset;
  }

  if (strOffset < 0 || strOffset + maxLen > view.byteLength) return null;

  let out = '';
  for (let i = 0; i < maxLen; i++) {
    const code = view.getUint8(strOffset + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function parseIfd(
  view: DataView,
  tiffStart: number,
  ifdRelOffset: number,
  littleEndian: boolean
): {
  exifIfdOffset: number | null;
  dateTime: string | null;
  dateTimeOriginal: string | null;
  dateTimeDigitized: string | null;
} {
  const result = {
    exifIfdOffset: null as number | null,
    dateTime: null as string | null,
    dateTimeOriginal: null as string | null,
    dateTimeDigitized: null as string | null,
  };

  const ifdStart = tiffStart + ifdRelOffset;
  if (ifdStart < tiffStart || ifdStart + 2 > view.byteLength) return result;

  const entryCount = view.getUint16(ifdStart, littleEndian);
  const entriesStart = ifdStart + 2;

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = entriesStart + i * 12;
    if (entryOffset + 12 > view.byteLength) break;

    const tag = view.getUint16(entryOffset, littleEndian);
    const type = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);

    if (tag === TAG_EXIF_IFD_POINTER && (type === 4 || type === 3) && count === 1) {
      result.exifIfdOffset =
        type === 4
          ? view.getUint32(entryOffset + 8, littleEndian)
          : view.getUint16(entryOffset + 8, littleEndian);
    } else if (type === 2) {
      // TIFF ASCII type = 2
      if (tag === TAG_DATE_TIME_ORIGINAL) {
        result.dateTimeOriginal = readAsciiTagValue(view, tiffStart, entryOffset, count, littleEndian);
      } else if (tag === TAG_DATE_TIME_DIGITIZED) {
        result.dateTimeDigitized = readAsciiTagValue(view, tiffStart, entryOffset, count, littleEndian);
      } else if (tag === TAG_DATE_TIME) {
        result.dateTime = readAsciiTagValue(view, tiffStart, entryOffset, count, littleEndian);
      }
    }
  }

  return result;
}

function parseApp1Exif(view: DataView, payloadStart: number, payloadLength: number): string | null {
  // Needs at least 6 bytes ("Exif\0\0") + 8 bytes TIFF header
  if (payloadLength < 14 || payloadStart + payloadLength > view.byteLength) return null;

  // Verify "Exif\0\0"
  if (
    view.getUint8(payloadStart) !== 0x45 ||     // 'E'
    view.getUint8(payloadStart + 1) !== 0x78 || // 'x'
    view.getUint8(payloadStart + 2) !== 0x69 || // 'i'
    view.getUint8(payloadStart + 3) !== 0x66 || // 'f'
    view.getUint8(payloadStart + 4) !== 0x00 ||
    view.getUint8(payloadStart + 5) !== 0x00
  ) {
    return null;
  }

  const tiffStart = payloadStart + 6;
  const byteOrder = view.getUint16(tiffStart, false);
  let littleEndian: boolean;
  if (byteOrder === 0x4949) {
    littleEndian = true; // 'II' Intel
  } else if (byteOrder === 0x4d4d) {
    littleEndian = false; // 'MM' Motorola
  } else {
    return null;
  }

  // TIFF magic number must be 42 (0x002A)
  if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return null;

  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0 = parseIfd(view, tiffStart, ifd0Offset, littleEndian);

  if (ifd0.exifIfdOffset !== null) {
    const exifIfd = parseIfd(view, tiffStart, ifd0.exifIfdOffset, littleEndian);
    const original = normalizeExifDateString(exifIfd.dateTimeOriginal);
    if (original) return original;

    const digitized = normalizeExifDateString(exifIfd.dateTimeDigitized);
    if (digitized) return digitized;
  }

  return normalizeExifDateString(ifd0.dateTime);
}

/**
 * Pure EXIF date parser operating on a raw ArrayBuffer.
 * Returns `'YYYY-MM-DD'` when a valid JPEG EXIF capture date is present, else `null`.
 * Never throws on corrupt, truncated, or non-JPEG buffers.
 */
export function parseExifDateFromBuffer(buffer: ArrayBuffer): string | null {
  try {
    if (!buffer || buffer.byteLength < 12) return null;
    const view = new DataView(buffer);

    // JPEG SOI marker: 0xFFD8
    if (view.getUint16(0, false) !== 0xffd8) return null;

    let offset = 2;
    while (offset + 2 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;

      // Skip any 0xFF fill bytes
      while (offset < view.byteLength && view.getUint8(offset) === 0xff) {
        offset++;
      }
      if (offset >= view.byteLength) break;

      const marker = view.getUint8(offset);
      offset++;

      // Stop at Start of Scan (0xDA) or End of Image (0xD9)
      if (marker === 0xda || marker === 0xd9) break;

      // Standalone markers without a length field (TEM, RST0-RST7, SOI)
      if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }

      if (offset + 2 > view.byteLength) break;
      const segmentLength = view.getUint16(offset, false);
      if (segmentLength < 2 || offset + segmentLength > view.byteLength) break;

      if (marker === 0xe1) {
        const date = parseApp1Exif(view, offset + 2, segmentLength - 2);
        if (date) return date;
      }

      offset += segmentLength;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts the EXIF capture date (`YYYY-MM-DD`) from a JPEG File or ArrayBuffer.
 * Returns `null` if unavailable, invalid, or not a JPEG. Never throws.
 */
export async function extractExifDate(file: File | ArrayBuffer): Promise<string | null> {
  try {
    if (file instanceof ArrayBuffer) {
      return parseExifDateFromBuffer(file);
    }
    const slice = file.slice(0, Math.min(file.size, MAX_HEADER_READ_BYTES));
    const buffer = await slice.arrayBuffer();
    return parseExifDateFromBuffer(buffer);
  } catch {
    return null;
  }
}
