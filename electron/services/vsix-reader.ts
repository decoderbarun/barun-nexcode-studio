import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

/**
 * Strips JSONC line/block comments and trailing commas outside string literals.
 */
export function parseJsonc<T = unknown>(raw: string): T {
  let out = '';
  let inString = false;
  let escaped = false;
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < raw.length && raw[i] !== '\n') i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  // Remove trailing commas before } or ]
  const cleaned = out.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(cleaned) as T;
}

/**
 * Extracts UTF-8 text files from a .vsix (ZIP) buffer using Node's built-in zlib.
 */
export function readZipEntries(zipBuffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();

  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let offset = zipBuffer.length - 22; offset >= minOffset; offset -= 1) {
    if (zipBuffer.readUInt32LE(offset) === EOCD_SIG) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset < 0) {
    return entries;
  }

  const centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const endCentralDir = Math.min(zipBuffer.length, centralDirOffset + centralDirSize);

  let ptr = centralDirOffset;
  while (ptr + 46 <= endCentralDir) {
    if (zipBuffer.readUInt32LE(ptr) !== CEN_SIG) break;

    const method = zipBuffer.readUInt16LE(ptr + 10);
    const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
    const fileNameLen = zipBuffer.readUInt16LE(ptr + 28);
    const extraLen = zipBuffer.readUInt16LE(ptr + 30);
    const commentLen = zipBuffer.readUInt16LE(ptr + 32);
    const localOffset = zipBuffer.readUInt32LE(ptr + 42);

    const fileName = zipBuffer
      .subarray(ptr + 46, ptr + 46 + fileNameLen)
      .toString('utf8');

    ptr += 46 + fileNameLen + extraLen + commentLen;

    if (fileName.endsWith('/') || localOffset + 30 > zipBuffer.length) continue;
    if (zipBuffer.readUInt32LE(localOffset) !== LOC_SIG) continue;

    const localNameLen = zipBuffer.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) continue;

    const slice = zipBuffer.subarray(dataStart, dataEnd);
    try {
      if (method === 0) {
        entries.set(fileName, slice);
      } else if (method === 8) {
        entries.set(fileName, zlib.inflateRawSync(slice));
      }
    } catch {
      // Skip corrupted/unsupported zip entries.
    }
  }

  return entries;
}
