import "reflect-metadata";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Logging } from "@decaf-ts/logging";
import type { MaybeContextualArg } from "@decaf-ts/core";
import type {
  AgentDefaultModelConfig,
  AgentDefaultModelRegistry,
} from "../core/agent/agent-default-model";
import { HarnessError, asHarnessError } from "../../shared/errors";
import type { PromptSection } from "../core/prompt/SystemPromptService";
import type { PluginLoaderService } from "../plugins/PluginLoaderService";
import { clonePluginConfig, isPlainConfigObject } from "../plugins/config";
import type { SettingsService } from "./services/SettingsService";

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
    uninstalled?: string[];
    config?: Record<string, Record<string, unknown>>;
  };
  /**
   * Default model selection for agents, with optional per-agent overrides.
   * An invalid selection fails boot with `ConfigurationError`.
   */
  agentDefaultModel?: AgentDefaultModelConfig;
}

/**
 * @description Dependencies required to apply a patch overlay
 * @interface HarnessPatchTargets
 * @category Server
 */
export interface HarnessPatchTargets {
  settings: SettingsService;
  loader: PluginLoaderService;
  /** Optional agent default-model registry updated by the overlay. */
  agentDefaultModel?: AgentDefaultModelRegistry;
}

interface PatchLog {
  info: (message: string, meta?: Record<string, any>) => void;
  debug: (message: string) => void;
}

/**
 * @description Canonicalize a patch overlay
 * @summary Trims and deduplicates plugin name lists while preserving order,
 * drops empty prompt/settings sections, and copies the agent default model.
 * A round-trip through {@link readHarnessPatch} and {@link writeHarnessPatch}
 * yields the same normalized document.
 * @param {HarnessPatch} patch - the overlay to normalize.
 * @return {HarnessPatch} a detached normalized overlay.
 * @function normalizeHarnessPatch
 * @category Server
 */
export function normalizeHarnessPatch(patch: HarnessPatch): HarnessPatch {
  const normalized: HarnessPatch = {};
  if (patch.prompt?.sections?.length) {
    normalized.prompt = { sections: patch.prompt.sections.map((entry) => ({ ...entry })) };
  }
  if (patch.settings && Object.keys(patch.settings).length) {
    normalized.settings = { ...patch.settings };
  }
  const enable = normalizeNameList(patch.plugins?.enable);
  const disable = normalizeNameList(patch.plugins?.disable);
  const uninstalled = normalizeNameList(patch.plugins?.uninstalled);
  const config = normalizePluginConfigMap(patch.plugins?.config);
  if (
    enable.length ||
    disable.length ||
    uninstalled.length ||
    Object.keys(config).length
  ) {
    normalized.plugins = {
      ...(enable.length ? { enable } : {}),
      ...(disable.length ? { disable } : {}),
      ...(uninstalled.length ? { uninstalled } : {}),
      ...(Object.keys(config).length ? { config } : {}),
    };
  }
  if (patch.agentDefaultModel) {
    const model = patch.agentDefaultModel;
    const agents: AgentDefaultModelConfig["agents"] = {};
    for (const [agentId, selection] of Object.entries(model.agents ?? {})) {
      const id = agentId.trim();
      const value = (selection?.model ?? "").trim();
      if (!id || !value) continue;
      agents[id] = {
        ...(selection?.provider?.trim()
          ? { provider: selection.provider.trim() }
          : {}),
        model: value,
      };
    }
    const provider = model.provider?.trim();
    const modelId = model.model?.trim();
    if (provider || modelId || Object.keys(agents).length) {
      normalized.agentDefaultModel = {
        ...(provider ? { provider } : {}),
        ...(modelId ? { model: modelId } : {}),
        ...(Object.keys(agents).length ? { agents } : {}),
      };
    }
  }
  return normalized;
}

/**
 * Plugin packages that changed name. An overlay written before the change still holds the old one, and
 * a name in `enable` that is not installed stops the boot.
 */
const RENAMED_PLUGINS: ReadonlyMap<string, string> = new Map([
  ["@decaf-ts/harness-settings", "@decaf-ts/harness-core"],
]);

function normalizeNameList(values?: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values ?? []) {
    const given = typeof value === "string" ? value.trim() : "";
    const name = RENAMED_PLUGINS.get(given) ?? given;
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

function normalizePluginConfigMap(
  values?: Record<string, Record<string, unknown>>
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  if (values === undefined) return out;
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new HarnessError(
      "Harness patch `plugins.config` must be an object keyed by plugin name",
      "HarnessPatchError",
      400
    );
  }
  for (const [rawName, rawConfig] of Object.entries(values)) {
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || !isPlainConfigObject(rawConfig)) {
      throw new HarnessError(
        "Harness patch `plugins.config` values must be JSON objects keyed by plugin name",
        "HarnessPatchError",
        400
      );
    }
    out[name] = clonePluginConfig(rawConfig, `plugins.config.${name}`);
  }
  return out;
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
  return normalizeHarnessPatch(parsed as HarnessPatch);
}

