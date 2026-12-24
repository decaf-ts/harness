import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { BadRequestError, NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { DEFAULT_DUMMY_SETTINGS, DUMMY_LETTERS, DummySettings } from "../shared/models/DummySettings.js";

/** What each field accepts; the message names the field, so the page shows it there. */
const RULES: Record<string, [accepts: (value: unknown) => boolean, rule: string]> = {
  reply: [(value) => typeof value === "string" && !!value.trim() && value.length <= 200, "must be a text of 1 to 200 characters"],
  repeat: [(value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 10, "must be a whole number from 1 to 10"],
  letters: [(value) => (DUMMY_LETTERS as readonly unknown[]).includes(value), `must be one of ${DUMMY_LETTERS.join(", ")}`],
  lines: [(value) => typeof value === "boolean", "must be true or false"],
};

/** Reads and writes the settings row. */
@service("harness-dummy-settings")
export class DummySettingsService extends Service {
  private persistence?: ModelService<DummySettings>;
  private changing: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /** The settings; the first call creates the row. */
  async get(...args: MaybeContextualArg<any>): Promise<DummySettings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    return (await this.read(...ctxArgs)) ?? this.change(() => this.readOrCreate(...ctxArgs));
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
    const saved = await this.change(async () =>
      this.repo().update(new DummySettings({ ...(await this.readOrCreate(...ctxArgs)), ...patch }), ...ctxArgs)
    );
    log.info("Updated the dummy settings", { fields: Object.keys(patch) });
    return saved;
  }

  /** The row, when there is one. The constructor gives the default of a field that an older row does not have. */
  private async read(...ctxArgs: MaybeContextualArg<any>): Promise<DummySettings | undefined> {
    try {
      return new DummySettings(await this.repo().read(DEFAULT_DUMMY_SETTINGS.id, ...ctxArgs));
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private async readOrCreate(...ctxArgs: MaybeContextualArg<any>): Promise<DummySettings> {
    return (await this.read(...ctxArgs)) ?? this.repo().create(new DummySettings(), ...ctxArgs);
  }

  /** Runs one change at a time: two at once would create the row twice, or lose a save. */
  private change<T>(run: () => Promise<T>): Promise<T> {
    const done = this.changing.then(run);
    this.changing = done.catch(() => undefined);
    return done;
  }

  private repo(): ModelService<DummySettings> {
    this.persistence ??= ModelService.forModel<DummySettings, ModelService<DummySettings>>(DummySettings);
    return this.persistence;
  }
}
