import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { BadRequestError, NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { DEFAULT_DUMMY_SETTINGS, DummySettings } from "../shared/models/DummySettings.js";

/** What each field accepts; the message names the field, so the page shows it there. */
const RULES: Record<string, [accepts: (value: unknown) => boolean, rule: string]> = {
  reply: [(value) => typeof value === "string" && !!value.trim() && value.length <= 200, "must be a text of 1 to 200 characters"],
  repeat: [(value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 10, "must be a whole number from 1 to 10"],
};

/** Reads and writes the settings row. */
@service("harness-dummy-settings")
export class DummySettingsService extends Service {
  private persistence?: ModelService<DummySettings>;

  constructor() {
    super();
  }

  /** The settings; the first call creates the row. */
  async get(...args: MaybeContextualArg<any>): Promise<DummySettings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    try {
      // The constructor gives the default of a field that an older row does not have.
      return new DummySettings(await this.repo().read(DEFAULT_DUMMY_SETTINGS.id, ...ctxArgs));
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      return this.repo().create(new DummySettings(), ...ctxArgs);
    }
  }

  /** Saves the given fields; refuses with 400 a field that is unknown or not valid. */
  async update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<DummySettings> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(this.update);
    if (!isPlainObject(patch)) throw new BadRequestError("The settings must be an object");
    for (const [field, value] of Object.entries(patch)) {
      if (!Object.hasOwn(RULES, field)) throw new BadRequestError(`Unknown field "${field}"`);
      const [accepts, rule] = RULES[field];
      if (!accepts(value)) throw new BadRequestError(`${field} ${rule}`);
    }
    const saved = await this.repo().update(new DummySettings({ ...(await this.get(...ctxArgs)), ...patch }), ...ctxArgs);
    log.info("Updated the dummy settings", { fields: Object.keys(patch) });
    return saved;
  }

  private repo(): ModelService<DummySettings> {
    this.persistence ??= ModelService.forModel<DummySettings, ModelService<DummySettings>>(DummySettings);
    return this.persistence;
  }
}
