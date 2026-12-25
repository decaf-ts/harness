/**
 * @module harness-frontend/transport/image-normalize
 * @description Browser-side image reduction before attachment upload.
 * @summary Normalizes PNG, JPEG and WebP images to the reference limits
 * (maximum side 2048 px and 4 MiB encoded) without adding a dependency.
 * Transparency is preserved for PNG/WebP, EXIF orientation is applied by the
 * browser decode before drawing, and animated GIFs are left byte-identical.
 */

/** Largest encoded image accepted after normalization (4 MiB). */
export const MAX_UPLOAD_IMAGE_BYTES = 4 * 1024 * 1024;

/** Largest image side accepted after normalization (2048 px). */
export const MAX_UPLOAD_IMAGE_DIMENSION = 2048;

/** Quality ladder for lossy formats before further downscaling. */
const QUALITY_LADDER = [0.92, 0.82, 0.72, 0.62, 0.5];

/** Formats the browser normalizer handles; GIF and others pass through. */
const NORMALIZED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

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

/**
 * @description Shrink one browser image file to the reference upload limits
 * @summary Returns the original file for GIFs, unsupported types, images
 * already within both limits, or when the browser cannot decode/encode. A
 * normalized image keeps its format and name; PNG/WebP keep transparency and
 * the browser decode applies EXIF orientation before drawing.
 * @param {File} file - selected browser image.
 * @return {Promise<File>} normalized file, or the original one.
 * @function normalizeImageForUpload
 * @category Transport
 */
export async function normalizeImageForUpload(file: File): Promise<File> {
  if (!file || !NORMALIZED_MIME_TYPES.has(file.type)) return file;
  let decoded: DecodedImage | undefined;
  try {
    // A GIF never reaches here: it stays byte-identical, animation included.
    if (typeof document === "undefined" && typeof createImageBitmap !== "function") {
      return file;
    }
    decoded = await decodeImage(file);
    const target = imageTargetDimensions(decoded.width, decoded.height);
    const needsResize =
      target.width !== decoded.width || target.height !== decoded.height;
    if (!needsResize && file.size <= MAX_UPLOAD_IMAGE_BYTES) return file;
    const mime = file.type;
    let width = target.width;
    let height = target.height;
    let encoded: Blob | undefined;
    for (;;) {
      if (mime === "image/png") {
        encoded = await encodeCanvas(decoded.source, width, height, mime, undefined);
      } else {
        for (const quality of QUALITY_LADDER) {
          encoded = await encodeCanvas(decoded.source, width, height, mime, quality);
          if (encoded.size <= MAX_UPLOAD_IMAGE_BYTES) break;
        }
      }
      if (!encoded) return file;
      if (encoded.size <= MAX_UPLOAD_IMAGE_BYTES || (width <= 1 && height <= 1)) break;
      width = Math.max(1, Math.floor(width * 0.85));
      height = Math.max(1, Math.floor(height * 0.85));
    }
    return new File([encoded], file.name, {
      type: mime,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    decoded?.close();
  }
}
