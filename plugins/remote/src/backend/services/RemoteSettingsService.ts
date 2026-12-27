import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { BadRequestError, NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { isDnsName } from "../ways/way.js";
import {
  DEFAULT_REMOTE_SETTINGS,
  REMOTE_ACCESSES,
  REMOTE_TUNNELS,
  REMOTE_WAYS,
  RemoteSettings,
} from "../../shared/models/RemoteSettings.js";

const RULES: Record<string, [accepts: (value: unknown) => boolean, rule: string]> = {
  way: [(value) => (REMOTE_WAYS as readonly unknown[]).includes(value), `must be one of ${REMOTE_WAYS.join(", ")}`],
  tunnel: [(value) => (REMOTE_TUNNELS as readonly unknown[]).includes(value), `must be one of ${REMOTE_TUNNELS.join(", ")}`],
  hostname: [
    (value) => typeof value === "string" && (value.length === 0 || isDnsName(value)),
    "must be one DNS name in lower case, without scheme, port or path",
  ],
  port: [(value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 65535, "must be a whole number from 1 to 65535"],
  restore: [(value) => typeof value === "boolean", "must be true or false"],
  terminal: [(value) => typeof value === "boolean", "must be true or false"],
  access: [
    (value) => (REMOTE_ACCESSES as readonly unknown[]).includes(value),
    `must be one of ${REMOTE_ACCESSES.join(", ")}`,
  ],
};

/** Reads and writes the one settings row of remote control. */
@service("harness-remote-settings")
export class RemoteSettingsService extends Service {
  private persistence?: ModelService<RemoteSettings>;
  private changing: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /** The settings; the first call creates the row. */
  async get(...args: MaybeContextualArg<any>): Promise<RemoteSettings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    return (await this.read(...ctxArgs)) ?? this.change(() => this.readOrCreate(...ctxArgs));
  }

  /** Saves the given fields; refuses with 400 an unknown or invalid field. */
  async update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<RemoteSettings> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(this.update);
    if (!isPlainObject(patch)) throw new BadRequestError("The settings must be an object");
    const fields: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(patch)) {
      if (field === "id") continue;
      if (!Object.hasOwn(RULES, field)) throw new BadRequestError(`Unknown field "${field}"`);
      const [accepts, rule] = RULES[field];
      if (!accepts(value)) throw new BadRequestError(`${field} ${rule}`);
      fields[field] = value;
    }
    const saved = await this.change(async () => {
      const current = await this.readOrCreate(...ctxArgs);
      const closed =
        ("way" in fields && fields.way !== current.way) ||
        ("tunnel" in fields && fields.tunnel !== current.tunnel) ||
        ("hostname" in fields && fields.hostname !== current.hostname);
      return this.repo().update(
        new RemoteSettings({ ...current, ...fields, ...(closed ? { open: false } : {}) }),
        ...ctxArgs
      );
    });
    log.info("Updated the remote settings", { fields: Object.keys(fields), ...(saved.open ? {} : { open: false }) });
    return saved;
  }

  /**
   * @description Whether the entry PIN was stored as off
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when the durable off marker is set.
   * @method
   */
  async pinIsOff(...args: MaybeContextualArg<any>): Promise<boolean> {
    const { ctxArgs } = (await this.logCtx(args, "pinIsOff", true)).for(this.pinIsOff);
    return (await this.read(...ctxArgs))?.pinOff === true;
  }

  /**
   * @description Mark the entry PIN off or on in the settings row, apart from the vault hash
   * @param {boolean} off - true when the PIN must stay off.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves after the row is saved.
   * @method
   */
  async setPinOff(off: boolean, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log, ctxArgs } = (await this.logCtx(args, "setPinOff", true)).for(this.setPinOff);
    await this.change(async () => {
      const current = await this.readOrCreate(...ctxArgs);
      if (current.pinOff === off) return current;
      return this.repo().update(new RemoteSettings({ ...current, pinOff: off }), ...ctxArgs);
    });
    log.info("Updated the entry PIN state", { off });
  }

  /** Sets the stored `open` flag without validation noise. */
  async setOpen(open: boolean, ...args: MaybeContextualArg<any>): Promise<RemoteSettings> {
    return this.change(async () =>
      this.repo().update(new RemoteSettings({ ...(await this.readOrCreate(...args)), open }), ...args)
    );
  }

  private async read(...ctxArgs: MaybeContextualArg<any>): Promise<RemoteSettings | undefined> {
    try {
      return new RemoteSettings(await this.repo().read(DEFAULT_REMOTE_SETTINGS.id, ...ctxArgs));
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private async readOrCreate(...ctxArgs: MaybeContextualArg<any>): Promise<RemoteSettings> {
    return (await this.read(...ctxArgs)) ?? this.repo().create(new RemoteSettings(), ...ctxArgs);
  }

  private change<T>(run: () => Promise<T>): Promise<T> {
    const done = this.changing.then(run);
    this.changing = done.catch(() => undefined);
    return done;
  }

  private repo(): ModelService<RemoteSettings> {
    this.persistence ??= ModelService.forModel<RemoteSettings, ModelService<RemoteSettings>>(RemoteSettings);
    return this.persistence;
  }
}
