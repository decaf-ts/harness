/**
 * @module harness-modlens/backend/services/ModlensSettingsService
 * @description The stored modlens settings, over the environment.
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { ModlensEnvironment } from "../../shared/config";
import { ModlensValidationError } from "../../shared/errors";
import { resolveProvider } from "../providers";
import { DEFAULT_MODLENS_SETTINGS, ModlensSettings, type ModlensSettingsData } from "../../shared/models/ModlensSettings";

/**
 * @description The settings while none was saved
 * @summary Provider keys, addresses and commands are not settings: they stay in the environment.
 * @return {ModlensSettingsData} the environment values, then the defaults.
 * @function modlensSettingsFromEnvironment
 */
export function modlensSettingsFromEnvironment(): ModlensSettingsData {
  const { allowRemoteImages, defaults, providers, tool, prompts, skills } = ModlensEnvironment.modlens;
  const order: unknown = providers.order;
  return {
    id: DEFAULT_MODLENS_SETTINGS.id,
    allowRemoteImages,
    // The environment reads an empty text back as nothing.
    provider: defaults.provider || "",
    model: defaults.model || "",
    timeoutMs: defaults.timeoutMs,
    maxImageBytes: defaults.maxImageBytes,
    // The environment hands an array as a proxy with no iterator: `Array.from` copies it by index.
    providerOrder: typeof order === "string" ? order : Array.from((order as string[] | undefined) ?? []).join(", "),
    geminiApiEnabled: providers.geminiApi.enabled,
    openaiEnabled: providers.openai.enabled,
    anthropicEnabled: providers.anthropic.enabled,
    antigravityEnabled: providers.antigravity.enabled,
    claudeCliEnabled: providers.claudeCli.enabled,
    toolName: tool.name,
    requiresApproval: tool.requiresApproval,
    promptsEnabled: prompts.enabled,
    skillsEnabled: skills.enabled,
  };
}

/** Whether a name is a provider or one of its aliases. */
function isProvider(name: string): boolean {
  try {
    resolveProvider(name.trim().toLowerCase());
    return true;
  } catch {
    return false;
  }
}

type Rule = [accepts: (value: unknown) => boolean, expected: string];

const BOOLEAN: Rule = [(value) => typeof value === "boolean", "a boolean"];
const COUNT: Rule = [(value) => Number.isSafeInteger(value) && (value as number) > 0, "a whole number of at least 1"];

/** What each field accepts. */
const RULES = {
  allowRemoteImages: BOOLEAN,
  geminiApiEnabled: BOOLEAN,
  openaiEnabled: BOOLEAN,
  anthropicEnabled: BOOLEAN,
  antigravityEnabled: BOOLEAN,
  claudeCliEnabled: BOOLEAN,
  requiresApproval: BOOLEAN,
  promptsEnabled: BOOLEAN,
  skillsEnabled: BOOLEAN,
  provider: [(value) => value === "" || (typeof value === "string" && isProvider(value)), "empty or a known provider"],
  model: [(value) => typeof value === "string" && value.length <= 200, "a model of up to 200 characters"],
  timeoutMs: COUNT,
  maxImageBytes: COUNT,
  providerOrder: [
    (value) => typeof value === "string" && value.split(",").every((name) => !name.trim() || isProvider(name)),
    "known providers separated by commas",
  ],
  toolName: [(value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value), "1 to 64 letters, digits, - or _"],
} satisfies Record<string, Rule>;

/**
 * @description Read and save the modlens settings
 * @summary Registered as `harness-modlens-settings`. While no row was saved the environment (then the
 * default) is in force and nothing is written; once saved, the row wins for every field of
 * {@link ModlensSettings}.
 * @class ModlensSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-modlens-settings")
export class ModlensSettingsService extends Service {
  private persistence?: ModelService<ModlensSettings>;
  private readonly listeners = new Set<(next: ModlensSettingsData) => void>();

  constructor() {
    super();
  }

  /**
   * @description The saved settings
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ModlensSettingsData | undefined>} the row, or nothing while none was saved.
   */
  async stored(...args: MaybeContextualArg<any>): Promise<ModlensSettingsData | undefined> {
    const { ctxArgs } = (await this.logCtx(args, "stored", true)).for(this.stored);
    const row = await this.row(...ctxArgs);
    if (!row) return undefined;
    const fallback = modlensSettingsFromEnvironment();
    return Object.fromEntries(
      Object.entries(fallback).map(([field, value]) => [field, (row as any)[field] ?? value])
    ) as unknown as ModlensSettingsData;
  }

  /**
   * @description The settings in force
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ModlensSettingsData>} the saved row, or the environment values.
   */
  async get(...args: MaybeContextualArg<any>): Promise<ModlensSettingsData> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    return (await this.stored(...ctxArgs)) ?? modlensSettingsFromEnvironment();
  }

  /**
   * @description Validate and save some fields
   * @param {unknown} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ModlensSettingsData>} the settings after the change.
   * @throws {ModlensValidationError} (400) for a body that is not an object, an unknown field or a refused value; nothing is saved.
   */
  async update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<ModlensSettingsData> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(this.update);
    if (!isPlainObject(patch)) throw new ModlensValidationError("A settings update requires an object body");
    for (const [field, value] of Object.entries(patch)) {
      if (!Object.hasOwn(RULES, field)) throw new ModlensValidationError(`Unknown modlens settings field "${field}"`);
      const [accepts, expected] = RULES[field as keyof typeof RULES];
      if (!accepts(value)) throw new ModlensValidationError(`${field} must be ${expected}`);
    }
    const exists = await this.row(...ctxArgs);
    const { toolName } = patch as Partial<ModlensSettingsData>;
    // A name another tool holds would leave the plugin without its tool, and fail its next start.
    if (toolName && toolName !== (await this.get(...ctxArgs)).toolName && Service.get<any>("harness-tools").has(toolName, ...ctxArgs)) {
      throw new ModlensValidationError(`toolName "${toolName}" is already used by another tool`);
    }
    const next = { ...(await this.get(...ctxArgs)), ...patch } as ModlensSettingsData;
    const row = new ModlensSettings(next as any);
    await (exists ? this.repo().update(row, ...ctxArgs) : this.repo().create(row, ...ctxArgs));
    log.info("Updated the modlens settings", { fields: Object.keys(patch).sort() });
    for (const listener of [...this.listeners]) {
      try {
        listener(next);
      } catch (error: unknown) {
        // The row is saved; a part that cannot take it now takes it at the next start.
        log.warn("Could not apply the modlens settings", { error: error instanceof Error ? error.message : String(error) });
      }
    }
    return next;
  }

  /**
   * @description Subscribe to saves
   * @param {function(ModlensSettingsData): void} listener - called after each save.
   * @return {function(): void} disposer that unsubscribes the listener.
   */
  onChange(listener: (next: ModlensSettingsData) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async row(...args: MaybeContextualArg<any>): Promise<ModlensSettings | undefined> {
    try {
      return await this.repo().read(DEFAULT_MODLENS_SETTINGS.id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private repo(): ModelService<ModlensSettings> {
    this.persistence ??= ModelService.forModel<ModlensSettings, ModelService<ModlensSettings>>(ModlensSettings);
    return this.persistence;
  }
}
