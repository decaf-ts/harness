import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type {
  AtFileSettings,
  AtFileSettingsUpdate,
  FileIgnoreRuleInput,
  WorkspaceIgnoreFiles,
} from "../../shared/contracts.js";
import {
  defaultAtFileSettings,
  normalizeIgnoreFiles,
  normalizeWorkspaceIgnoreFiles,
} from "../../shared/defaults.js";
import { asFilesError, FilesValidationError } from "../../shared/errors.js";
import {
  FILES_SETTINGS_ID,
  FilesSettings,
} from "../../shared/models/files-settings.model.js";

/**
 * @description Read and update the persisted files plugin settings
 * @summary Registered as `harness-files-settings`. Backed by the
 * {@link FilesSettings} singleton row: the first read of a missing row creates
 * it from {@link defaultAtFileSettings}, and updates validate one
 * `{ field, value }` mutation before persisting and projecting it back to a
 * plain {@link AtFileSettings}. Reads and writes go through decaf
 * `ModelService`, never a raw adapter.
 * @class FilesSettingsService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { FilesSettingsService } from "@decaf-ts/harness-files";
 *
 * const settings = Service.get<FilesSettingsService>("harness-files-settings");
 * console.log((await settings.get()).enabled);
 * const next = await settings.update({ field: "enabled", value: false });
 * console.log(next.enabled); // false
 * ```
 */
@service("harness-files-settings")
export class FilesSettingsService extends Service {
  private persistence?: ModelService<FilesSettings>;

  constructor() {
    super();
  }

  /**
   * @description Read the resolved settings
   * @summary Reads the singleton row, creating it from the defaults when it
   * does not exist yet, and projects it to the public settings shape.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<AtFileSettings>} the resolved settings.
   */
  async get(...args: MaybeContextualArg<any>): Promise<AtFileSettings> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const row = await this.ensure(...args);
    log.debug("Read files settings", { id: row.id });
    return this.project(row);
  }

  /**
   * @description Apply one validated settings update
   * @summary Validates and normalizes the requested field, merges it over the
   * current row, stamps `updatedAt`, and persists the result. Saving
   * `ignoreFiles` also marks the global list as explicitly configured, so an
   * empty list is honored instead of falling back to the defaults.
   * @param {AtFileSettingsUpdate} update - the single field mutation to apply.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<AtFileSettings>} the resolved settings after the update.
   * @throws {FilesValidationError} when the field, value type, or regex pattern is invalid.
   * @throws {FilesError} when the row cannot be read or written.
   */
  async update(
    update: AtFileSettingsUpdate,
    ...args: MaybeContextualArg<any>
  ): Promise<AtFileSettings> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(
      this.update
    );
    const current = await this.ensure(...args);
    const patch = this.apply(current, update);
    const next = new FilesSettings({
      id: current.id,
      enabled: patch.enabled ?? current.enabled,
      ignoreFiles: patch.ignoreFiles ?? current.ignoreFiles,
      ignoreFilesConfigured:
        patch.ignoreFilesConfigured ?? current.ignoreFilesConfigured,
      workspaceIgnoreFiles:
        patch.workspaceIgnoreFiles ?? current.workspaceIgnoreFiles,
      ignorePastedMentions:
        patch.ignorePastedMentions ?? current.ignorePastedMentions,
      updatedAt: Date.now(),
    });
    const updated = await this.repo().update(next, ...ctxArgs);
    log.info("Updated files settings", { field: update.field });
    return this.project(updated);
  }

  private apply(
    current: FilesSettings,
    update: AtFileSettingsUpdate
  ): Partial<FilesSettings> {
    if (!update || typeof update !== "object" || !("field" in update)) {
      throw new FilesValidationError("A settings update requires a field");
    }
    switch (update.field) {
      case "enabled":
        if (typeof update.value !== "boolean") {
          throw new FilesValidationError("enabled must be a boolean");
        }
        return { enabled: update.value };
      case "ignorePastedMentions":
        if (typeof update.value !== "boolean") {
          throw new FilesValidationError(
            "ignorePastedMentions must be a boolean"
          );
        }
        return { ignorePastedMentions: update.value };
      case "ignoreFiles":
        if (!Array.isArray(update.value)) {
          throw new FilesValidationError("ignoreFiles must be an array");
        }
        return {
          ignoreFiles: normalizeIgnoreFiles(
            update.value as FileIgnoreRuleInput[]
          ),
          ignoreFilesConfigured: true,
        };
      case "workspaceIgnoreFiles":
        if (!Array.isArray(update.value)) {
          throw new FilesValidationError(
            "workspaceIgnoreFiles must be an array"
          );
        }
        return {
          workspaceIgnoreFiles: normalizeWorkspaceIgnoreFiles(
            update.value as WorkspaceIgnoreFiles[]
          ),
        };
      default:
        throw new FilesValidationError(
          `Unknown files settings field "${(update as { field: string }).field}"`
        );
    }
  }

  private project(row: FilesSettings): AtFileSettings {
    return {
      enabled: row.enabled === true,
      ignoreFiles: row.ignoreFiles ?? [],
      ignoreFilesConfigured: row.ignoreFilesConfigured === true,
      workspaceIgnoreFiles: row.workspaceIgnoreFiles ?? [],
      ignorePastedMentions: row.ignorePastedMentions !== false,
    };
  }

  private repo(): ModelService<FilesSettings> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        FilesSettings,
        ModelService<FilesSettings>
      >(FilesSettings);
    }
    return this.persistence;
  }

  private async ensure(
    ...args: MaybeContextualArg<any>
  ): Promise<FilesSettings> {
    try {
      return await this.repo().read(FILES_SETTINGS_ID, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        throw asFilesError(
          error,
          "Failed to read files settings",
          "FilesSettingsReadError"
        );
      }
      const defaults = defaultAtFileSettings();
      return this.repo().create(
        new FilesSettings({
          id: FILES_SETTINGS_ID,
          enabled: defaults.enabled,
          ignoreFiles: [...defaults.ignoreFiles],
          ignoreFilesConfigured: defaults.ignoreFilesConfigured === true,
          workspaceIgnoreFiles: [...defaults.workspaceIgnoreFiles],
          ignorePastedMentions: defaults.ignorePastedMentions !== false,
          updatedAt: Date.now(),
        }),
        ...args
      );
    }
  }
}
