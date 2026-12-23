/**
 * @module harness/core/externals/download
 * @description Downloads and unpacks the files of an install plan
 * @summary Only `https`, redirects included. A file goes to disk while its size and hash are
 * counted; an archive is unpacked aside and only the wanted files move into place.
 */
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { chmod, lstat, mkdir, readdir, readlink, rename } from "node:fs/promises";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import type { InstallErrorCode } from "../../../shared/externals";
import { HarnessError } from "../../../shared/errors";
import type { InstallDownload } from "./types";

const REDIRECTS = [301, 302, 303, 307, 308];
const MAX_REDIRECTS = 10;
const MAX_CHECKSUMS_BYTES = 1024 * 1024;

/** A failed step of an install, told to the screen only by its code. */
export class InstallFailure extends HarnessError {
  constructor(readonly reason: InstallErrorCode) {
    super(`The install failed: ${reason}`, "InstallFailure", 500);
  }
}

/** Whether `address` is a well formed `https` address. */
export function isHttps(address: string): boolean {
  return URL.canParse(address) && new URL(address).protocol === "https:";
}

/** Whether the relative path `path` stays inside `root`. */
export function isInside(root: string, path: string): boolean {
  const out = relative(root, resolve(root, path));
  return out !== "" && out !== ".." && !out.startsWith(`..${sep}`) && !isAbsolute(out);
}

/** The name a file without `archive` is stored under. */
export function fileName(download: InstallDownload): string {
  if ("asset" in download.hash) return download.hash.asset;
  return decodeURIComponent(posix.basename(new URL(download.url).pathname));
}

async function open(address: string, request: typeof fetch, signal: AbortSignal): Promise<Response> {
  let url = address;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isHttps(url)) break;
    const response = await request(url, { redirect: "manual", signal }).catch(() => {
      throw new InstallFailure("network");
    });
    if (REDIRECTS.includes(response.status)) {
      const next = response.headers.get("location");
      await response.body?.cancel();
      if (!next) break;
      url = new URL(next, url).href;
      continue;
    }
    if (!response.ok || !response.body) break;
    return response;
  }
  throw new InstallFailure("network");
}

async function expectedHash(
  download: InstallDownload,
  request: typeof fetch,
  signal: AbortSignal
): Promise<{ algorithm: string; hex: string }> {
  const { hash } = download;
  if ("sha256" in hash) return { algorithm: "sha256", hex: hash.sha256.toLowerCase() };
  if ("sha512" in hash) return { algorithm: "sha512", hex: hash.sha512.toLowerCase() };
  const response = await open(hash.checksumsUrl, request, signal);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of Readable.fromWeb(response.body as never)) {
    size += (chunk as Buffer).length;
    if (size > MAX_CHECKSUMS_BYTES) throw new InstallFailure("too-large");
    chunks.push(chunk as Buffer);
  }
  const line = Buffer.concat(chunks)
    .toString("utf8")
    .split("\n")
    .map((text) => text.trim().split(/\s+/))
    .find(([, name]) => name === hash.asset || name === `*${hash.asset}`);
  if (!line) throw new InstallFailure("integrity");
  return { algorithm: "sha256", hex: (line[0] as string).toLowerCase() };
}

/**
 * @description Downloads one file of a plan to disk and checks its size and hash
 * @param {InstallDownload} download - the file.
 * @param {string} target - path written.
 * @param {typeof fetch} request - the fetch used.
 * @param {AbortSignal} signal - stops the download.
 * @param {function(number): void} onShare - share of this file received, 0 to 1.
 * @throws {InstallFailure} `network`, `too-large` or `integrity`.
 * @function downloadFile
 */
export async function downloadFile(
  download: InstallDownload,
  target: string,
  request: typeof fetch,
  signal: AbortSignal,
  onShare: (share: number) => void
): Promise<void> {
  const expected = await expectedHash(download, request, signal);
  const response = await open(download.url, request, signal);
  const limit = Math.min(download.bytes ?? download.maxBytes, download.maxBytes);
  const total = download.bytes ?? Number(response.headers.get("content-length") ?? 0);
  const hash = createHash(expected.algorithm);
  let size = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > limit) return done(new InstallFailure("too-large"));
      hash.update(chunk);
      if (total > 0) onShare(Math.min(1, size / total));
      done(null, chunk);
    },
  });
  const source = Readable.fromWeb(response.body as never);
  // A connection that drops is the network's fault; any other error keeps its own code.
  let dropped = false;
  source.once("error", () => (dropped = true));
  await pipeline(source, count, createWriteStream(target), { signal }).catch((error: unknown) => {
    throw dropped && !(error instanceof InstallFailure) ? new InstallFailure("network") : error;
  });
  if ((download.bytes !== undefined && size !== download.bytes) || hash.digest("hex") !== expected.hex) {
    throw new InstallFailure("integrity");
  }
}

function extractor(archive: string, into: string, zip: boolean): Promise<number> {
  // GNU tar cannot read zip; the tar of Windows and macOS can.
  const [command, args] =
    zip && process.platform === "linux"
      ? ["unzip", ["-q", archive, "-d", into]]
      : ["tar", ["-xf", archive, "-C", into]];
  return new Promise((done) => {
    const child = spawn(command as string, args as string[], { stdio: "ignore" });
    child.once("error", () => done(1));
    child.once("close", (code) => done(code ?? 1));
  });
}

/** Files and links under `folder`, as `/` separated paths; links are never followed. */
async function walk(folder: string, prefix = ""): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(join(folder, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await walk(folder, path)));
    else if (entry.isFile() || entry.isSymbolicLink()) found.push(path);
  }
  return found;
}

/**
 * @description Unpacks an archive and moves its wanted files into a folder
 * @param {InstallDownload} download - the file, for `archive`, `strip` and `keep`.
 * @param {string} archive - the downloaded archive.
 * @param {string} scratch - empty folder used while unpacking.
 * @param {string} folder - where the files stay.
 * @throws {InstallFailure} `extract` when it does not open, a wanted file is missing, or a
 * link points outside the folder.
 * @function unpack
 */
export async function unpack(
  download: InstallDownload,
  archive: string,
  scratch: string,
  folder: string
): Promise<void> {
  await mkdir(scratch, { recursive: true });
  if ((await extractor(archive, scratch, download.archive === "zip")) !== 0) {
    throw new InstallFailure("extract");
  }
  const wanted = download.keep && new Set(download.keep);
  for (const path of await walk(scratch)) {
    const name = path.split("/").slice(download.strip ?? 0).join("/");
    if (!name || (wanted && !wanted.delete(name))) continue;
    const source = join(scratch, path);
    const target = join(folder, name);
    const info = await lstat(source);
    if (info.isSymbolicLink()) {
      const to = resolve(dirname(target), await readlink(source));
      if (!isInside(folder, to)) throw new InstallFailure("extract");
    }
    await mkdir(dirname(target), { recursive: true });
    await rename(source, target);
    if (info.isFile() && info.mode & 0o100) await chmod(target, 0o755);
  }
  if (wanted?.size) throw new InstallFailure("extract");
}
