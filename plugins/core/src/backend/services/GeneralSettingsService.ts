/**
 * @module harness-core/backend/services/GeneralSettingsService
 * @description The stored general settings (`harness-general-settings`).
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { GeneralSettings } from "../../shared/models/GeneralSettings.js";
import {
  DEFAULT_GENERAL_SETTINGS,
  GENERAL_SETTINGS_FIELDS,
  commandEnvFilterWarning,
  generalSettingsPatch,
  generalSettingsValues,
  type GeneralSettingsValues,
} from "../../shared/settings.js";

/** Applies the command environment filter to the builder of child environments. */
export type CommandEnvFilterApplier = (filter: readonly string[] | undefined) => void;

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
  private applyFilter?: CommandEnvFilterApplier;
  private stopObserving?: () => void;
  private readonly filterObserver = {
    refresh: async (..._args: any[]): Promise<void> => {
      if (!this.applyFilter) return;
      try {
        const row = await this.row();
        this.applyFilter(generalSettingsValues(row ?? undefined).commandEnvFilter);
      } catch {
        // The row may be gone or unreadable; keep the current filter until a read works.
      }
    },
  };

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
    const values = generalSettingsValues(row);
    this.applyFilter?.(values.commandEnvFilter);
    return values;
  }

  /**
   * @description Connect the builder filter and apply the stored list now
   * @summary A missing row, or a row stored before the field existed, applies
   * {@link DEFAULT_GENERAL_SETTINGS}'s `commandEnvFilter`; an empty saved list
   * stays empty. Every later save, read, or change of the row from another
   * server applies its new list on the next command.
   * @param {CommandEnvFilterApplier} apply - callback that sets the builder filter.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once the stored filter is applied.
   */
  async attachCommandEnvironmentFilter(
    apply: CommandEnvFilterApplier,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "attachCommandEnvironmentFilter", true);
    this.detachCommandEnvironmentFilter();
    const row = await this.row(...args);
    this.applyFilter = apply;
    this.stopObserving = this.repo().observe(this.filterObserver);
    const filter = generalSettingsValues(row ?? undefined).commandEnvFilter;
    this.warnHiddenPath(filter);
    apply(filter);
  }

  /**
   * @description Stop following row changes for the builder filter
   * @return {void}
   */
  detachCommandEnvironmentFilter(): void {
    this.stopObserving?.();
    this.stopObserving = undefined;
    this.applyFilter = undefined;
  }

  private warnHiddenPath(filter: readonly string[]): void {
    const warning = commandEnvFilterWarning(filter);
    if (!warning) return;
    void this.logCtx([], "warnHiddenPath", true).then(({ log }) => log.warn(warning));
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
      const values = generalSettingsValues(saved);
      this.applyFilter?.(values.commandEnvFilter);
      const warning = commandEnvFilterWarning(values.commandEnvFilter);
      if (warning) log.warn(warning);
      log.info("Saved general settings", { fields: Object.keys(fields) });
      return values;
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
      ...values,
      sessionPermission: values.sessionPermission || DEFAULT_GENERAL_SETTINGS.sessionPermission,
      language: values.language || DEFAULT_GENERAL_SETTINGS.language,
      updatedAt: Date.now(),
    });
    return exists ? this.repo().update(next, ...args) : this.repo().create(next, ...args);
  }

  private async row(...args: MaybeContextualArg<any>): Promise<GeneralSettings | undefined> {
    try {
      return await this.repo().read(DEFAULT_GENERAL_SETTINGS.id, ...args);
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
