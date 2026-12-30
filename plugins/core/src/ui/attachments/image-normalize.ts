/**
 * @module harness-core/ui/attachments/image-normalize
 * @description Browser-side image validation and reduction before attachment upload.
 * @summary Refuses images that cannot be decoded, normalizes PNG, JPEG and WebP
 * images to the reference limits (maximum side 2048 px and 4 MiB encoded),
 * re-encodes EXIF-rotated images upright, preserves transparency, and leaves a
 * GIF within the limits byte-identical while turning a larger GIF into a still
 * PNG within the limits. No dependency is added.
 */

/** Largest encoded image accepted after normalization (4 MiB). */
export const MAX_UPLOAD_IMAGE_BYTES = 4 * 1024 * 1024;

/** Largest image side accepted after normalization (2048 px). */
export const MAX_UPLOAD_IMAGE_DIMENSION = 2048;

/** Quality ladder for lossy formats before further downscaling. */
const QUALITY_LADDER = [0.92, 0.82, 0.72, 0.62, 0.5];

/** Formats the browser normalizer handles. */
const NORMALIZED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

/** Browser decode, encode and byte-read overrides, mainly for tests. */
export interface NormalizeImageOptions {
  decode?: (file: File) => Promise<{
    source: CanvasImageSource;
    width: number;
    height: number;
    close(): void;
  }>;
  encode?: (
    source: CanvasImageSource,
    width: number,
    height: number,
    mime: string,
    quality: number | undefined
  ) => Promise<Blob>;
  readBytes?: (file: File) => Promise<Uint8Array>;
}

function decodeError(file: File): Error {
  return new Error(`Image "${file.name}" could not be decoded`);
}

/**
 * @description Target dimensions preserving aspect ratio within the side limit
 * @param {number} width - decoded width after orientation.
 * @param {number} height - decoded height after orientation.
 * @param {number} [maxDimension=2048] - largest allowed side.
 * @return {{ width: number; height: number }} scaled dimensions, never enlarged.
 * @function imageTargetDimensions
 * @category Transport
 */
export function imageTargetDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_UPLOAD_IMAGE_DIMENSION
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close?.(),
    };
  }
  if (typeof Image === "undefined" || typeof URL.createObjectURL !== "function") {
    throw new Error("image decoding is unavailable");
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("image could not be decoded"));
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function encodeCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  mime: string,
  quality: number | undefined
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("canvas is unavailable"));
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  if (mime === "image/jpeg") {
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(source, 0, 0, width, height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("image encoding failed"))),
      mime,
      quality
    );
  });
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer !== "function") return new Uint8Array(0);
  return new Uint8Array(await file.arrayBuffer());
}

function orientationFromTiff(
  view: DataView,
  start: number
): number | undefined {
  if (start < 0 || start + 8 > view.byteLength) return undefined;
  const order = view.getUint16(start, false);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return undefined;
  if (view.getUint16(start + 2, little) !== 42) return undefined;
  const ifdOffset = view.getUint32(start + 4, little);
  const ifd = start + ifdOffset;
  if (ifd < start || ifd + 2 > view.byteLength) return undefined;
  const count = view.getUint16(ifd, little);
  for (let index = 0; index < count; index += 1) {
    const entry = ifd + 2 + index * 12;
    if (entry + 12 > view.byteLength) return undefined;
    const tag = view.getUint16(entry, little);
    if (tag !== 0x0112) continue;
    const type = view.getUint16(entry + 2, little);
    const length = view.getUint32(entry + 4, little);
    if (length < 1) return undefined;
    return type === 3
      ? view.getUint16(entry + 8, little)
      : view.getUint32(entry + 8, little);
  }
  return undefined;
}

function ascii(bytes: Uint8Array, start: number, value: string): boolean {
  if (start < 0 || start + value.length > bytes.length) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (bytes[start + index] !== value.charCodeAt(index)) return false;
  }
  return true;
}

/**
 * @description EXIF orientation of an encoded image, when one is present
 * @summary Reads JPEG APP1 EXIF, PNG eXIf and WebP EXIF chunks without a
 * dependency. Returns `undefined` when no valid orientation tag is found.
 * @param {Uint8Array} bytes - encoded image bytes.
 * @return {number | undefined} EXIF orientation value, usually 1 through 8.
 * @function imageOrientationOf
 * @category Transport
 */
