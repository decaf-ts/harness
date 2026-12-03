import { readFile, stat } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ModlensImage, ModlensImageKind } from "../shared/contracts.js";
import { MAX_IMAGE_BYTES, MAX_REDIRECTS } from "../shared/defaults.js";
import {
  ModlensImageError,
  ModlensValidationError,
} from "../shared/errors.js";
import {
  assertSafeRemoteTarget,
  normalizeRemoteImageUrl,
} from "./net/network.js";

/**
 * @description MIME type lookup by lowercase file extension
 * @const {Record<string, string>}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

/**
 * @description Maximum accepted remote image size in bytes
 * @summary Alias of {@link MAX_IMAGE_BYTES} (25 MB), the cap enforced while a
 * remote download streams.
 * @const {number}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const MAX_REMOTE_IMAGE_BYTES = MAX_IMAGE_BYTES;

/**
 * @description MIME types accepted by the magic-byte gate
 * @const {Set<string>}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const SNIFFERS: Array<{ mime: string; test: (b: Buffer) => boolean }> = [
  {
    mime: "image/png",
    test: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  {
    mime: "image/jpeg",
    test: (b) =>
      b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: "image/gif",
    test: (b) =>
      b.length >= 6 &&
      ["GIF87a", "GIF89a"].includes(b.toString("ascii", 0, 6)),
  },
  {
    mime: "image/webp",
    test: (b) =>
      b.length >= 12 &&
      b.toString("ascii", 0, 4) === "RIFF" &&
      b.toString("ascii", 8, 12) === "WEBP",
  },
  {
    mime: "image/heic",
    test: (b) =>
      b.length >= 12 &&
      b.toString("ascii", 4, 8) === "ftyp" &&
      ["heic", "heix", "hevc", "hevx"].includes(b.toString("ascii", 8, 12)),
  },
  {
    mime: "image/heif",
    test: (b) =>
      b.length >= 12 &&
      b.toString("ascii", 4, 8) === "ftyp" &&
      ["mif1", "msf1", "heif"].includes(b.toString("ascii", 8, 12)),
  },
];

function safeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "<unparseable url>";
  }
}

/**
 * @description Detect an image MIME type from its magic bytes
 * @summary Checks the known PNG, JPEG, GIF, WebP, HEIC and HEIF headers. The
 * file extension and any server `content-type` are never trusted.
 * @param {Buffer} buffer - image bytes.
 * @returns {string | null} the detected MIME type, or `null` when no header matches.
 * @function sniffImageMime
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function sniffImageMime(buffer: Buffer): string | null {
  for (const { mime, test } of SNIFFERS) {
    if (test(buffer)) return mime;
  }
  return null;
}

/**
 * @description Infer an image MIME type from the source extension
 * @summary For URLs only the pathname extension is considered. The result is
 * advisory; bytes are still sniffed by {@link resolveImageMime}.
 * @param {string} source - local path or `http(s)` URL.
 * @returns {string | null} the extension MIME type, or `null`.
 * @function extMime
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function extMime(source: string): string | null {
  const ext = /^https?:\/\//i.test(source)
    ? extname(new URL(source).pathname).toLowerCase()
    : extname(source).toLowerCase();
  return MIME_BY_EXT[ext] ?? null;
}

/**
 * @description Resolve a best-effort MIME type, defaulting to JPEG
 * @param {string} source - local path or `http(s)` URL.
 * @returns {string} the extension MIME type, or `image/jpeg`.
 * @function mimeTypeFor
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function mimeTypeFor(source: string): string {
  return extMime(source) ?? "image/jpeg";
}

/**
 * @description Validate image bytes and resolve their MIME type
 * @summary Sniffs the magic bytes and throws when they match no supported
 * image header, so mislabeled non-images cannot reach a provider.
 * @param {Buffer} buffer - image bytes.
 * @param {string} source - path or URL used in the error message.
 * @returns {string} the detected MIME type.
 * @throws {ModlensImageError} when the bytes match no supported image header.
 * @function resolveImageMime
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function resolveImageMime(buffer: Buffer, source: string): string {
  const sniffed = sniffImageMime(buffer);
  if (sniffed) return sniffed;
  throw new ModlensImageError(
    `Content of ${safeSource(source)} does not look like a supported image (its bytes match no known image header). Allowed types: ${[...ALLOWED_MIME].join(", ")}.`
  );
}

function safeSource(source: string): string {
  return /^https?:\/\//i.test(source) ? safeUrl(source) : source;
}

/**
 * @description Read and validate a local image file
 * @summary Stats the file first, rejects non-files and files over the byte
 * limit, then re-checks the actual bytes and sniffs their MIME type.
 * @param {string} filePath - absolute or relative file path.
 * @param {number} [maxBytes=MAX_IMAGE_BYTES] - maximum accepted size in bytes.
 * @returns {Promise<Object>} bytes and MIME type.
 * @throws {ModlensImageError} when the file is missing, not a file, too large or not an image.
 * @function readLocalImage
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function readLocalImage(
  filePath: string,
  maxBytes: number = MAX_IMAGE_BYTES
): Promise<{ bytes: Buffer; mimeType: string }> {
  let info;
  try {
    info = await stat(filePath);
  } catch {
    throw new ModlensImageError(`Input image not found: ${filePath}`);
  }
  if (!info.isFile()) {
    throw new ModlensImageError(`Input is not a file: ${filePath}`);
  }
  if (info.size > maxBytes) {
    throw new ModlensImageError(
      `Image is ${info.size} bytes, over the ${maxBytes}-byte limit: ${filePath}`
    );
  }
  const bytes = await readFile(filePath);
  if (bytes.length > maxBytes) {
    throw new ModlensImageError(
      `Image is ${bytes.length} bytes, over the ${maxBytes}-byte limit: ${filePath}`
    );
  }
  return { bytes, mimeType: resolveImageMime(bytes, filePath) };
}

/**
 * @description Result of one guarded HTTP request
 * @interface HopResponse
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface HopResponse {
  bytes: Buffer;
  contentType?: string;
  location?: string;
  status: number;
}

/**
 * @description Transport used for one guarded image request
 * @summary Injectable so tests can replace the network call while keeping the
 * SSRF guard and redirect handling.
 * @typedef RemoteImageTransport
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export type RemoteImageTransport = (
  url: URL,
  pinned: { hostname: string; address: string; family: number },
  timeoutMs: number,
  maxBytes: number
) => Promise<HopResponse>;

/**
 * @description Perform one guarded HTTP(S) image request
 * @summary Issues a GET with the validated address pinned through a custom
 * `lookup`, so the connection cannot be redirected by a second DNS answer. The
 * declared length is rejected early, streaming enforces the byte cap, and a
 * timeout aborts the request. Redirect responses are returned, not followed.
 * @param {URL} url - validated request URL.
 * @param {Object} pinned - validated target address.
 * @param {number} timeoutMs - request timeout in milliseconds.
 * @param {number} maxBytes - maximum accepted body size in bytes.
 * @returns {Promise<HopResponse>} status, bytes, content type or redirect location.
 * @function requestImageHop
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function requestImageHop(
  url: URL,
  pinned: { hostname: string; address: string; family: number },
  timeoutMs: number,
  maxBytes: number
): Promise<HopResponse> {
  return new Promise<HopResponse>((resolve, reject) => {
    const lookup = (
      _hostname: string,
      options: { all?: boolean },
      callback: (...args: any[]) => void
    ): void => {
      const record = { address: pinned.address, family: pinned.family };
      if (options && options.all) {
        callback(null, [record]);
      } else {
        callback(null, pinned.address, pinned.family);
      }
    };

    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = request(
      url,
      {
        method: "GET",
        headers: {
          accept: "image/*",
          "user-agent": "decaf-harness-modlens",
        },
        agent: false,
        lookup: lookup as any,
        signal: AbortSignal.timeout(timeoutMs),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          const location = res.headers.location;
          res.resume();
          resolve({ status, location: location ?? undefined, bytes: Buffer.alloc(0) });
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(
            new ModlensImageError(
              `Failed to download image (${status}): ${safeUrl(url.toString())}`
            )
          );
          return;
        }

        const declared = Number(res.headers["content-length"]);
        if (Number.isFinite(declared) && declared > maxBytes) {
          res.resume();
          reject(
            new ModlensImageError(
              `Remote image is ${declared} bytes, over the ${maxBytes}-byte limit: ${safeUrl(url.toString())}`
            )
          );
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        let failed = false;
        res.on("data", (chunk: Buffer) => {
          if (failed) return;
          total += chunk.byteLength;
          if (total > maxBytes) {
            failed = true;
            res.destroy();
            reject(
              new ModlensImageError(
                `Remote image exceeds the ${maxBytes}-byte limit: ${safeUrl(url.toString())}`
              )
            );
            return;
          }
          chunks.push(Buffer.from(chunk));
        });
        res.on("end", () => {
          if (failed) return;
          resolve({
            status,
            bytes: Buffer.concat(chunks),
            contentType: res.headers["content-type"],
          });
        });
        res.on("error", (error) => {
          if (failed) return;
          failed = true;
          reject(
            new ModlensImageError(
              `Failed to download image: ${error.message}`
            )
          );
        });
      }
    );

    req.on("error", (error) => {
      const name = (error as NodeJS.ErrnoException).name;
      if (name === "AbortError" || name === "TimeoutError") {
        reject(
          new ModlensImageError(
            `Remote image download timed out after ${timeoutMs} ms: ${safeUrl(url.toString())}`
          )
        );
        return;
      }
      reject(
        new ModlensImageError(
          `Failed to download image: ${error.message}`
        )
      );
    });
    req.end();
  });
}

/**
 * @description Download a remote image through the SSRF and content gates
 * @summary Normalizes the URL, validates every hop before contacting it, pins
 * the validated address, follows redirects up to {@link MAX_REDIRECTS},
 * enforces the byte cap and sniffs the final bytes. No private or reserved
 * target is ever contacted.
 * @param {string} input - remote image URL.
 * @param {number} timeoutMs - per-hop timeout in milliseconds.
 * @param {number} [maxBytes=MAX_IMAGE_BYTES] - maximum accepted size in bytes.
 * @param {RemoteImageTransport} [transport=requestImageHop] - transport override.
 * @returns {Promise<Object>} bytes and MIME type.
 * @throws {ModlensBlockedTargetError} when a hop targets a blocked or private address.
 * @throws {ModlensImageError} when the URL, redirect, status, size or bytes are invalid.
 * @mermaid
 * sequenceDiagram
 *   autonumber
 *   participant F as fetchRemoteImage
 *   participant N as assertSafeRemoteTarget
 *   participant D as DNS
 *   participant T as transport
 *   F->>F: normalizeRemoteImageUrl(input)
 *   loop hop = 0..MAX_REDIRECTS
 *     F->>N: assertSafeRemoteTarget(current)
 *     activate N
 *     N->>D: lookup(hostname)
 *     D-->>N: addresses
 *     N->>N: reject blocked hostnames and private ranges
 *     N-->>F: pinned {hostname,address,family}
 *     deactivate N
 *     F->>T: requestImageHop(current, pinned)
 *     activate T
 *     T-->>F: HopResponse
 *     deactivate T
 *     alt redirect
 *       F->>F: re-normalize location, next hop
 *     else 2xx bytes
 *       F->>F: enforce maxBytes + resolveImageMime
 *       F-->>F: bytes + mimeType
 *     end
 *   end
 * @function fetchRemoteImage
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function fetchRemoteImage(
  input: string,
  timeoutMs: number,
  maxBytes: number = MAX_IMAGE_BYTES,
  transport: RemoteImageTransport = requestImageHop
): Promise<{ bytes: Buffer; mimeType: string }> {
  let current = normalizeRemoteImageUrl(input);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const pinned = await assertSafeRemoteTarget(current);
    const response = await transport(current, pinned, timeoutMs, maxBytes);

    if (response.status >= 300 && response.status < 400) {
      if (!response.location) {
        throw new ModlensImageError(
          `Redirect response (${response.status}) missing location header: ${safeUrl(current.toString())}`
        );
      }
      if (hop === MAX_REDIRECTS) {
        throw new ModlensImageError(
          `Too many redirects (max ${MAX_REDIRECTS}): ${safeUrl(input)}`
        );
      }
      current = normalizeRemoteImageUrl(
        new URL(response.location, current).toString()
      );
      continue;
    }

    if (response.bytes.length > maxBytes) {
      throw new ModlensImageError(
        `Remote image exceeds the ${maxBytes}-byte limit: ${safeUrl(current.toString())}`
      );
    }

    const mimeType = resolveImageMime(
      response.bytes,
      safeUrl(current.toString())
    );
    return { bytes: response.bytes, mimeType };
  }

  throw new ModlensImageError(
    `Too many redirects (max ${MAX_REDIRECTS}): ${safeUrl(input)}`
  );
}

/**
 * @description Test whether a source is an `http(s)` URL
 * @param {string} value - candidate source.
 * @returns {boolean} `true` for `http://` or `https://` values.
 * @function isRemoteSource
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function isRemoteSource(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

/**
 * @description Load an image from a local path, `file://` URL or remote URL
 * @summary Trims the input, chooses the local or guarded remote path, and
 * returns a {@link ModlensImage} with its original source, kind, bytes and
 * detected MIME type. Remote loading is refused when
 * `allowRemoteImages` is explicitly `false`.
 * @param {string} input - image path, `file://` URL or `http(s)` URL.
 * @param {Object} [options={}] - fetch gates and limits.
 * @returns {Promise<ModlensImage>} the loaded image.
 * @throws {ModlensValidationError} when the input is empty.
 * @throws {ModlensImageError} when remote images are disabled or the image is invalid.
 * @function loadImage
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { loadImage } from "@decaf-ts/harness-modlens";
 *
 * const image = await loadImage("/tmp/chart.png");
 * console.log(image.kind); // "local"
 * ```
 */
export async function loadImage(
  input: string,
  options: {
    allowRemoteImages?: boolean;
    timeoutMs?: number;
    maxBytes?: number;
  } = {}
): Promise<ModlensImage> {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ModlensValidationError("An image path or URL is required.");
  }

  const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;
  let kind: ModlensImageKind;
  let source: string;

  if (isRemoteSource(trimmed)) {
    if (options.allowRemoteImages === false) {
      throw new ModlensImageError(
        "Remote image URLs are disabled. Download the image and pass its local path."
      );
    }
    kind = "remote";
    source = trimmed;
    const image = await fetchRemoteImage(
      trimmed,
      options.timeoutMs ?? 180_000,
      maxBytes
    );
    return { source, kind, bytes: image.bytes, mimeType: image.mimeType };
  }

  kind = "local";
  source = /^file:\/\//i.test(trimmed)
    ? fileURLToPath(trimmed)
    : trimmed;
  const image = await readLocalImage(source, maxBytes);
  return { source, kind, bytes: image.bytes, mimeType: image.mimeType };
}
