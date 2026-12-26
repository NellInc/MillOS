/**
 * Reads the name table of a TrueType, OpenType or WOFF2 font with Node alone,
 * so a licence file can be checked against what the font says about itself.
 */
import fs from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

export const FONT_FILE_PATTERN = /\.(?:ttf|otf|woff2)$/i;

const WOFF2_SIGNATURE = 0x774f4632;
const TABLE_DIRECTORY_NAMES = 63;
/** WOFF2 known-table index of `name`; `glyf` and `loca` alone are transformed by default. */
const WOFF2_NAME = 5;
const WOFF2_GLYF = 10;
const WOFF2_LOCA = 11;

function readBase128(buffer, start) {
  let value = 0;
  for (let index = 0; index < 5; index += 1) {
    const byte = buffer[start + index];
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return { value, next: start + index + 1 };
  }
  throw new Error('Malformed WOFF2 table length.');
}

function woff2NameTable(buffer) {
  const tableCount = buffer.readUInt16BE(12);
  const compressedSize = buffer.readUInt32BE(20);
  let cursor = 48;
  let offset = 0;
  let name = null;
  for (let table = 0; table < tableCount; table += 1) {
    const flags = buffer[cursor];
    cursor += 1;
    const known = flags & 0x3f;
    let tag = '';
    if (known === TABLE_DIRECTORY_NAMES) {
      tag = buffer.toString('latin1', cursor, cursor + 4);
      cursor += 4;
    }
    const original = readBase128(buffer, cursor);
    cursor = original.next;
    let length = original.value;
    const version = flags >> 6;
    const glyphTable = known === WOFF2_GLYF || known === WOFF2_LOCA;
    if (glyphTable ? version !== 3 : version !== 0) {
      const transformed = readBase128(buffer, cursor);
      cursor = transformed.next;
      length = transformed.value;
    }
    if (known === WOFF2_NAME || tag === 'name') name = { offset, length };
    offset += length;
  }
  if (!name) return null;
  const data = brotliDecompressSync(buffer.subarray(cursor, cursor + compressedSize));
  return data.subarray(name.offset, name.offset + name.length);
}

function sfntNameTable(buffer) {
  const tableCount = buffer.readUInt16BE(4);
  for (let table = 0; table < tableCount; table += 1) {
    const entry = 12 + table * 16;
    if (buffer.toString('latin1', entry, entry + 4) !== 'name') continue;
    const offset = buffer.readUInt32BE(entry + 8);
    return buffer.subarray(offset, offset + buffer.readUInt32BE(entry + 12));
  }
  return null;
}

function decodeUtf16(bytes) {
  let text = '';
  for (let index = 0; index + 1 < bytes.length; index += 2) {
    text += String.fromCharCode(bytes.readUInt16BE(index));
  }
  return text;
}

/** The font's own `{ copyright, family, licence, licenceUrl }`, trimmed; '' where it says nothing. */
export function readFontNames(filePath) {
  const buffer = fs.readFileSync(filePath);
  const table =
    buffer.readUInt32BE(0) === WOFF2_SIGNATURE ? woff2NameTable(buffer) : sfntNameTable(buffer);
  if (!table) throw new Error(`${filePath} has no name table.`);
  const count = table.readUInt16BE(2);
  const strings = table.readUInt16BE(4);
  const found = new Map();
  for (let record = 0; record < count; record += 1) {
    const entry = 6 + record * 12;
    const platform = table.readUInt16BE(entry);
    const id = table.readUInt16BE(entry + 6);
    const start = strings + table.readUInt16BE(entry + 10);
    const bytes = table.subarray(start, start + table.readUInt16BE(entry + 8));
    // Windows names are UTF-16; Macintosh Roman is close enough to Latin-1 to read,
    // so it is used only when the font carries nothing else.
    if (platform === 3 || platform === 0) found.set(id, decodeUtf16(bytes));
    else if (!found.has(id)) found.set(id, bytes.toString('latin1'));
  }
  const read = (id) => (found.get(id) ?? '').trim();
  return { copyright: read(0), family: read(1), licence: read(13), licenceUrl: read(14) };
}

/** Every font file under a folder, as absolute paths; `skip` drops folders by name. */
export function listFontFiles(directory, skip = () => false) {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) return skip(entry.name) ? [] : listFontFiles(absolute, skip);
      return FONT_FILE_PATTERN.test(entry.name) ? [absolute] : [];
    })
    .sort();
}
