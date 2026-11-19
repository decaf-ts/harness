import "reflect-metadata";
import { readFile } from "node:fs/promises";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError, asHarnessError } from "../core/errors.js";
import type { PromptSection } from "../core/prompt/SystemPromptService.js";
import type { PluginLoaderService } from "../plugins/PluginLoaderService.js";
import type { SettingsService } from "./services/SettingsService.js";

/**
 * @description User patch overlay applied after profile bundles
 * @summary The overlay lets a user extend a profile without editing code:
 * append prompt sections, merge settings values, and enable or disable
 * installed plugins. Unknown top-level keys are ignored so newer overlays do
 * not break older servers.
 * @interface HarnessPatch
 * @category Server
 */
export interface HarnessPatch {
  prompt?: {
    sections?: PromptSection[];
  };
  settings?: Record<string, any>;
  plugins?: {
    enable?: string[];
    disable?: string[];
  };
}

/**
 * @description Dependencies required to apply a patch overlay
 * @interface HarnessPatchTargets
 * @category Server
 */
export interface HarnessPatchTargets {
  settings: SettingsService;
  loader: PluginLoaderService;
}

interface PatchLog {
  info: (message: string, meta?: Record<string, any>) => void;
  debug: (message: string) => void;
}

/**
 * @description Read the user patch overlay
 * @summary A missing file is not an error; malformed JSON or an invalid shape
 * becomes a `HarnessPatchError`.
 * @param {string} path - the overlay path.
 * @param {PatchLog} log - the bootstrap logger.
 * @return {Promise<HarnessPatch | undefined>} the parsed overlay, if present.
 * @function readHarnessPatch
 * @category Server
 */
export async function readHarnessPatch(
  path: string,
  log: PatchLog
): Promise<HarnessPatch | undefined> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    log.debug(`No harness patch overlay at ${path}`);
    return undefined;
  }
  if (raw.trim().length === 0) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new HarnessError(
      `Harness patch overlay is not valid JSON: ${
        error instanceof Error ? error.message : String(error)
      }`,
      "HarnessPatchError",
      400
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HarnessError(
      "Harness patch overlay must be a JSON object",
      "HarnessPatchError",
      400
    );
  }
  assertPatchShape(parsed as HarnessPatch);
  log.info(`Loaded harness patch overlay from ${path}`);
  return parsed as HarnessPatch;
}

/**
 * @description Apply a patch overlay
 * @param {HarnessPatch} patch - the overlay to apply.
 * @param {HarnessPatchTargets} targets - the settings and plugin services.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {Promise<void>}
 * @function applyHarnessPatch
 * @category Server
 */
export async function applyHarnessPatch(
  patch: HarnessPatch,
  targets: HarnessPatchTargets,
  ...args: MaybeContextualArg<any>
): Promise<void> {
  if (patch.settings && Object.keys(patch.settings).length) {
    await targets.settings.update(patch.settings, ...args);
  }
  for (const name of patch.plugins?.disable ?? []) {
    await targets.loader.disable(name, ...args);
  }
  for (const name of patch.plugins?.enable ?? []) {
    await targets.loader.enable(name, ...args);
  }
}

/**
 * @description Apply only the patch prompt sections
 * @summary Prompt registration lives on `SystemPromptService`, which is not a
 * patch target dependency; the bootstrap passes it explicitly so this module
 * does not depend on the server module graph.
 * @param {HarnessPatch} patch - the overlay.
 * @param {Object} prompts - the prompt service (exposes `section(definition, ...args) => () => void`).
 * the prompt service.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {Array<function(): void>} the section disposers.
 * @function applyPatchPromptSections
 * @category Server
 */
export function applyPatchPromptSections(
  patch: HarnessPatch,
  prompts: { section(definition: PromptSection, ...rest: any[]): () => void },
  ...args: MaybeContextualArg<any>
): Array<() => void> {
  const disposers: Array<() => void> = [];
  for (const section of patch.prompt?.sections ?? []) {
    try {
      disposers.push(prompts.section(section, ...args));
    } catch (error) {
      throw asHarnessError(
        error,
        `Harness patch prompt section "${section?.name ?? "unknown"}" failed`,
        "HarnessPatchError"
      );
    }
  }
  return disposers;
}

function assertPatchShape(patch: HarnessPatch): void {
  if (patch.prompt !== undefined) {
    if (!patch.prompt || typeof patch.prompt !== "object") {
      throw new HarnessError(
        "Harness patch `prompt` must be an object",
        "HarnessPatchError",
        400
      );
    }
    const sections = patch.prompt.sections;
    if (
      sections !== undefined &&
      (!Array.isArray(sections) ||
        !sections.every(
          (section) =>
            section &&
            typeof section === "object" &&
            typeof (section as PromptSection).name === "string" &&
            typeof (section as PromptSection).order === "number"
        ))
    ) {
      throw new HarnessError(
        "Harness patch `prompt.sections` must be an array of { name, order, text }",
        "HarnessPatchError",
        400
      );
    }
  }
  if (
    patch.settings !== undefined &&
    (!patch.settings ||
      typeof patch.settings !== "object" ||
      Array.isArray(patch.settings))
  ) {
    throw new HarnessError(
      "Harness patch `settings` must be an object",
      "HarnessPatchError",
      400
    );
  }
  if (patch.plugins !== undefined) {
    for (const key of ["enable", "disable"] as const) {
      const value = patch.plugins[key];
      if (
        value !== undefined &&
        (!Array.isArray(value) ||
          !value.every((entry) => typeof entry === "string"))
      ) {
        throw new HarnessError(
          `Harness patch \`plugins.${key}\` must be an array of plugin names`,
          "HarnessPatchError",
          400
        );
      }
    }
  }
}
