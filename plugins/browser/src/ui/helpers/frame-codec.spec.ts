import { describe, expect, it, vi } from 'vitest';
import { createFrameDrawer, decodeBase64, decodeFrameEvent, encodeBase64, parseBinaryFrame } from './frame-codec';

describe('frame codec', () => {
  it('round-trips bytes through base64', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const encoded = encodeBase64(bytes);
    expect(encoded).toBe('AAEC+v8=');
    expect(Array.from(decodeBase64(encoded))).toEqual(Array.from(bytes));
    expect(decodeBase64('not base64!')).toHaveLength(0);
    expect(decodeBase64('')).toHaveLength(0);
  });

  it('parses the binary frame header', () => {
    const buffer = new ArrayBuffer(12);
    const view = new DataView(buffer);
    view.setUint8(0, 1);
    view.setUint32(1, 7);
    view.setUint16(5, 320);
    view.setUint16(7, 200);
    const frame = parseBinaryFrame(buffer);
    expect(frame?.seq).toBe(7);
    expect(frame?.w).toBe(320);
    expect(frame?.h).toBe(200);
    expect(frame?.jpeg).toHaveLength(3);
    expect(parseBinaryFrame(new ArrayBuffer(4))).toBeUndefined();
    const wrongMagic = new ArrayBuffer(9);
    expect(parseBinaryFrame(wrongMagic)).toBeUndefined();
  });

  it('decodes SSE frame events and rejects malformed payloads', () => {
    const decoded = decodeFrameEvent({ t: 'frame', seq: 3, w: 100, h: 50, jpeg: encodeBase64(new Uint8Array([1, 2, 3])) });
    expect(decoded).toEqual({ seq: 3, w: 100, h: 50, jpeg: new Uint8Array([1, 2, 3]) });
    expect(decodeFrameEvent({ t: 'frame', seq: 1, w: 1, h: 1, jpeg: '' })).toBeUndefined();
    expect(decodeFrameEvent({ t: 'frame', seq: Number.NaN, w: 1, h: 1, jpeg: 'AQ==' })).toBeUndefined();
  });

  it('draws only the newest decoded frame and closes older bitmaps', async () => {
    const resolvers: Array<(value: { id: number; close: ReturnType<typeof vi.fn> }) => void> = [];
    const decode = (): Promise<{ id: number; close: ReturnType<typeof vi.fn> }> =>
      new Promise((resolve) => {
        const id = resolvers.length + 1;
        resolvers.push((value) => resolve(value));
      });
    const drawn: number[] = [];
    const drawer = createFrameDrawer(decode, (bitmap) => drawn.push(bitmap.id));
    const first = drawer(new Uint8Array([1]));
    const second = drawer(new Uint8Array([2]));
    const closeSecond = vi.fn();
    const closeFirst = vi.fn();
    resolvers[1]({ id: 2, close: closeSecond });
    await second;
    resolvers[0]({ id: 1, close: closeFirst });
    await first;
    expect(drawn).toEqual([2]);
    expect(closeFirst).toHaveBeenCalled();
    expect(closeSecond).toHaveBeenCalled();
  });

  it('skips corrupt frames', async () => {
    const drawn: number[] = [];
    const drawer = createFrameDrawer(
      async () => {
        throw new Error('corrupt');
      },
      (bitmap) => drawn.push(bitmap)
    );
    await expect(drawer(new Uint8Array([1]))).resolves.toBeUndefined();
    expect(drawn).toEqual([]);
  });
});