export function imageOrientationOf(bytes: Uint8Array): number | undefined {
  if (!bytes || bytes.length < 12) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      offset += 2;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue;
      if (marker === 0xda || offset + 2 > bytes.length) break;
      const length = view.getUint16(offset, false);
      if (length < 2 || offset + length > bytes.length) break;
      if (marker === 0xe1 && ascii(bytes, offset + 2, "Exif\0\0")) {
        return orientationFromTiff(view, offset + 8);
      }
      offset += length;
    }
    return undefined;
  }
  if (
    bytes[0] === 0x89 &&
    ascii(bytes, 1, "PNG") &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset, false);
      if (offset + 12 + length > bytes.length) return undefined;
      if (ascii(bytes, offset + 4, "eXIf")) {
        return orientationFromTiff(view, offset + 8);
      }
      offset += 12 + length;
    }
    return undefined;
  }
  if (ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const length = view.getUint32(offset + 4, true);
      const data = offset + 8;
      if (data + length > bytes.length) return undefined;
      if (ascii(bytes, offset, "EXIF")) {
        const start = ascii(bytes, data, "Exif\0\0") ? data + 6 : data;
        return orientationFromTiff(view, start);
      }
      offset = data + length + (length % 2);
    }
  }
  return undefined;
}

/**
 * @description Verify that one browser image can be decoded
 * @summary Decodes raster images and rejects an unreadable or corrupt image
 * before it is staged in the composer, so nothing is sent.
 * @param {File} file - selected browser file.
 * @param {NormalizeImageOptions} [options] - optional decode override for tests.
 * @return {Promise<void>} resolves for a decodable image or a non-image file.
 * @throws {Error} when an image cannot be decoded.
 * @function validateImageForUpload
 * @category Transport
 */
export async function validateImageForUpload(
  file: File,
  options: NormalizeImageOptions = {}
): Promise<void> {
  if (
    !file ||
    typeof file.type !== "string" ||
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml"
  ) {
    return;
  }
  const decode = options.decode ?? decodeImage;
  let decoded: DecodedImage | undefined;
  try {
    decoded = await decode(file);
  } catch {
    throw decodeError(file);
  } finally {
    decoded?.close();
  }
}

/**
 * @description Shrink one browser image file to the reference upload limits
 * @summary Refuses an image that cannot be decoded. Returns the original file
 * for unsupported types, images within both limits without a turning EXIF
 * orientation, and GIFs within both limits. Other images are re-encoded in
 * their format (GIF becomes a still PNG) with transparency kept and the browser
 * decode applying EXIF orientation before drawing; a JPEG or WebP keeps its
 * format and name while fitting the byte limit.
 * @param {File} file - selected browser image.
 * @param {NormalizeImageOptions} [options] - optional decode, encode and byte overrides for tests.
 * @return {Promise<File>} normalized file, or the original one when it already passes.
 * @throws {Error} when the image cannot be decoded or encoded.
 * @function normalizeImageForUpload
 * @category Transport
 */
export async function normalizeImageForUpload(
  file: File,
  options: NormalizeImageOptions = {}
): Promise<File> {
  if (!file || !NORMALIZED_MIME_TYPES.has(file.type)) return file;
  const decode = options.decode ?? decodeImage;
  const encode = options.encode ?? encodeCanvas;
  const readBytes = options.readBytes ?? readFileBytes;
  let decoded: DecodedImage;
  try {
    decoded = await decode(file);
  } catch {
    throw decodeError(file);
  }
  try {
    const bytes = await readBytes(file).catch(() => undefined);
    const orientation = bytes ? imageOrientationOf(bytes) : undefined;
    const turned = orientation !== undefined && orientation > 1 && orientation <= 8;
    const gif = file.type === "image/gif";
    const target = imageTargetDimensions(decoded.width, decoded.height);
    const needsResize =
      target.width !== decoded.width || target.height !== decoded.height;
    const withinLimits = !needsResize && file.size <= MAX_UPLOAD_IMAGE_BYTES;
    if (gif && withinLimits) return file;
    if (!gif && withinLimits && !turned) return file;
    const mime = gif ? "image/png" : file.type;
    let width = target.width;
    let height = target.height;
    let encoded: Blob | undefined;
    for (;;) {
      if (mime === "image/png") {
        encoded = await encode(decoded.source, width, height, mime, undefined);
      } else {
        for (const quality of QUALITY_LADDER) {
          encoded = await encode(decoded.source, width, height, mime, quality);
          if (encoded.size <= MAX_UPLOAD_IMAGE_BYTES) break;
        }
      }
      if (!encoded) throw new Error("image encoding failed");
      if (encoded.size <= MAX_UPLOAD_IMAGE_BYTES || (width <= 1 && height <= 1)) break;
      width = Math.max(1, Math.floor(width * 0.85));
      height = Math.max(1, Math.floor(height * 0.85));
    }
    return new File([encoded], file.name, {
      type: mime,
      lastModified: file.lastModified,
    });
  } catch (error) {
    if (error instanceof Error && /could not be decoded/i.test(error.message)) throw error;
    throw decodeError(file);
  } finally {
    decoded.close();
  }
}