/**
 * @description Persist a patch overlay atomically
 * @summary Normalizes and validates the overlay, writes it beside the target
 * path, then renames it into place so a crash cannot leave a half-written
 * config. A round-trip with {@link readHarnessPatch} returns the same document.
 * @param {string} path - the overlay path.
 * @param {HarnessPatch} patch - the overlay to write.
 * @return {Promise<HarnessPatch>} the normalized overlay that was written.
 * @function writeHarnessPatch
 * @category Server
 */
export async function writeHarnessPatch(
  path: string,
  patch: HarnessPatch
): Promise<HarnessPatch> {
  const normalized = normalizeHarnessPatch(patch);
  assertPatchShape(normalized);
  const body = `${JSON.stringify(normalized, null, 2)}\n`;
  const temporary = `${path}.${process.pid}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(temporary, body, { encoding: "utf8", mode: 0o600 });
  await rename(temporary, path);
  return normalized;
}

/**
 * @description Update an existing patch overlay in place
 * @summary Reads the current overlay (or an empty one), applies `change`, then
 * writes the result with {@link writeHarnessPatch}. The mutator receives a
 * detached copy so callers cannot mutate the stored object accidentally.
 * @param {string} path - the overlay path.
 * @param {function(HarnessPatch): HarnessPatch} change - derives the next overlay.
 * @param {PatchLog} log - the bootstrap logger.
 * @return {Promise<HarnessPatch>} the normalized overlay that was written.
 * @function updateHarnessPatch
 * @category Server
 */
export async function updateHarnessPatch(
  path: string,
  change: (current: HarnessPatch) => HarnessPatch,
  log: PatchLog
): Promise<HarnessPatch> {
  const current = (await readHarnessPatch(path, log)) ?? {};
  const next = change(normalizeHarnessPatch(current));
  return writeHarnessPatch(path, next);
}

/**
 * @description Set a plugin's enabled state in a patch overlay
 * @summary Enabling removes the name from `plugins.disable` and adds it to
 * `plugins.enable`; disabling does the inverse. The disable list wins at boot,
 * so a name present in both is normalized to disabled.
 * @param {HarnessPatch} patch - the overlay to update.
 * @param {string} name - the plugin package name.
 * @param {boolean} enabled - the desired state.
 * @return {HarnessPatch} the updated overlay.
 * @function patchSetPluginEnabled
 * @category Server
 */
export function patchSetPluginEnabled(
  patch: HarnessPatch,
  name: string,
  enabled: boolean
): HarnessPatch {
  const plugin = name.trim();
  if (!plugin) return patch;
  const enable = normalizeNameList(patch.plugins?.enable).filter(
    (entry) => entry !== plugin
  );
  const disable = normalizeNameList(patch.plugins?.disable).filter(
    (entry) => entry !== plugin
  );
  if (enabled) enable.push(plugin);
  else disable.push(plugin);
  return normalizeHarnessPatch({
    ...patch,
    plugins: { ...patch.plugins, enable, disable },
  });
}

/**
 * @description Set a plugin's logical uninstall state in a patch overlay
 * @summary Uninstalling adds the name to `plugins.uninstalled` and removes it
 * from the enable/disable lists; installing clears the name from the
 * uninstalled list.
 * @param {HarnessPatch} patch - the overlay to update.
 * @param {string} name - the plugin package name.
 * @param {boolean} uninstalled - whether the plugin is logically uninstalled.
 * @return {HarnessPatch} the updated overlay.
 * @function patchSetPluginUninstalled
 * @category Server
 */
export function patchSetPluginUninstalled(
  patch: HarnessPatch,
  name: string,
  uninstalled: boolean
): HarnessPatch {
  const plugin = name.trim();
  if (!plugin) return patch;
  const enable = normalizeNameList(patch.plugins?.enable).filter(
    (entry) => entry !== plugin
  );
  const disable = normalizeNameList(patch.plugins?.disable).filter(
    (entry) => entry !== plugin
  );
  const list = normalizeNameList(patch.plugins?.uninstalled).filter(
    (entry) => entry !== plugin
  );
  if (uninstalled) list.push(plugin);
  return normalizeHarnessPatch({
    ...patch,
    plugins: { enable, disable, uninstalled: list },
  });
}

/**
 * @description Apply a patch overlay
 * @summary Applies settings, folds the overlay plugin lists into the loader's
 * persisted overlay state (strict disabled-wins; `plugins.disable` beats
 * `plugins.enable`, uninstalled names are skipped, and the immutable boot
 * kill-switch always wins), applies plugin config overrides, and updates the
 * agent default model.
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
  const uninstalled = new Set(patch.plugins?.uninstalled ?? []);
  const disable = (patch.plugins?.disable ?? []).filter(
    (name) => !uninstalled.has(name)
  );
  const disableSet = new Set(disable);
  const enable = (patch.plugins?.enable ?? []).filter(
    (name) => !uninstalled.has(name) && !disableSet.has(name)
  );
  await targets.loader.applyPatchOverlay(
    { enable, disable, uninstalled: [...uninstalled] },
    ...args
  );
  for (const [name, config] of Object.entries(patch.plugins?.config ?? {})) {
    if (uninstalled.has(name)) continue;
    if (
      typeof targets.loader.hasPlugin === "function" &&
      !targets.loader.hasPlugin(name)
    ) {
      Logging.for("HarnessPatchOverlay").warn(
        `Skipping plugin config for "${name}": no single installed plugin matches`
      );
      continue;
    }
    await targets.loader.updateConfig(
      name,
      config,
      { merge: true, persist: false },
      ...args
    );
  }
  if (patch.agentDefaultModel && targets.agentDefaultModel) {
    targets.agentDefaultModel.applyConfig(patch.agentDefaultModel);
  }
}

/**
 * @description Returns a patch with one plugin's configuration entry replaced
 * @param {HarnessPatch} patch - the overlay to update.
 * @param {string} name - plugin package name or manifest id.
 * @param {Record<string, unknown>} config - configuration map; an invalid or
 * empty value removes the plugin's entry.
 * @return {HarnessPatch} a normalized copy of the overlay.
 * @function patchSetPluginConfig
 */
export function patchSetPluginConfig(
  patch: HarnessPatch,
  name: string,
  config: Record<string, unknown>
): HarnessPatch {
  const plugin = name.trim();
  if (!plugin) return patch;
  const configMap = { ...(patch.plugins?.config ?? {}) };
  if (!config || !isPlainConfigObject(config)) {
    delete configMap[plugin];
  } else {
    configMap[plugin] = clonePluginConfig(config, `plugins.config.${plugin}`);
  }
  return normalizeHarnessPatch({
    ...patch,
    plugins: { ...patch.plugins, config: configMap },
  });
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
    if (
      !patch.plugins ||
      typeof patch.plugins !== "object" ||
      Array.isArray(patch.plugins)
    ) {
      throw new HarnessError(
        "Harness patch `plugins` must be an object",
        "HarnessPatchError",
        400
      );
    }
    for (const key of ["enable", "disable", "uninstalled"] as const) {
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
    if (patch.plugins.config !== undefined) {
      const config = patch.plugins.config;
      if (
        !config ||
        typeof config !== "object" ||
        Array.isArray(config)
      ) {
        throw new HarnessError(
          "Harness patch `plugins.config` must be an object keyed by plugin name",
          "HarnessPatchError",
          400
        );
      }
      for (const [name, value] of Object.entries(config)) {
        if (!name.trim() || !isPlainConfigObject(value)) {
          throw new HarnessError(
            "Harness patch `plugins.config` values must be JSON objects keyed by plugin name",
            "HarnessPatchError",
            400
          );
        }
      }
    }
  }
  if (patch.agentDefaultModel !== undefined) {
    const model = patch.agentDefaultModel;
    if (!model || typeof model !== "object" || Array.isArray(model)) {
      throw new HarnessError(
        "Harness patch `agentDefaultModel` must be an object",
        "HarnessPatchError",
        400
      );
    }
    for (const key of ["provider", "model"] as const) {
      const value = model[key];
      if (value !== undefined && typeof value !== "string") {
        throw new HarnessError(
          `Harness patch \`agentDefaultModel.${key}\` must be a string`,
          "HarnessPatchError",
          400
        );
      }
    }
    if (model.agents !== undefined) {
      if (
        !model.agents ||
        typeof model.agents !== "object" ||
        Array.isArray(model.agents)
      ) {
        throw new HarnessError(
          "Harness patch `agentDefaultModel.agents` must be an object",
          "HarnessPatchError",
          400
        );
      }
      for (const [agentId, selection] of Object.entries(model.agents)) {
        if (
          !agentId.trim() ||
          !selection ||
          typeof selection !== "object" ||
          Array.isArray(selection) ||
          typeof selection.model !== "string" ||
          !selection.model.trim() ||
          (selection.provider !== undefined &&
            typeof selection.provider !== "string")
        ) {
          throw new HarnessError(
            "Harness patch `agentDefaultModel.agents` values must be { model, provider? }",
            "HarnessPatchError",
            400
          );
        }
      }
    }
  }
}
