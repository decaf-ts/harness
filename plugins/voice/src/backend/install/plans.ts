/**
 * @module harness-voice/backend/install/plans
 * @description The install plans of the models, the engines and the graphics packs
 * @summary Built only from the catalogue: nothing of a request takes part.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  VOICE_ENGINE_PACKAGES,
  VOICE_GPU_PACKS,
  type VoiceGpuVariant,
  type VoiceLocalEngine,
  type VoiceModel,
  type VoicePackage,
} from "../../shared/catalog.js";
import type { VoiceInstallPlan } from "./installer.js";

const MAX_PACKAGE_BYTES = 400 * 1024 * 1024;

/** Installer id of the plan of a model. */
export const modelPlanId = (id: string): string => `voice.model.${id}`;
/** Installer id of the plan of an engine. */
export const enginePlanId = (engine: VoiceLocalEngine): string => `voice.engine.${engine}`;
/** Installer id of the plan of the pack of a driver. */
export const gpuPlanId = (variant: VoiceGpuVariant): string => `voice.gpu.${variant}`;
/** Folder of an engine inside `externals`. */
export const engineFolder = (engine: VoiceLocalEngine): string => `voice/runtime/${engine}`;
/** Folder of the pack of one driver inside `externals`. */
export const gpuFolder = (variant: VoiceGpuVariant): string => `voice/gpu/${variant}`;

/**
 * @description Runs a few lines in a process apart, so a native library never loads in the server
 * @param {string} node - the Node program.
 * @param {string} script - code of the child; it gets `value` as `process.argv[1]`.
 * @param {string} value - path handed to the script.
 * @param {NodeJS.ProcessEnv} env - scrubbed environment of the child.
 * @return {Promise<void>} rejects with what the child said when it does not end with 0.
 */
export function checkLoad(node: string, script: string, value: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(node, ["-e", script, value], { stdio: ["ignore", "ignore", "pipe"], env, timeout: 30_000 });
    let said = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => (said = (said + chunk).slice(-4000)));
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(said || `exit ${code}`))));
  });
}

function archive(pack: VoicePackage): Extract<VoiceInstallPlan, { downloads: unknown }>["downloads"][number] {
  const file = `${pack.name.split("/").pop()}-${pack.version}.tgz`;
  return {
    url: `https://registry.npmjs.org/${pack.name}/-/${file}`,
    hash: { sha512: pack.sha512 },
    maxBytes: MAX_PACKAGE_BYTES,
    archive: "tgz",
    strip: 1,
    into: `node_modules/${pack.name}`,
  };
}

/** The files of one model, checked by size and SHA-256. */
export function modelPlan(model: VoiceModel): VoiceInstallPlan {
  return {
    id: modelPlanId(model.id),
    destination: model.folder,
    downloads: model.files.map((file) => ({
      url: `${model.url}${file.name}`,
      hash: { sha256: file.sha256 },
      bytes: file.bytes,
      maxBytes: file.bytes,
    })),
  };
}

/** The wrapper of an engine beside its platform package; `undefined` when there is no build. */
export function enginePlan(
  engine: VoiceLocalEngine,
  platform: string,
  arch: string,
  env: NodeJS.ProcessEnv
): VoiceInstallPlan | undefined {
  const { wrapper, platforms } = VOICE_ENGINE_PACKAGES[engine];
  const build = platforms[`${platform}-${arch}`];
  if (!build) return undefined;
  return {
    id: enginePlanId(engine),
    destination: engineFolder(engine),
    downloads: [archive(wrapper), archive(build)],
    verify: (folder) =>
      checkLoad(process.execPath, "require(process.argv[1])", join(folder, "node_modules", wrapper.name), env),
  };
}

/** The pack of one driver, loaded once in a process apart before it counts as installed. */
export function gpuPlan(
  variant: VoiceGpuVariant,
  platform: string,
  arch: string,
  load: (entry: string) => Promise<void>
): Extract<VoiceInstallPlan, { downloads: unknown }> | undefined {
  const pack = VOICE_GPU_PACKS[`${platform}-${arch}`]?.[variant];
  if (!pack) return undefined;
  return {
    id: gpuPlanId(variant),
    destination: gpuFolder(variant),
    downloads: [archive(pack)],
    verify: (folder) => load(join(folder, "node_modules", pack.name, "index.node")),
  };
}
