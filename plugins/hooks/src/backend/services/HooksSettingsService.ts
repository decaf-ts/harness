/**
 * @module harness-hooks/backend/services/HooksSettingsService
 * @description The stored hooks settings (`harness-hooks-settings`).
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { HooksSettings } from "../../shared/contracts.js";
import { HooksValidationError } from "../../shared/errors.js";
import {
  DEFAULT_HOOKS_SETTINGS,
  normalizeHooksSettings,
  validateHooksSettings,
} from "../../shared/settings.js";
import { HooksSettingsRecord } from "../models/HooksSettingsRecord.js";

const ID = "hooks";
const MAX_ITEMS = 64;
const MAX_PATH_LENGTH = 4096;
const MAX_ID_LENGTH = 128;
const SOURCE_KEYS = ["id", "scope", "dialect", "path"];

/**
 * Fields of a submitted document that are unknown, of the wrong type or out of bounds. The shared
 * validator checks a normalized copy, so a wrong type would otherwise pass as the default.
 */
function invalidFields(body: unknown): string[] {
  if (!body || typeof body !== "object" || Array.isArray(body)) return ["settings"];
  const given = body as Record<string, unknown>;
  const read = normalizeHooksSettings(body) as unknown as Record<string, unknown>;
  const invalid = Object.keys(validateHooksSettings(body).errors);
  for (const key of new Set([...Object.keys(DEFAULT_HOOKS_SETTINGS), ...Object.keys(given)])) {
    if (JSON.stringify(given[key]) !== JSON.stringify(read[key])) invalid.push(key);
  }
  if (invalid.length) return invalid;
  const { envPassthrough, projectDir, pluginRoot, sources } = given as unknown as HooksSettings;
  if (envPassthrough.length > MAX_ITEMS) invalid.push("envPassthrough");
  if (projectDir.length > MAX_PATH_LENGTH) invalid.push("projectDir");
  if (pluginRoot.length > MAX_PATH_LENGTH) invalid.push("pluginRoot");
  if (
    sources.length > MAX_ITEMS ||
    sources.some(
      (source) =>
        source.path.length > MAX_PATH_LENGTH ||
        source.id.length > MAX_ID_LENGTH ||
        Object.keys(source).some((key) => !SOURCE_KEYS.includes(key))
    )
  ) {
    invalid.push("sources");
  }
  return invalid;
}

/**
 * @description Keep the hooks settings and serve them live
 * @summary The deployment's plugin configuration is the value only while no row exists; after a
 * save the row wins. The bridge reads {@link snapshot} at every hook point.
 * @class HooksSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-hooks-settings")
export class HooksSettingsService extends Service {
  private persistence?: ModelService<HooksSettingsRecord>;
  private seed: HooksSettings = normalizeHooksSettings(undefined);
  private stored?: HooksSettings;

  constructor() {
    super();
  }

  /**
   * @description Take the deployment's values and read the saved row
   * @param {unknown} config - effective plugin configuration.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} rejects when the row cannot be read, so no hook runs on other values.
   */
  async configure(config: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.logCtx(args, "configure", true);
    this.configureSeed(config);
    this.persistence = undefined;
    this.stored = undefined;
    const row = await this.row(...args);
    if (row) this.stored = normalizeHooksSettings(row.settings);
  }

  /**
   * @description Replace the values used while no row exists
   * @param {unknown} config - effective plugin configuration.
   * @return {void}
   */
  configureSeed(config: unknown): void {
    this.seed = normalizeHooksSettings(config);
  }

  /**
   * @description The settings in force now
   * @return {HooksSettings} the saved row, else the deployment's values.
   */
  snapshot(): HooksSettings {
    return normalizeHooksSettings(this.stored ?? this.seed);
  }

  /**
   * @description Validate and save the settings; they apply at once
   * @param {unknown} body - a whole {@link HooksSettings} document.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<HooksSettings>} the saved settings.
   * @throws {HooksValidationError} (400) an invalid or unknown field.
   */
  async save(body: unknown, ...args: MaybeContextualArg<any>): Promise<HooksSettings> {
    const { log, ctxArgs } = (await this.logCtx(args, "save", true)).for(this.save);
    const invalid = invalidFields(body);
    if (invalid.length) {
      throw new HooksValidationError(`Invalid hooks settings: ${[...new Set(invalid)].join(", ")}`);
    }
    const next = new HooksSettingsRecord({
      id: ID,
      settings: body as HooksSettings,
      updatedAt: Date.now(),
    });
    const saved = (await this.row(...args))
      ? await this.repo().update(next, ...ctxArgs)
      : await this.repo().create(next, ...ctxArgs);
    this.stored = normalizeHooksSettings(saved.settings);
    log.info("Saved hooks settings", { enabled: this.stored.enabled });
    return this.snapshot();
  }

  private async row(...args: MaybeContextualArg<any>): Promise<HooksSettingsRecord | undefined> {
    try {
      return await this.repo().read(ID, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private repo(): ModelService<HooksSettingsRecord> {
    this.persistence ??= ModelService.forModel<HooksSettingsRecord, ModelService<HooksSettingsRecord>>(
      HooksSettingsRecord
    );
    return this.persistence;
  }
}
