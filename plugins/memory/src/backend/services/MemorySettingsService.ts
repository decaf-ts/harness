/**
 * @module harness-memory/backend/services/MemorySettingsService
 * @description The stored memory settings, over the environment.
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { MemoryEnvironment } from "../../shared/config";
import { MemoryValidationError } from "../../shared/errors";
import { DEFAULT_MEMORY_SETTINGS, MemorySettings, type MemorySettingsData } from "../../shared/models/MemorySettings";

/**
 * @description The settings while none was saved
 * @return {MemorySettingsData} the environment values, then the defaults.
 * @function memorySettingsFromEnvironment
 */
export function memorySettingsFromEnvironment(): MemorySettingsData {
  const { working, project, crossSession, view, snapshot, tools, skills } = MemoryEnvironment.memory;
  return {
    id: DEFAULT_MEMORY_SETTINGS.id,
    workingEnabled: working.enabled,
    projectEnabled: project.enabled,
    crossSessionEnabled: crossSession.enabled,
    viewEnabled: view.enabled,
    snapshotEnabled: snapshot.enabled,
    viewRoute: tools.viewRoute,
    viewAction: tools.viewAction,
    skillsEnabled: skills.enabled,
    skillsEvolution: skills.evolution,
    skillsCustomRoot: skills.customRoot ?? "",
    maxProjectionCharacters: view.maxProjectionCharacters,
    maxSnapshotCharacters: snapshot.maxCharacters,
  };
}

type Rule = [accepts: (value: unknown) => boolean, expected: string];

const BOOLEAN: Rule = [(value) => typeof value === "boolean", "a boolean"];
const COUNT: Rule = [(value) => Number.isSafeInteger(value) && (value as number) > 0, "a whole number of at least 1"];

/** What each field accepts. */
const RULES = {
  workingEnabled: BOOLEAN,
  projectEnabled: BOOLEAN,
  crossSessionEnabled: BOOLEAN,
  viewEnabled: BOOLEAN,
  snapshotEnabled: BOOLEAN,
  viewRoute: BOOLEAN,
  viewAction: BOOLEAN,
  skillsEnabled: BOOLEAN,
  skillsEvolution: BOOLEAN,
  skillsCustomRoot: [(value) => typeof value === "string" && value.length <= 1024 && !value.includes("\0"), "a folder of up to 1024 characters"],
  maxProjectionCharacters: COUNT,
  maxSnapshotCharacters: COUNT,
} satisfies Record<string, Rule>;

/**
 * @description Read and save the memory settings
 * @summary Registered as `harness-memory-settings`. While no row was saved the environment (then the
 * default) is in force and nothing is written; once saved, the row wins for every field of
 * {@link MemorySettings}.
 * @class MemorySettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-memory-settings")
export class MemorySettingsService extends Service {
  private persistence?: ModelService<MemorySettings>;
  private readonly listeners = new Set<(next: MemorySettingsData) => void>();

  constructor() {
    super();
  }

  /**
   * @description The saved settings
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<MemorySettingsData | undefined>} the row, or nothing while none was saved.
   */
  async stored(...args: MaybeContextualArg<any>): Promise<MemorySettingsData | undefined> {
    const { ctxArgs } = (await this.logCtx(args, "stored", true)).for(this.stored);
    const row = await this.row(...ctxArgs);
    if (!row) return undefined;
    const fallback = memorySettingsFromEnvironment();
    return Object.fromEntries(
      Object.entries(fallback).map(([field, value]) => [field, (row as any)[field] ?? value])
    ) as unknown as MemorySettingsData;
  }

  /**
   * @description The settings in force
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<MemorySettingsData>} the saved row, or the environment values.
   */
  async get(...args: MaybeContextualArg<any>): Promise<MemorySettingsData> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    return (await this.stored(...ctxArgs)) ?? memorySettingsFromEnvironment();
  }

  /**
   * @description Validate and save some fields
   * @param {unknown} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<MemorySettingsData>} the settings after the change.
   * @throws {MemoryValidationError} (400) for a body that is not an object, an unknown field or a refused value; nothing is saved.
   */
  async update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<MemorySettingsData> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(this.update);
    if (!isPlainObject(patch)) throw new MemoryValidationError("A settings update requires an object body");
    for (const [field, value] of Object.entries(patch)) {
      if (!Object.hasOwn(RULES, field)) throw new MemoryValidationError(`Unknown memory settings field "${field}"`);
      const [accepts, expected] = RULES[field as keyof typeof RULES];
      if (!accepts(value)) throw new MemoryValidationError(`${field} must be ${expected}`);
    }
    const exists = await this.row(...ctxArgs);
    const next = { ...(await this.get(...ctxArgs)), ...patch } as MemorySettingsData;
    const row = new MemorySettings(next as any);
    await (exists ? this.repo().update(row, ...ctxArgs) : this.repo().create(row, ...ctxArgs));
    log.info("Updated the memory settings", { fields: Object.keys(patch).sort() });
    for (const listener of [...this.listeners]) {
      try {
        listener(next);
      } catch (error: unknown) {
        // The row is saved; a part that cannot take it now takes it at the next start.
        log.warn("Could not apply the memory settings", { error: error instanceof Error ? error.message : String(error) });
      }
    }
    return next;
  }

  /**
   * @description Subscribe to saves
   * @param {function(MemorySettingsData): void} listener - called after each save.
   * @return {function(): void} disposer that unsubscribes the listener.
   */
  onChange(listener: (next: MemorySettingsData) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async row(...args: MaybeContextualArg<any>): Promise<MemorySettings | undefined> {
    try {
      return await this.repo().read(DEFAULT_MEMORY_SETTINGS.id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private repo(): ModelService<MemorySettings> {
    this.persistence ??= ModelService.forModel<MemorySettings, ModelService<MemorySettings>>(MemorySettings);
    return this.persistence;
  }
}
