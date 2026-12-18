/**
 * @module harness-browser/ui/helpers/frame-codec
 * @description Base64/binary frame codec and newest-only frame drawer.
 */
import { SCREENCAST_FRAME_HEADER_BYTES, SCREENCAST_FRAME_MAGIC } from "../../shared/constants.js";
import type { IBrowserFrameEvent, IBrowserFrameHeader } from "../../shared/protocol.js";

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * @description Encode bytes as base64.
 * @param {Uint8Array} bytes - input bytes.
 * @returns {string} base64 string.
 * @function encodeBase64
 */
export function encodeBase64(bytes: Uint8Array): string {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    const triple = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);
    output += BASE64_ALPHABET[(triple >> 18) & 63];
    output += BASE64_ALPHABET[(triple >> 12) & 63];
    output += second === undefined ? "=" : BASE64_ALPHABET[(triple >> 6) & 63];
    output += third === undefined ? "=" : BASE64_ALPHABET[triple & 63];
  }
  return output;
}

/**
 * @description Decode a base64 string into bytes.
 * @param {string} input - base64 text.
 * @returns {Uint8Array} decoded bytes (empty for invalid input).
 * @function decodeBase64
 */
export function decodeBase64(input: string): Uint8Array {
  const clean = input.replace(/\s+/gu, "");
  if (clean.length === 0 || clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(clean)) {
    return new Uint8Array(0);
  }
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const bytes = new Uint8Array((clean.length / 4) * 3 - padding);
  let offset = 0;
  for (let index = 0; index < clean.length; index += 4) {
    const values = [0, 1, 2, 3].map((slot) => {
      const char = clean[index + slot] ?? "=";
      return char === "=" ? 0 : BASE64_ALPHABET.indexOf(char);
    });
    const triple = (values[0]! << 18) | (values[1]! << 12) | (values[2]! << 6) | values[3]!;
    if (offset < bytes.length) bytes[offset++] = (triple >> 16) & 255;
    if (offset < bytes.length) bytes[offset++] = (triple >> 8) & 255;
    if (offset < bytes.length) bytes[offset++] = triple & 255;
  }
  return bytes;
}

/**
 * @description Parse the dsh binary frame header (`0x01`, seq u32 BE, w u16 BE, h u16 BE, JPEG).
 * @param {ArrayBuffer} buffer - binary frame.
 * @returns {IBrowserFrameHeader | undefined} parsed frame, or undefined when malformed.
 * @function parseBinaryFrame
 */
export function parseBinaryFrame(buffer: ArrayBuffer): IBrowserFrameHeader | undefined {
  if (buffer.byteLength < SCREENCAST_FRAME_HEADER_BYTES) return undefined;
  const view = new DataView(buffer);
  if (view.getUint8(0) !== SCREENCAST_FRAME_MAGIC) return undefined;
  return {
    seq: view.getUint32(1),
    w: view.getUint16(5),
    h: view.getUint16(7),
    jpeg: new Uint8Array(buffer, SCREENCAST_FRAME_HEADER_BYTES),
  };
}

/**
 * @description Decode one SSE frame event (`{t:"frame",seq,w,h,jpeg}`) into bytes.
 * @param {IBrowserFrameEvent} event - frame event carrying base64 JPEG.
 * @returns {IBrowserFrameHeader | undefined} decoded frame, or undefined when invalid.
 * @function decodeFrameEvent
 */
export function decodeFrameEvent(event: IBrowserFrameEvent): IBrowserFrameHeader | undefined {
  if (!Number.isFinite(event.seq) || !Number.isFinite(event.w) || !Number.isFinite(event.h)) {
    return undefined;
  }
  if (typeof event.jpeg !== "string" || event.jpeg.length === 0) return undefined;
  const jpeg = decodeBase64(event.jpeg);
  if (jpeg.length === 0) return undefined;
  return { seq: event.seq, w: event.w, h: event.h, jpeg };
}

/**
 * @description Decode frames concurrently but draw only the newest decoded one.
 * @param {Function} decode - JPEG bytes to bitmap decoder.
 * @param {Function} draw - draws a decoded bitmap.
 * @returns {Function} frame handler resolving when the frame is drawn or dropped.
 * @function createFrameDrawer
 */
export function createFrameDrawer<B extends { close?: () => void }>(
  decode: (jpeg: Uint8Array) => Promise<B>,
  draw: (bitmap: B) => void
): (jpeg: Uint8Array) => Promise<void> {
  let newest = 0;
  let drawn = 0;
  return async (jpeg: Uint8Array): Promise<void> => {
    const id = ++newest;
    let bitmap: B;
    try {
      bitmap = await decode(jpeg);
    } catch {
      return;
    }
    if (id > drawn) {
      drawn = id;
      draw(bitmap);
    }
    bitmap.close?.();
  };
}
