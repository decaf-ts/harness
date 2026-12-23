/**
 * @module harness-settings/backend/services/GeneralSettingsService
 * @description The stored general settings (`harness-general-settings`).
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { GENERAL_SETTINGS_ID } from "../../shared/constants/tables.js";
import {
  BROWSER_LANGUAGE,
  GeneralSettings,
  SERVER_SESSION_PERMISSION,
} from "../../shared/models/GeneralSettings.js";
import {
  GENERAL_SETTINGS_FIELDS,
  generalSettingsPatch,
  generalSettingsValues,
  type GeneralSettingsValues,
} from "../../shared/settings.js";

/** The part of the host settings service this plugin reads. */
interface HostSettings {
  get(...args: unknown[]): Promise<{ values?: Record<string, unknown> }>;
}

/**
 * @description Keep the general settings, one row
 * @summary While no row exists, the `preferences` and `branding` groups an earlier version kept in
 * the harness settings row are copied to it; from then on the row is the only source.
 * @class GeneralSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-general-settings")
export class GeneralSettingsService extends Service {
  private persistence?: ModelService<GeneralSettings>;
  private writes: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Read the settings
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GeneralSettingsValues>} every field.
   */
  async get(...args: MaybeContextualArg<any>): Promise<GeneralSettingsValues> {
    await this.logCtx(args, "get", true);
    const row = (await this.row(...args)) ?? (await this.exclusive(() => this.ensure(...args)));
    return generalSettingsValues(row);
  }

  /**
   * @description Validate and save some fields; the others keep their value
   * @param {unknown} patch - the fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GeneralSettingsValues>} every field after the save.
   * @throws {GeneralSettingsValidationError} (400) an invalid field; nothing is saved.
   */
  async save(patch: unknown, ...args: MaybeContextualArg<any>): Promise<GeneralSettingsValues> {
    const { log } = (await this.logCtx(args, "save", true)).for(this.save);
    const fields = generalSettingsPatch(patch);
    return this.exclusive(async () => {
      const current = await this.ensure(...args);
      const saved = await this.write({ ...generalSettingsValues(current), ...fields }, !!current, ...args);
      log.info("Saved general settings", { fields: Object.keys(fields) });
      return generalSettingsValues(saved);
    });
  }

  /** Runs one read-merge-write at a time, so two saves of different fields keep both. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.writes.then(task);
    this.writes = result.catch(() => undefined);
    return result;
  }

  /**
   * The row, created from the old groups when they are all there is. A failed read of them throws:
   * a row of defaults would hide the old values for good.
   */
  private async ensure(...args: MaybeContextualArg<any>): Promise<GeneralSettings | undefined> {
    const row = await this.row(...args);
    if (row) return row;
    const { log } = (await this.logCtx(args, "ensure", true)).for(this.ensure);
    const { values } = await Service.get<HostSettings & Service>("harness-settings").get(...args);
    const old = {
      ...(values?.["preferences"] as Record<string, unknown> | undefined),
      ...(values?.["branding"] as Record<string, unknown> | undefined),
    };
    const kept: Partial<GeneralSettingsValues> = {};
    for (const field of GENERAL_SETTINGS_FIELDS) {
      if (old[field] === undefined) continue;
      try {
        Object.assign(kept, generalSettingsPatch({ [field]: old[field] }));
      } catch {
        // One invalid old value does not hold the others.
        log.warn("Skipped an invalid old setting", { field });
      }
    }
    if (!Object.keys(kept).length) return undefined;
    log.info("Copied the old settings groups", { fields: Object.keys(kept) });
    return this.write(generalSettingsValues(kept), false, ...args);
  }

  private write(
    values: GeneralSettingsValues,
    exists: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<GeneralSettings> {
    const next = new GeneralSettings({
      id: GENERAL_SETTINGS_ID,
      ...values,
      sessionPermission: values.sessionPermission || SERVER_SESSION_PERMISSION,
      language: values.language || BROWSER_LANGUAGE,
      updatedAt: Date.now(),
    });
    return exists ? this.repo().update(next, ...args) : this.repo().create(next, ...args);
  }

  private async row(...args: MaybeContextualArg<any>): Promise<GeneralSettings | undefined> {
    try {
      return await this.repo().read(GENERAL_SETTINGS_ID, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private repo(): ModelService<GeneralSettings> {
    this.persistence ??= ModelService.forModel<GeneralSettings, ModelService<GeneralSettings>>(
      GeneralSettings
    );
    return this.persistence;
  }
}
