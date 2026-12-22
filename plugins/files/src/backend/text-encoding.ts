/**
 * @module harness-files/backend/text-encoding
 * @description Read and write workspace text in the encoding it has.
 * @summary Detection order: byte order mark, BOM-less
 * UTF-16 by its NUL lane, UTF-8, GB18030 four-byte sequences, GBK, GB18030.
 * Bytes none of them decodes are not shown as lossy UTF-8: they are
 * binary, so a save can never replace them.
 */
import type { WorkspaceFilesEncoding } from "../shared/workspace-files";

/** Decoded text and the encoding it was read with. */
export interface DecodedText {
  readonly content: string;
  readonly encoding: WorkspaceFilesEncoding;
}

const BOMS: ReadonlyArray<readonly [WorkspaceFilesEncoding, readonly number[]]> = [
  // UTF-32 first: its little-endian mark starts like the UTF-16 one.
  ["utf32le-bom", [0xff, 0xfe, 0x00, 0x00]],
  ["utf32be-bom", [0x00, 0x00, 0xfe, 0xff]],
  ["utf8-bom", [0xef, 0xbb, 0xbf]],
  ["utf16le-bom", [0xff, 0xfe]],
  ["utf16be-bom", [0xfe, 0xff]],
];

/** Width in bytes of one code unit; 1 for byte oriented encodings. */
export function unitWidth(encoding: WorkspaceFilesEncoding): 1 | 2 | 4 {
  if (encoding.startsWith("utf16")) return 2;
  return encoding.startsWith("utf32") ? 4 : 1;
}

function fatal(label: string, bytes: Uint8Array, partial = false): string | undefined {
  try {
    return new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(bytes, {
      stream: partial,
    });
  } catch {
    return undefined;
  }
}

/**
 * @description Decode bytes under a known encoding, without a byte order mark
 * @param {Buffer} bytes - text bytes.
 * @param {WorkspaceFilesEncoding} encoding - encoding of the file.
 * @returns {string} the text; undecodable units become U+FFFD.
 */
export function decodeAs(bytes: Buffer, encoding: WorkspaceFilesEncoding): string {
  const width = unitWidth(encoding);
  const whole = bytes.subarray(0, bytes.length - (bytes.length % width));
  if (width === 2) {
    const copy = Buffer.from(whole);
    if (encoding.includes("be")) copy.swap16();
    return copy.toString("utf16le");
  }
  if (width === 4) {
    let text = "";
    for (let at = 0; at < whole.length; at += 4) {
      const point = encoding.includes("be") ? whole.readUInt32BE(at) : whole.readUInt32LE(at);
      text += point <= 0x10ffff ? String.fromCodePoint(point) : "\ufffd";
    }
    return text;
  }
  const label = encoding.startsWith("utf8") ? "utf-8" : encoding;
  return new TextDecoder(label, { ignoreBOM: true }).decode(whole);
}

/** BOM-less UTF-16: one byte lane is mostly NUL and the units read as text. */
function bomlessUtf16(bytes: Buffer): WorkspaceFilesEncoding | undefined {
  const pairs = Math.min(bytes.length >> 1, 1024);
  if (pairs < 2) return undefined;
  const zeros = [0, 0];
  for (let i = 0; i < pairs * 2; i++) if (bytes[i] === 0) zeros[i % 2]++;
  const needed = Math.max(2, Math.floor(pairs * 0.2));
  for (const [encoding, high, low] of [
    ["utf16le", 1, 0],
    ["utf16be", 0, 1],
  ] as const) {
    if (zeros[high] < needed || zeros[high] < zeros[low] * 4) continue;
    let text = 0;
    for (let i = 0; i < pairs; i++) {
      const unit = bytes[i * 2 + low] | (bytes[i * 2 + high] << 8);
      if (
        unit === 9 || unit === 10 || unit === 13 ||
        (unit >= 0x20 && unit <= 0x7e) ||
        (unit >= 0xa0 && unit <= 0xd7ff) ||
        (unit >= 0xe000 && unit <= 0xfffd)
      ) {
        text++;
      }
    }
    if (text * 10 >= pairs * 9) return encoding;
  }
  return undefined;
}

function hasFourByteSequence(bytes: Buffer): boolean {
  const lead = (b: number) => b >= 0x81 && b <= 0xfe;
  const digit = (b: number) => b >= 0x30 && b <= 0x39;
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (lead(bytes[i]) && digit(bytes[i + 1]) && lead(bytes[i + 2]) && digit(bytes[i + 3])) {
      return true;
    }
  }
  return false;
}

/**
 * @description Detect the encoding of a text and decode it
 * @param {Buffer} bytes - whole file, or a piece of it.
 * @param {boolean} [partial=false] - the buffer may end inside a character.
 * @returns {DecodedText | null} `null` for binary bytes.
 */
