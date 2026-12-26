import { describe, expect, it, vi } from "vitest";
import {
  MAX_UPLOAD_IMAGE_BYTES,
  MAX_UPLOAD_IMAGE_DIMENSION,
  imageTargetDimensions,
  normalizeImageForUpload,
  type NormalizeImageOptions,
} from "./image-normalize";

function fileWithSize(
  name: string,
  type: string,
  size: number,
  bytes?: Uint8Array
): File {
  const file = new File(bytes ? [bytes.buffer as ArrayBuffer] : ["x"], name, { type });
  if (size !== file.size) {
    Object.defineProperty(file, "size", { configurable: true, value: size });
  }
  return file;
}

function decoded(width: number, height: number) {
  return {
    source: {} as CanvasImageSource,
    width,
    height,
    close: vi.fn(),
  };
}

function encodeTo(type: string, size = 64): NormalizeImageOptions["encode"] {
  return vi.fn(async (_source, _width, _height, mime) =>
    new Blob([new Uint8Array(size)], { type: mime || type })
  );
}

function exifJpeg(orientation: number): Uint8Array {
  const tiff = [
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00,
    0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00,
    orientation, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ];
  const payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff];
  const length = payload.length + 2;
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, length >> 8, length & 0xff,
    ...payload,
    0xff, 0xd9,
  ]);
}

describe("image normalization limits", () => {
  it("scales the longest side to 2048 px while keeping the aspect ratio", () => {
    expect(imageTargetDimensions(4096, 2048)).toEqual({ width: 2048, height: 1024 });
    expect(imageTargetDimensions(1000, 4000)).toEqual({ width: 512, height: 2048 });
    expect(imageTargetDimensions(800, 600)).toEqual({ width: 800, height: 600 });
    expect(MAX_UPLOAD_IMAGE_DIMENSION).toBe(2048);
  });

  it("refuses an image that cannot be decoded", async () => {
    const broken = fileWithSize("broken.png", "image/png", 5008);
    const options: NormalizeImageOptions = {
      decode: vi.fn(async () => {
        throw new Error("decode failed");
      }),
      encode: encodeTo("image/png"),
      readBytes: async () => new Uint8Array(5008),
    };
    await expect(normalizeImageForUpload(broken, options)).rejects.toThrow(
      /could not be decoded/i
    );
  });

  it("re-encodes an EXIF-rotated image upright even when it is within the limits", async () => {
    const bytes = exifJpeg(6);
    const rotated = fileWithSize("smallrot.jpg", "image/jpeg", bytes.length, bytes);
    const encode = encodeTo("image/jpeg");
    const options: NormalizeImageOptions = {
      decode: vi.fn(async () => decoded(400, 600)),
      encode,
      readBytes: async () => bytes,
    };
    const out = await normalizeImageForUpload(rotated, options);
    expect(out).not.toBe(rotated);
    expect(out.type).toBe("image/jpeg");
    expect(encode).toHaveBeenCalledWith(
      expect.anything(),
      400,
      600,
      "image/jpeg",
      expect.any(Number)
    );
  });

  it("leaves a GIF within the limits byte-identical", async () => {
    const gif = fileWithSize("anim.gif", "image/gif", 19_595);
    const options: NormalizeImageOptions = {
      decode: vi.fn(async () => decoded(100, 100)),
      encode: encodeTo("image/png"),
      readBytes: async () => new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
    };
    await expect(normalizeImageForUpload(gif, options)).resolves.toBe(gif);
    expect(options.encode).not.toHaveBeenCalled();
  });

  it("turns a GIF above the limits into a still image within the limits", async () => {
    const gif = fileWithSize("anim.gif", "image/gif", MAX_UPLOAD_IMAGE_BYTES + 1);
    const encode = encodeTo("image/png");
    const options: NormalizeImageOptions = {
      decode: vi.fn(async () => decoded(600, 600)),
      encode,
      readBytes: async () => new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
    };
    const out = await normalizeImageForUpload(gif, options);
    expect(out).not.toBe(gif);
    expect(out.type).toBe("image/png");
    expect(out.size).toBeLessThanOrEqual(MAX_UPLOAD_IMAGE_BYTES);
    expect(encode).toHaveBeenCalledWith(expect.anything(), 600, 600, "image/png", undefined);
  });

  it("keeps an animated WebP within the limits and turns a larger one into a still image", async () => {
    const small = fileWithSize("anim.webp", "image/webp", 4_000);
    const bytes = new TextEncoder().encode("RIFF....WEBPANIM");
    const options: NormalizeImageOptions = {
      decode: vi.fn(async () => decoded(100, 100)),
      encode: encodeTo("image/webp"),
      readBytes: async () => bytes,
    };
    await expect(normalizeImageForUpload(small, options)).resolves.toBe(small);

    const large = fileWithSize("anim-large.webp", "image/webp", MAX_UPLOAD_IMAGE_BYTES + 1);
    const encode = encodeTo("image/webp");
    const out = await normalizeImageForUpload(large, {
      decode: vi.fn(async () => decoded(600, 600)),
      encode,
      readBytes: async () => bytes,
    });
    expect(out).not.toBe(large);
    expect(out.type).toBe("image/webp");
    expect(out.size).toBeLessThanOrEqual(MAX_UPLOAD_IMAGE_BYTES);
    expect(encode).toHaveBeenCalled();
  });

  it("leaves non-image and unsupported documents unchanged", async () => {
    const text = new File(["hello"], "note.txt", { type: "text/plain" });
    await expect(normalizeImageForUpload(text)).resolves.toBe(text);
  });
});
