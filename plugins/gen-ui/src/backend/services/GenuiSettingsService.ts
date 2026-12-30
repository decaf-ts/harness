/**
 * @module harness-genui/backend/services/GenuiSettingsService
 * @description The stored genui settings, over the environment.
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { GenuiEnvironment } from "../../shared/config";
import { GenuiValidationError } from "../../shared/errors";
import { DEFAULT_GENUI_SETTINGS, GenuiSettings, type GenuiSettingsData } from "../../shared/models/GenuiSettings";

/**
 * @description The settings while none was saved
 * @return {GenuiSettingsData} the environment values, then the defaults.
 * @function genuiSettingsFromEnvironment
 */
export function genuiSettingsFromEnvironment(): GenuiSettingsData {
  const { fence, tools, actions, assets, surface } = GenuiEnvironment.genui;
  return {
    id: DEFAULT_GENUI_SETTINGS.id,
    fenceSection: fence.section === false ? "off" : fence.section,
    fenceFeedback: fence.feedback,
    renderUi: tools.renderUi,
    validate: tools.validate,
    actions: actions.enabled,
    assets: assets.enabled,
    surface: surface.enabled,
  };
}

type Rule = [accepts: (value: unknown) => boolean, expected: string];

const BOOLEAN: Rule = [(value) => typeof value === "boolean", "a boolean"];

/** What each field accepts. */
const RULES = {
  fenceSection: [(value) => ["full", "minimal", "off"].includes(value as string), '"full", "minimal" or "off"'],
  fenceFeedback: BOOLEAN,
  renderUi: BOOLEAN,
  validate: BOOLEAN,
  actions: BOOLEAN,
  assets: BOOLEAN,
  surface: BOOLEAN,
} satisfies Record<string, Rule>;

/**
 * @description Read and save the genui settings
 * @summary Registered as `harness-genui-settings`. While no row was saved the environment (then the
 * default) is in force and nothing is written; once saved, the row wins for every field of
 * {@link GenuiSettings}.
 * @class GenuiSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-genui-settings")
export class GenuiSettingsService extends Service {
  private persistence?: ModelService<GenuiSettings>;
  private readonly listeners = new Set<(next: GenuiSettingsData) => void>();

  constructor() {
    super();
  }

  /**
   * @description The saved settings
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GenuiSettingsData | undefined>} the row, or nothing while none was saved.
   */
  async stored(...args: MaybeContextualArg<any>): Promise<GenuiSettingsData | undefined> {
    const { ctxArgs } = (await this.logCtx(args, "stored", true)).for(this.stored);
    const row = await this.row(...ctxArgs);
    if (!row) return undefined;
    const fallback = genuiSettingsFromEnvironment();
    return Object.fromEntries(
      Object.entries(fallback).map(([field, value]) => [field, (row as any)[field] ?? value])
    ) as unknown as GenuiSettingsData;
  }

  /**
   * @description The settings in force
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GenuiSettingsData>} the saved row, or the environment values.
   */
  async get(...args: MaybeContextualArg<any>): Promise<GenuiSettingsData> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    return (await this.stored(...ctxArgs)) ?? genuiSettingsFromEnvironment();
  }

  /**
   * @description Validate and save some fields
   * @param {unknown} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GenuiSettingsData>} the settings after the change.
   * @throws {GenuiValidationError} (400) for a body that is not an object, an unknown field or a refused value; nothing is saved.
   */
  async update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<GenuiSettingsData> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(this.update);
    if (!isPlainObject(patch)) throw new GenuiValidationError("A settings update requires an object body");
    for (const [field, value] of Object.entries(patch)) {
      if (!Object.hasOwn(RULES, field)) throw new GenuiValidationError(`Unknown genui settings field "${field}"`);
      const [accepts, expected] = RULES[field as keyof typeof RULES];
      if (!accepts(value)) throw new GenuiValidationError(`${field} must be ${expected}`);
    }
    const exists = await this.row(...ctxArgs);
    const next = { ...(await this.get(...ctxArgs)), ...patch } as GenuiSettingsData;
    const row = new GenuiSettings(next as any);
    await (exists ? this.repo().update(row, ...ctxArgs) : this.repo().create(row, ...ctxArgs));
    log.info("Updated the genui settings", { fields: Object.keys(patch).sort() });
    for (const listener of [...this.listeners]) {
      try {
        listener(next);
      } catch (error: unknown) {
        // The row is saved; a part that cannot take it now takes it at the next start.
        log.warn("Could not apply the genui settings", { error: error instanceof Error ? error.message : String(error) });
      }
    }
    return next;
  }

  /**
   * @description Subscribe to saves
   * @param {function(GenuiSettingsData): void} listener - called after each save.
   * @return {function(): void} disposer that unsubscribes the listener.
   */
  onChange(listener: (next: GenuiSettingsData) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async row(...args: MaybeContextualArg<any>): Promise<GenuiSettings | undefined> {
    try {
      return await this.repo().read(DEFAULT_GENUI_SETTINGS.id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private repo(): ModelService<GenuiSettings> {
    this.persistence ??= ModelService.forModel<GenuiSettings, ModelService<GenuiSettings>>(GenuiSettings);
    return this.persistence;
  }
}
