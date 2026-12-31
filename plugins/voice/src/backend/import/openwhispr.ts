/**
 * @module harness-voice/backend/import/openwhispr
 * @description Looks for a file OpenWhispr already downloaded, so a model can be linked instead of downloaded
 * @summary The search lives here only, once for the cards that offer it. A model is linked only when
 * its files exist in the OpenWhispr cache with the catalog size and SHA-256; the link is a symbolic
 * link, so removing the model here never removes OpenWhispr's file. The drivers OpenWhispr ships are
 * whisper.cpp server binaries, not the `@fugood` node-whisper packs this plugin loads, and are never linked.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { VoiceModel } from "../../shared/catalog.js";
import { VoiceError } from "../../shared/errors.js";
import { modelPlanId } from "../install/plans.js";

/** Marker of an installed plan, as the host installer writes it. */
const MARKER = "INSTALLED.json";

/** Why the graphics driver packs of OpenWhispr are never linked. */
export const OPENWHISPR_GPU: { readonly compatible: false; readonly reason: string } = {
  compatible: false,
  reason:
    "OpenWhispr ships whisper.cpp server binaries (bin/whisper-cuda, bin/llama-vulkan), not the @fugood node-whisper packs this plugin loads",
};

/**
 * @description The folder of the OpenWhispr cache on this computer
 * @param {NodeJS.ProcessEnv} [env] - environment to read the cache folder from.
 * @return {string} the absolute path; the folder may not exist.
 * @function openWhisprCacheFolder
 */
export function openWhisprCacheFolder(env: NodeJS.ProcessEnv = process.env): string {
  const base = env["XDG_CACHE_HOME"] || join(env["HOME"] || homedir(), ".cache");
  return join(base, "openwhispr");
}

/** The absolute path of a file, when it is a real file of that size; `undefined` otherwise. */
async function fileOf(path: string, bytes: number): Promise<string | undefined> {
  try {
    const info = await lstat(path);
    // Never follow a link to another file: a link of a previous import would point at itself.
    return info.isFile() && !info.isSymbolicLink() && info.size === bytes ? path : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description Finds the OpenWhispr file of every part of a model, by name and size
 * @param {VoiceModel} model - the catalog model.
 * @param {string} [cache] - OpenWhispr cache folder; the one of this computer by default.
 * @return {Promise<Map<string, string> | null>} file name to source path, or `null` when one is absent.
 * @function findOpenWhisprModel
 */
export async function findOpenWhisprModel(
  model: VoiceModel,
  cache: string = openWhisprCacheFolder()
): Promise<Map<string, string> | null> {
  if (model.engine !== "whisper") return null;
  const folder = join(cache, "whisper-models");
  const found = new Map<string, string>();
  for (const file of model.files) {
    const path = await fileOf(join(folder, file.name), file.bytes);
    if (!path) return null;
    found.set(file.name, path);
  }
  return found;
}

/** SHA-256 of a file, in hex. */
async function sha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/**
 * @description Links the OpenWhispr files of a model into its folder, after checking size and hash
 * @param {VoiceModel} model - the catalog model.
 * @param {string} destination - folder of the model under `externals/models`.
 * @param {string} [cache] - OpenWhispr cache folder; the one of this computer by default.
 * @return {Promise<void>} resolves once the marker is written.
 * @throws {VoiceError} (422) a file is missing, of another size or of another SHA-256.
 * @function importOpenWhisprModel
 */
export async function importOpenWhisprModel(
  model: VoiceModel,
  destination: string,
  cache: string = openWhisprCacheFolder()
): Promise<void> {
  const sources = await findOpenWhisprModel(model, cache);
  if (!sources) {
    throw new VoiceError("OpenWhispr has no matching file for this model", "VoiceImportError", 422);
  }
  for (const file of model.files) {
    const source = sources.get(file.name)!;
    if ((await sha256(source)) !== file.sha256) {
      throw new VoiceError(
        `The OpenWhispr file ${file.name} does not match the catalogue`,
        "VoiceImportError",
        422
      );
    }
  }
  try {
    await mkdir(destination, { recursive: true });
    for (const file of model.files) {
      await symlink(sources.get(file.name)!, join(destination, file.name));
    }
    await writeFile(join(destination, MARKER), JSON.stringify({ id: modelPlanId(model.id) }));
  } catch (error: unknown) {
    // Only the links and the marker are removed; never the files they point at.
    await rm(destination, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}
