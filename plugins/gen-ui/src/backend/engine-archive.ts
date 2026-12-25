/**
 * @module harness-genui/backend/engine-archive
 * @description Fetch one pinned npm-style archive and take the listed files out
 * @summary The bytes are hashed while they arrive and compared with the pinned SHA-512 before
 * anything opens them. Only listed regular files are kept, so a path such as `../x` or a link
 * inside the archive is never written. No npm, no process and no new package.
 */
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { GenuiEngineFailure } from "../shared/errors";

/**
 * @description Download one archive and check its integrity
 * @param {string} url - fixed address; a redirect is refused.
 * @param {string} integrity - `sha512-<base64>`.
 * @param {number} maxBytes - refused above this size.
 * @param {AbortSignal} signal - cancels the download.
 * @param {function(number): void} [onBytes] - called with the size of each piece.
 * @returns {Promise<Buffer>} the verified archive.
 * @throws {GenuiEngineFailure} `network`, `too-large` or `integrity`.
 */
export async function fetchEngineArchive(
  url: string,
  integrity: string,
  maxBytes: number,
  signal: AbortSignal,
  onBytes?: (bytes: number) => void
): Promise<Buffer> {
  const hash = createHash("sha512");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    const response = await fetch(url, { redirect: "error", signal });
    if (!response.ok || !response.body) {
      throw new GenuiEngineFailure("network", `The host answered ${response.status}`);
    }
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > maxBytes) throw new GenuiEngineFailure("too-large", "The archive is too large");
      hash.update(chunk);
      chunks.push(chunk);
      onBytes?.(chunk.length);
    }
  } catch (error: unknown) {
    signal.throwIfAborted();
    if (error instanceof GenuiEngineFailure) throw error;
    throw new GenuiEngineFailure("network", "The download failed");
  }
  if (`sha512-${hash.digest("base64")}` !== integrity) {
    throw new GenuiEngineFailure("integrity", "The archive is not the pinned one");
  }
  return Buffer.concat(chunks);
}

/**
 * @description Read the listed files of a `.tgz` whose entries sit under `package/`
 * @param {Buffer} archive - verified archive.
 * @param {readonly string[]} paths - files to keep, relative to `package/`.
 * @param {number} maxBytes - refused above this unpacked size.
 * @returns {Map<string, Buffer>} bytes by listed path.
 * @throws {GenuiEngineFailure} `too-large`, or `failed` when a listed file is missing.
 */
export function readEngineArchive(
  archive: Buffer,
  paths: readonly string[],
  maxBytes: number
): Map<string, Buffer> {
  let tar: Buffer;
  try {
    tar = gunzipSync(archive, { maxOutputLength: maxBytes });
  } catch (error: unknown) {
    const large = (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE";
    throw new GenuiEngineFailure(large ? "too-large" : "failed", "The archive cannot be unpacked");
  }
  const wanted = new Map(paths.map((path) => [`package/${path}`, path]));
  const found = new Map<string, Buffer>();
  const field = (at: number, from: number, to: number) =>
    tar.toString("utf8", at + from, at + to).split("\0", 1)[0];
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const size = parseInt(field(at, 124, 136).trim() || "0", 8);
    if (!Number.isFinite(size) || size < 0) {
      throw new GenuiEngineFailure("failed", "The archive is damaged");
    }
    const prefix = field(at, 345, 500);
    const name = `${prefix ? `${prefix}/` : ""}${field(at, 0, 100)}`;
    const type = field(at, 156, 157);
    const path = wanted.get(name);
    if (path !== undefined && (type === "" || type === "0")) {
      found.set(path, tar.subarray(at + 512, at + 512 + size));
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  const missing = paths.find((path) => !found.has(path));
  if (missing) throw new GenuiEngineFailure("failed", `The archive has no ${missing}`);
  return found;
}