export function decodeText(bytes: Buffer, partial = false): DecodedText | null {
  for (const [encoding, bom] of BOMS) {
    if (bytes.length >= bom.length && bom.every((byte, i) => bytes[i] === byte)) {
      return { encoding, content: decodeAs(bytes.subarray(bom.length), encoding) };
    }
  }
  const wide = bomlessUtf16(bytes);
  if (wide) return { encoding: wide, content: decodeAs(bytes, wide) };
  if (bytes.includes(0)) return null;
  const utf8 = fatal("utf-8", bytes, partial);
  if (utf8 !== undefined) return { encoding: "utf8", content: utf8 };
  const gb18030 = fatal("gb18030", bytes, partial);
  if (gb18030 !== undefined && hasFourByteSequence(bytes)) {
    return { encoding: "gb18030", content: gb18030 };
  }
  const gbk = fatal("gbk", bytes, partial);
  if (gbk !== undefined) return { encoding: "gbk", content: gbk };
  return gb18030 === undefined ? null : { encoding: "gb18030", content: gb18030 };
}

const twoByte = new Map<string, Map<string, number>>();

/** Reverse map of the one and two byte characters of a GB decoder. */
function twoByteMap(label: "gbk" | "gb18030"): Map<string, number> {
  let map = twoByte.get(label);
  if (map) return map;
  map = new Map();
  for (let byte = 0; byte <= 0x80; byte++) {
    const char = fatal(label, Uint8Array.of(byte));
    if (char !== undefined && char.length === 1) map.set(char, byte);
  }
  for (let lead = 0x81; lead <= 0xfe; lead++) {
    for (let trail = 0x40; trail <= 0xfe; trail++) {
      if (trail === 0x7f) continue;
      const char = fatal(label, Uint8Array.of(lead, trail));
      if (char !== undefined && [...char].length === 1 && !map.has(char)) {
        map.set(char, (lead << 8) | trail);
      }
    }
  }
  twoByte.set(label, map);
  return map;
}

function fourBytes(pointer: number): number[] {
  return [
    Math.floor(pointer / 12600) + 0x81,
    (Math.floor(pointer / 1260) % 10) + 0x30,
    (Math.floor(pointer / 10) % 126) + 0x81,
    (pointer % 10) + 0x30,
  ];
}

let bmp: Map<string, number> | undefined;

/** GB18030 four byte pointer: a table for the BMP, arithmetic above it. */
function fourBytePointer(char: string): number | undefined {
  const point = char.codePointAt(0) as number;
  if (point >= 0x10000) return 189000 + point - 0x10000;
  if (!bmp) {
    bmp = new Map();
    for (let pointer = 0; pointer < 39420; pointer++) {
      const decoded = fatal("gb18030", Uint8Array.from(fourBytes(pointer)));
      if (decoded !== undefined && !bmp.has(decoded)) bmp.set(decoded, pointer);
    }
  }
  return bmp.get(char);
}

function encodeGb(text: string, label: "gbk" | "gb18030"): Buffer {
  const map = twoByteMap(label);
  const out = Buffer.allocUnsafe(text.length * 4);
  let at = 0;
  for (const char of text) {
    const code = map.get(char);
    if (code !== undefined) {
      if (code > 0xff) out[at++] = code >> 8;
      out[at++] = code & 0xff;
      continue;
    }
    const pointer = label === "gb18030" ? fourBytePointer(char) : undefined;
    if (pointer === undefined) throw new RangeError(`A character cannot be written in ${label}`);
    for (const byte of fourBytes(pointer)) out[at++] = byte;
  }
  return out.subarray(0, at);
}

/**
 * @description Encode text in one of the supported encodings
 * @param {string} text - text to write.
 * @param {WorkspaceFilesEncoding} encoding - encoding of the file.
 * @returns {Buffer} the bytes, with the byte order mark the encoding names.
 * @throws {RangeError} when the encoding cannot hold a character.
 */
export function encodeText(text: string, encoding: WorkspaceFilesEncoding): Buffer {
  if (encoding === "gbk" || encoding === "gb18030") return encodeGb(text, encoding);
  // Under the `u` flag only an unpaired surrogate matches.
  if (/[\ud800-\udfff]/u.test(text)) throw new RangeError("The text holds an unpaired surrogate");
  const bom = Buffer.from(BOMS.find(([name]) => name === encoding)?.[1] ?? []);
  let body: Buffer;
  if (unitWidth(encoding) === 2) {
    body = Buffer.from(text, "utf16le");
    if (encoding.includes("be")) body.swap16();
  } else if (unitWidth(encoding) === 4) {
    const points = [...text];
    body = Buffer.allocUnsafe(points.length * 4);
    points.forEach((char, i) => {
      const point = char.codePointAt(0) as number;
      if (encoding.includes("be")) body.writeUInt32BE(point, i * 4);
      else body.writeUInt32LE(point, i * 4);
    });
  } else body = Buffer.from(text, "utf8");
  return Buffer.concat([bom, body]);
}
