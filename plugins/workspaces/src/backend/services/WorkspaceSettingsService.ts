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

/** Name of the PIN in the secret vault of the provider keys; the value is `length:salt:hash`. */
export const APPROVAL_PIN_SECRET = "harness-approval-pin";

/** Longest text checked against a hash; a PIN of an earlier version had up to 64 characters. */
const PIN_MAX = 64;
const PIN_TRIES = 5;
const PIN_PAUSE_MS = 60_000;

/** The part of `harness-secret-store` this plugin uses. */
interface SecretVault {
  exists(name: string): Promise<boolean>;
  retrieve(name: string): Promise<string>;
  store(name: string, value: string): Promise<void>;
}

/** The saved PIN; `length` is `0` when an earlier version saved it and it is not known. */
interface SavedPin {
  readonly length: number;
  readonly hash: string;
}

/** What the screen knows about the PIN; never the hash. */
export interface ApprovalPinState {
  /** Whether approvals ask the PIN. */
  readonly enabled: boolean;
  /** Whether a PIN is saved. */
  readonly saved: boolean;
  /** Digits of the saved PIN, `0` when there is none or it is not known. */
  readonly length: number;
}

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
 * row is copied to it; from then on the row is the only source. The row also says whether approvals ask
 * the optional confirmation PIN; its hash is kept in the secret vault.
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
      if (Object.prototype.hasOwnProperty.call(fields, "workFolder")) {
        this.announce("workspace/settings", { fields: Object.keys(fields) });
      }
      return workspaceSettingsValues(saved);
    });
  }

  /**
   * @description Whether a conversation may be deleted for good
   * @summary Reads the stored setting; an absent row or an older row without
   * the field answers `false`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} `true` only when the setting is on.
   */
  async conversationsDeletable(...args: MaybeContextualArg<any>): Promise<boolean> {
    const row = await this.row(...args);
    return row?.deleteConversations === true;
  }

  /**
   * @description The rule of the auto-archive, read by the server at each check
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ enabled: boolean; days: number }>} off, with the default days, while no row or no such field is stored.
   */
  async autoArchivePolicy(...args: MaybeContextualArg<any>): Promise<{ enabled: boolean; days: number }> {
    const { autoArchive, archiveRetention } = workspaceSettingsValues(await this.row(...args));
    return { enabled: autoArchive, days: Number(archiveRetention) };
  }

  /**
   * @description Whether approving asks for a PIN
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} `true` while the PIN is on and saved.
   */
  async pinEnabled(...args: MaybeContextualArg<any>): Promise<boolean> {
    const row = await this.pinRow(args);
    return !!row?.approvalPinEnabled && (await this.vault().exists(APPROVAL_PIN_SECRET));
  }

  /**
   * @description What the screen shows about the PIN
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ApprovalPinState>} on, saved and the length of the saved PIN.
   */
  async pinState(...args: MaybeContextualArg<any>): Promise<ApprovalPinState> {
    const row = await this.pinRow(args);
    const saved = await this.savedPin();
    return { enabled: !!row?.approvalPinEnabled && !!saved, saved: !!saved, length: saved?.length ?? 0 };
  }

  /**
   * @description Check a PIN against the saved one
   * @summary Five wrong ones in a row pause every check for a minute: a PIN is short.
   * @param {unknown} pin - the typed PIN.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} when it matches, or when approvals ask none.
   * @throws {WorkspaceApprovalPinError} (401) wrong PIN, (429) paused.
   */
  async checkPin(pin: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    const row = await this.pinRow(args);
    if (!row?.approvalPinEnabled) return;
    const saved = await this.savedPin();
    if (saved) this.confirm(pin, saved.hash);
  }

  /**
   * @description Say whether a PIN is the saved one, also while the PIN is off
   * @summary Asked before a new PIN is typed; wrong ones count and pause like every other check.
   * @param {unknown} pin - the typed PIN.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} when it matches.
   * @throws {WorkspaceApprovalPinError} (401) wrong PIN, (429) paused.
   * @throws {WorkspaceSettingsValidationError} (400) no PIN is saved.
   */
  async verifyPin(pin: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.pinRow(args);
    const saved = await this.savedPin();
    if (!saved) throw new WorkspaceSettingsValidationError("pin is not saved");
    this.confirm(pin, saved.hash);
  }

  /**
   * @description Turn the PIN on or off, create or change it
   * @summary Creating a PIN turns it on. A saved PIN is turned off or changed only with the current one.
   * @param {unknown} body - `{ enabled, pin, currentPin }`, all optional.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ApprovalPinState>} the state after the change.
   * @throws {WorkspaceApprovalPinError} (401) `currentPin` is needed and is not the saved one.
   * @throws {WorkspaceSettingsValidationError} (400) a PIN of the wrong length, or on with none saved.
   */
  async setPin(body: unknown, ...args: MaybeContextualArg<any>): Promise<ApprovalPinState> {
    const { log } = (await this.logCtx(args, "setPin", true)).for(this.setPin);
    const { pin, currentPin, enabled } = (body ?? {}) as Record<string, unknown>;
    if (pin !== undefined && typeof pin !== "string") {
      throw new WorkspaceSettingsValidationError("pin must be a string");
    }
    if (enabled !== undefined && typeof enabled !== "boolean") {
      throw new WorkspaceSettingsValidationError("enabled must be true or false");
    }
    return this.exclusive(async () => {
      const current = await this.migrate(await this.ensure(...args), args);
      const saved = await this.savedPin();
      const digits = current?.approvalPinLength ?? DEFAULT_WORKSPACE_SETTINGS.approvalPinLength;
      if (pin !== undefined && !(pin.length === digits && /^\d+$/.test(pin))) {
        throw new WorkspaceSettingsValidationError(`pin must have ${digits} digits`);
      }
      if (saved && (pin !== undefined || enabled === false)) this.confirm(currentPin, saved.hash);
      const length = pin?.length ?? saved?.length ?? 0;
      const stays = !!pin || !!saved;
      if (enabled && !stays) {
        throw new WorkspaceSettingsValidationError("enabled needs a saved PIN");
      }
      const on = stays && (pin && !saved ? true : (enabled ?? !!current?.approvalPinEnabled));
      if (pin) await this.vault().store(APPROVAL_PIN_SECRET, `${pin.length}:${pinHash(pin)}`);
      await this.write(workspaceSettingsValues(current), current, args, { approvalPinEnabled: on });
      log.info("Saved the approval PIN settings", { enabled: on, saved: stays });
      return { enabled: on, saved: stays, length };
    });
  }

  private vault(): SecretVault {
    return Service.get<SecretVault & Service>("harness-secret-store");
  }

  /**
   * Announce a settings save on the harness event bus, best effort, so a
   * listener such as the skill discovery refreshes without a restart.
   * @param {string} channel - event name (`workspace/settings`).
   * @param {unknown} payload - change summary.
   * @return {void}
   */
  private announce(channel: string, payload: unknown): void {
    try {
      const bus = Service.get<
        { dispatch(name: string, data: unknown): Promise<unknown> } & Service
      >("harness-event-bus");
      void bus.dispatch(channel, payload).catch(() => undefined);
    } catch {
      // No event bus in a bare unit test: the save itself already succeeded.
    }
  }

  private async savedPin(): Promise<SavedPin | undefined> {
    if (!(await this.vault().exists(APPROVAL_PIN_SECRET))) return undefined;
    const [length, salt, hash] = (await this.vault().retrieve(APPROVAL_PIN_SECRET)).split(":");
    return { length: Number(length), hash: `${salt}:${hash}` };
  }

  private confirm(pin: unknown, hash: string): void {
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

  /** The row, after a hash an earlier version kept in it went to the vault. */
  private async pinRow(args: MaybeContextualArg<any>): Promise<WorkspaceSettings | undefined> {
    const row = await this.row(...args);
    if (!row?.approvalPinHash) return row;
    return this.exclusive(async () => this.migrate(await this.row(...args), args));
  }

  /**
   * Moves the hash of the row to the vault; that PIN was asked, so it stays on. The vault is written
   * first: a failure leaves the row as it was and the next call tries again. Run inside `exclusive`.
   */
  private async migrate(
    row: WorkspaceSettings | undefined,
    args: MaybeContextualArg<any>
  ): Promise<WorkspaceSettings | undefined> {
    if (!row?.approvalPinHash) return row;
    await this.vault().store(APPROVAL_PIN_SECRET, `0:${row.approvalPinHash}`);
    return this.write(workspaceSettingsValues(row), row, args, { approvalPinEnabled: true, approvalPinHash: "" });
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

  /** Writes the row; the PIN fields stay those of the current row unless given. */
  private write(
    values: WorkspaceSettingsValues,
    current: WorkspaceSettings | undefined,
    args: MaybeContextualArg<any>,
    pin: Partial<Pick<WorkspaceSettings, "approvalPinEnabled" | "approvalPinHash">> = {}
  ): Promise<WorkspaceSettings> {
    const next = new WorkspaceSettings({
      ...values,
      defaultEditor: values.defaultEditor ?? "",
      approvalPinHash: pin.approvalPinHash ?? current?.approvalPinHash ?? "",
      approvalPinEnabled: pin.approvalPinEnabled ?? current?.approvalPinEnabled ?? false,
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
