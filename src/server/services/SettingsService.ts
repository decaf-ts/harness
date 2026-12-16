import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { asHarnessError } from "../../shared/errors";
import { env, resolveToolGuardMode } from "../../core/config";
import {
  HARNESS_SETTINGS_ID,
  Settings,
  type HarnessSettingsDocument,
} from "../models/settings.model";

/**
 * @description Durable settings access for the harness server
 * @summary Owns the singleton {@link Settings} row. `get()` materializes the
 * row from the environment defaults on first read, and `update()` merges a
 * partial document into the stored values so callers never have to round-trip
 * the whole object.
 * @class SettingsService
 * @category Server
 * @example
 * ```typescript
 * const settings = new SettingsService();
 * const current = await settings.get();
 * await settings.update({ guard: "auto" });
 * ```
 */
@service("harness-settings")
export class SettingsService extends Service {
  private persistence?: ModelService<Settings>;

  constructor() {
    super();
  }

  /**
   * @description Read the current settings document
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<HarnessSettingsDocument>} the persisted settings.
   * @method
   * @memberOf SettingsService
   */
  async get(
    ...args: MaybeContextualArg<any>
  ): Promise<HarnessSettingsDocument> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const row = await this.ensure(...args);
    log.debug("Read harness settings", { id: row.id });
    return { id: row.id, values: row.values, updatedAt: row.updatedAt };
  }

  /**
   * @description Merge a partial settings document into the stored values
   * @param {Record<string, any>} patch - the values to merge.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<HarnessSettingsDocument>} the updated settings.
   * @method
   * @memberOf SettingsService
   */
  async update(
    patch: Record<string, any>,
    ...args: MaybeContextualArg<any>
  ): Promise<HarnessSettingsDocument> {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    const current = await this.ensure(...args);
    const values = { ...(current.values ?? {}), ...(patch ?? {}) };
    const updated = await this.repo().update(
      new Settings({
        id: current.id,
        values,
        updatedAt: new Date(),
      }),
      ...args
    );
    log.info("Updated harness settings", {
      keys: Object.keys(patch ?? {}),
    });
    return {
      id: updated.id,
      values: updated.values,
      updatedAt: updated.updatedAt,
    };
  }

  private defaults(): Record<string, any> {
    return {
      llm: { provider: env.harness.llm.provider },
      guard: resolveToolGuardMode(),
      logging: { level: env.logging.level, style: env.logging.style },
      persistence: { adapter: env.persistence.adapter },
      profile: env.harness.profile,
    };
  }

  private repo(): ModelService<Settings> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<Settings, ModelService<Settings>>(
        Settings
      );
    }
    return this.persistence;
  }

  private async ensure(
    ...args: MaybeContextualArg<any>
  ): Promise<Settings> {
    try {
      return await this.repo().read(HARNESS_SETTINGS_ID, ...args);
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        throw asHarnessError(
          error,
          "Failed to read harness settings",
          "SettingsReadError"
        );
      }
      const created = await this.repo().create(
        new Settings({
          id: HARNESS_SETTINGS_ID,
          values: this.defaults(),
          updatedAt: new Date(),
        }),
        ...args
      );
      return created;
    }
  }
}
