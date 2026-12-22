/**
 * @module harness-workspaces/backend/services/WorkspaceSettingsService
 * @description The stored workspace settings (`harness-workspace-settings`).
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { WORKSPACE_SETTINGS_ID } from "../../shared/constants/tables";
import { WorkspaceSettings } from "../../shared/models/WorkspaceSettings";
import {
  WORKSPACE_SETTINGS_FIELDS,
  workspaceSettingsPatch,
  workspaceSettingsValues,
  type WorkspaceSettingsValues,
} from "../../shared/settings";

/** The part of the host settings service this plugin reads. */
interface HostSettings {
  get(...args: unknown[]): Promise<{ values?: Record<string, unknown> }>;
}

/**
 * @description Keep the workspace settings, one row
 * @summary While no row exists, the `workspace` group an earlier version kept in the harness settings
 * row is copied to it; from then on the row is the only source.
 * @class WorkspaceSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-workspace-settings")
export class WorkspaceSettingsService extends Service {
  private persistence?: ModelService<WorkspaceSettings>;
  private writes: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Read the settings
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<WorkspaceSettingsValues>} every field.
   */
  async get(...args: MaybeContextualArg<any>): Promise<WorkspaceSettingsValues> {
    await this.logCtx(args, "get", true);
    const row = (await this.row(...args)) ?? (await this.exclusive(() => this.ensure(...args)));
    return workspaceSettingsValues(row);
  }

  /**
   * @description Validate and save some fields; the others keep their value
   * @param {unknown} patch - the fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<WorkspaceSettingsValues>} every field after the save.
   * @throws {WorkspaceSettingsValidationError} (400) an invalid field; nothing is saved.
   */
  async save(patch: unknown, ...args: MaybeContextualArg<any>): Promise<WorkspaceSettingsValues> {
    const { log } = (await this.logCtx(args, "save", true)).for(this.save);
    const fields = workspaceSettingsPatch(patch);
    return this.exclusive(async () => {
      const current = await this.ensure(...args);
      const saved = await this.write({ ...workspaceSettingsValues(current), ...fields }, !!current, ...args);
      log.info("Saved workspace settings", { fields: Object.keys(fields) });
      return workspaceSettingsValues(saved);
    });
  }

  /** Runs one read-merge-write at a time, so two saves of different fields keep both. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.writes.then(task);
    this.writes = result.catch(() => undefined);
    return result;
  }

  /**
   * The row, created from the old group when it is all there is. A failed read of it throws:
   * a row of defaults would hide the old values for good.
   */
  private async ensure(...args: MaybeContextualArg<any>): Promise<WorkspaceSettings | undefined> {
    const row = await this.row(...args);
    if (row) return row;
    const { log } = (await this.logCtx(args, "ensure", true)).for(this.ensure);
    const { values } = await Service.get<HostSettings & Service>("harness-settings").get(...args);
    const old = { ...(values?.["workspace"] as Record<string, unknown> | undefined) };
    const kept: Partial<WorkspaceSettingsValues> = {};
    for (const field of WORKSPACE_SETTINGS_FIELDS) {
      if (old[field] === undefined) continue;
      try {
        Object.assign(kept, workspaceSettingsPatch({ [field]: old[field] }));
      } catch {
        // One invalid old value does not hold the others.
        log.warn("Skipped an invalid old setting", { field });
      }
    }
    if (!Object.keys(kept).length) return undefined;
    log.info("Copied the old workspace group", { fields: Object.keys(kept) });
    return this.write(workspaceSettingsValues(kept), false, ...args);
  }

  private write(
    values: WorkspaceSettingsValues,
    exists: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceSettings> {
    const next = new WorkspaceSettings({
      id: WORKSPACE_SETTINGS_ID,
      ...values,
      defaultEditor: values.defaultEditor ?? "",
      updatedAt: Date.now(),
    });
    return exists ? this.repo().update(next, ...args) : this.repo().create(next, ...args);
  }

  private async row(...args: MaybeContextualArg<any>): Promise<WorkspaceSettings | undefined> {
    try {
      return await this.repo().read(WORKSPACE_SETTINGS_ID, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private repo(): ModelService<WorkspaceSettings> {
    this.persistence ??= ModelService.forModel<WorkspaceSettings, ModelService<WorkspaceSettings>>(
      WorkspaceSettings
    );
    return this.persistence;
  }
}
