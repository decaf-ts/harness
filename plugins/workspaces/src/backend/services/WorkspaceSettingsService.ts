/**
 * @module harness-workspaces/backend/services/WorkspaceSettingsService
 * @description The stored workspace settings (`harness-workspace-settings`).
 */
import "reflect-metadata";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { WorkspaceApprovalPinError, WorkspaceSettingsValidationError } from "../../shared/errors";
import { WorkspaceSettings } from "../../shared/models/WorkspaceSettings";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  WORKSPACE_SETTINGS_FIELDS,
  workspaceSettingsPatch,
  workspaceSettingsValues,
  type WorkspaceSettingsValues,
} from "../../shared/settings";

/** The part of the host settings service this plugin reads. */
interface HostSettings {
  get(...args: unknown[]): Promise<{ values?: Record<string, unknown> }>;
}

const PIN_MIN = 4;
const PIN_MAX = 64;
const PIN_TRIES = 5;
const PIN_PAUSE_MS = 60_000;

function pinHash(pin: string, salt = randomBytes(16).toString("base64url")): string {
  return `${salt}:${scryptSync(pin, salt, 32).toString("base64url")}`;
}

function pinMatches(pin: string, stored: string): boolean {
  const salt = stored.split(":")[0];
  return timingSafeEqual(Buffer.from(pinHash(pin, salt)), Buffer.from(stored));
}

/**
 * @description Keep the workspace settings, one row
 * @summary While no row exists, the `workspace` group an earlier version kept in the harness settings
 * row is copied to it; from then on the row is the only source. The row also keeps the hash of the
 * optional confirmation PIN of approvals.
 * @class WorkspaceSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-workspace-settings")
export class WorkspaceSettingsService extends Service {
  private persistence?: ModelService<WorkspaceSettings>;
  private writes: Promise<unknown> = Promise.resolve();
  private wrongPins = 0;
  private pinPausedUntil = 0;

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
      const saved = await this.write({ ...workspaceSettingsValues(current), ...fields }, current, args);
      log.info("Saved workspace settings", { fields: Object.keys(fields) });
      return workspaceSettingsValues(saved);
    });
  }

  /**
   * @description Whether approving asks for a PIN
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} `true` while a PIN is set.
   */
  async pinEnabled(...args: MaybeContextualArg<any>): Promise<boolean> {
    return !!(await this.row(...args))?.approvalPinHash;
  }

  /**
   * @description Check a PIN against the one set
   * @summary Five wrong ones in a row pause every check for a minute: a PIN is short.
   * @param {unknown} pin - the typed PIN.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} when it matches, or when none is set.
   * @throws {WorkspaceApprovalPinError} (401) wrong PIN, (429) paused.
   */
  async checkPin(pin: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    const hash = (await this.row(...args))?.approvalPinHash;
    if (!hash) return;
    if (Date.now() < this.pinPausedUntil) {
      throw new WorkspaceApprovalPinError("Too many wrong PINs; wait a minute and try again", 429);
    }
    if (typeof pin === "string" && pin.length <= PIN_MAX && pinMatches(pin, hash)) {
      this.wrongPins = 0;
      return;
    }
    if (++this.wrongPins >= PIN_TRIES) {
      this.wrongPins = 0;
      this.pinPausedUntil = Date.now() + PIN_PAUSE_MS;
    }
    throw new WorkspaceApprovalPinError("Wrong PIN");
  }

  /**
   * @description Create, change or remove the PIN
   * @param {unknown} body - `{ pin, currentPin }`; an empty `pin` removes it.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ enabled: boolean }>} whether a PIN is set now.
   * @throws {WorkspaceApprovalPinError} (401) a PIN is set and `currentPin` is not it.
   * @throws {WorkspaceSettingsValidationError} (400) the new PIN has the wrong length.
   */
  async setPin(body: unknown, ...args: MaybeContextualArg<any>): Promise<{ enabled: boolean }> {
    const { log } = (await this.logCtx(args, "setPin", true)).for(this.setPin);
    const { pin, currentPin } = (body ?? {}) as { pin?: unknown; currentPin?: unknown };
    const next = pin ?? "";
    if (typeof next !== "string" || (next && (next.length < PIN_MIN || next.length > PIN_MAX || next !== next.trim()))) {
      throw new WorkspaceSettingsValidationError(
        `pin must have ${PIN_MIN} to ${PIN_MAX} characters, with no space at either end`
      );
    }
    return this.exclusive(async () => {
      const current = await this.ensure(...args);
      await this.checkPin(currentPin, ...args);
      const approvalPinHash = next ? pinHash(next) : "";
      await this.write(workspaceSettingsValues(current), current, args, approvalPinHash);
      log.info(next ? "Set the approval PIN" : "Removed the approval PIN");
      return { enabled: !!next };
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
    return this.write(workspaceSettingsValues(kept), undefined, args);
  }

  /** Writes the row; the PIN hash stays the one of the current row unless a new one is given. */
  private write(
    values: WorkspaceSettingsValues,
    current: WorkspaceSettings | undefined,
    args: MaybeContextualArg<any>,
    approvalPinHash = current?.approvalPinHash ?? ""
  ): Promise<WorkspaceSettings> {
    const next = new WorkspaceSettings({
      ...values,
      defaultEditor: values.defaultEditor ?? "",
      approvalPinHash,
      updatedAt: Date.now(),
    });
    return current ? this.repo().update(next, ...args) : this.repo().create(next, ...args);
  }

  private async row(...args: MaybeContextualArg<any>): Promise<WorkspaceSettings | undefined> {
    try {
      return await this.repo().read(DEFAULT_WORKSPACE_SETTINGS.id, ...args);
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
