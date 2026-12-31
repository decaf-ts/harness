/**
 * @module harness-core/backend/services/GeneralSettingsService
 * @description The stored general settings (`harness-general-settings`).
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { GENERAL_SETTINGS_TABLE } from "../../shared/constants/tables.js";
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

/** The two desktop application choices of the general settings. */
export interface DesktopSettings {
  /** Whether closing the main window keeps the app in the tray. */
  readonly closeToTray: boolean;
  /** Whether the app starts with the computer, hidden in the tray. */
  readonly startWithComputer: boolean;
}

/** Receives {@link DesktopSettings} at attach and after every save. */
export type DesktopSettingsListener = (settings: DesktopSettings) => void;

/** The part of the host settings service this plugin reads. */
interface HostSettings {
  get(...args: unknown[]): Promise<{ values?: Record<string, unknown> }>;
}

/** The disk cache of the filesystem adapter: reread what another server saved. */
interface FilesystemTableStore {
  getTablePath(tableName: string): string;
  hydrateTable(tableName: string): Promise<void>;
}

function filesystemStore(
  service: ModelService<GeneralSettings>
): FilesystemTableStore | undefined {
  const adapter = (
    service as unknown as { repo?: { adapter?: unknown } }
  ).repo?.adapter;
  if (!adapter || typeof adapter !== "object") return undefined;
  const store = adapter as Partial<FilesystemTableStore>;
  return typeof store.getTablePath === "function" &&
    typeof store.hydrateTable === "function"
    ? (store as FilesystemTableStore)
    : undefined;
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
  private appliedFilterKey?: string;
  private desktopListener?: DesktopSettingsListener;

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
    this.applyFilterValues(values.commandEnvFilter);
    return values;
  }

  /**
   * @description Stored session limit of the account logins, in days
   * @summary Reads the row from disk when the filesystem adapter is in use, so a save from
   * another process or an earlier run is seen. No row gives the empty value (installation
   * default).
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string>} the stored value (`""` installation default, `"0"` no limit).
   * @method
   */
  async sessionDays(...args: MaybeContextualArg<any>[]): Promise<string> {
    const row = await this.row(...args);
    return generalSettingsValues(row ?? undefined).sessionDays;
  }

  /**
   * @description Connect the builder filter and apply the stored list now
   * @summary A missing row, or a row stored before the field existed, applies
   * {@link DEFAULT_GENERAL_SETTINGS}'s `commandEnvFilter`; an empty saved list
   * stays empty. A later save, a settings read, or the refresh before a command
   * applies the row's current list; no repository observer is registered, so a
   * settings change from another server can never take this server down.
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
    this.applyFilterValues(generalSettingsValues(row ?? undefined).commandEnvFilter);
  }

  /**
   * @description Reread the stored filter and apply it to the next command
   * @summary Reads the row from disk when the filesystem adapter is in use, so
   * a filter saved by another server reaches this one without a watcher or an
   * observer. A missing row means the default list.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once the stored filter is applied.
   */
  async refreshCommandEnvironmentFilter(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!this.applyFilter) return;
    const row = await this.row(...args);
    this.applyFilterValues(generalSettingsValues(row ?? undefined).commandEnvFilter);
  }

  /**
   * @description Stop applying row changes for the builder filter
   * @return {void}
   */
  detachCommandEnvironmentFilter(): void {
    this.applyFilter = undefined;
    this.appliedFilterKey = undefined;
  }

  private applyFilterValues(filter: readonly string[]): void {
    if (!this.applyFilter) return;
    this.applyFilter(filter);
    const key = filter.join("\n");
    if (key === this.appliedFilterKey) return;
    this.appliedFilterKey = key;
    this.warnHiddenPath(filter);
  }

  private warnHiddenPath(filter: readonly string[]): void {
    const warning = commandEnvFilterWarning(filter);
    if (!warning) return;
    void this.logCtx([], "warnHiddenPath", true).then(({ log }) => log.warn(warning));
  }

  /**
   * @description Tell a listener the two desktop choices
   * @summary The listener receives the stored choices at once (the defaults when no row exists)
   * and again after every save, so the desktop shell follows a change with no restart. The
   * first read runs in the same queue as saves, so a save in flight is never followed by older
   * values.
   * @param {DesktopSettingsListener} listener - receives `closeToTray` and `startWithComputer`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once the listener received the current choices.
   */
  async attachDesktopSettings(
    listener: DesktopSettingsListener,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "attachDesktopSettings", true);
    this.desktopListener = listener;
    await this.exclusive(async () => {
      const row = await this.row(...args);
      this.applyDesktopSettings(generalSettingsValues(row ?? undefined));
    });
  }

  /**
   * @description Stop telling the desktop choices to the listener
   * @return {void}
   */
  detachDesktopSettings(): void {
    this.desktopListener = undefined;
  }

  private applyDesktopSettings(values: GeneralSettingsValues): void {
    if (!this.desktopListener) return;
    try {
      this.desktopListener({
        closeToTray: values.closeToTray,
        startWithComputer: values.startWithComputer,
      });
    } catch {
      // The saved row stands even when the shell cannot be told; it reads the settings again at its next start.
    }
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
      this.applyFilterValues(values.commandEnvFilter);
      this.applyDesktopSettings(values);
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
    await this.reloadRowFromDisk();
    try {
      return await this.repo().read(DEFAULT_GENERAL_SETTINGS.id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private async reloadRowFromDisk(): Promise<void> {
    const store = filesystemStore(this.repo());
    if (!store) return;
    try {
      await store.hydrateTable(GENERAL_SETTINGS_TABLE);
    } catch {
      // Keep the cached row; the next read or command start tries again.
    }
  }

  private repo(): ModelService<GeneralSettings> {
    this.persistence ??= ModelService.forModel<GeneralSettings, ModelService<GeneralSettings>>(
      GeneralSettings
    );
    return this.persistence;
  }
}
