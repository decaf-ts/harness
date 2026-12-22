import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { asHarnessError } from "../../shared/errors";
import { env, resolveToolGuardMode } from "../../core/config";
import {
  DEFAULT_SKILL_PREFERENCES,
  normalizeBrandingSettings,
  normalizeSkillPreferences,
  normalizeWorkspacePreferences,
  validateBrandingPatch,
  type BrandingTarget,
  type SkillPreferences,
} from "../../shared/settings";
import type { SkillRegistryService } from "../../core/skills/SkillRegistryService";
import {
  HARNESS_SETTINGS_ID,
  Settings,
  type HarnessSettingsDocument,
} from "../models/Settings";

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
  /**
   * @description Skill registry receiving the validated `skills` group
   * @type {SkillRegistryService}
   * @category Server
   */
  @service("harness-skills")
  protected skills!: SkillRegistryService;

  private persistence?: ModelService<Settings>;

  private writes: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Read the current settings document
   * @summary A stored document without a `skills` group reads with the
   * default skills preferences filled in.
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
    return {
      id: row.id,
      values: this.withSkillDefaults(row.values),
      updatedAt: row.updatedAt,
    };
  }

  /**
   * @description Merge a partial settings document into the stored values
   * @summary Shallow-merges the top-level keys of the patch into the stored
   * values. When the patch carries the `workspace`, `branding` or `skills`
   * group, the group is validated with the shared settings rules; the stored
   * asset versions in `branding` always win over client-supplied values. A
   * valid `skills` group is pushed into the skill registry after it persists.
   * @param {Record<string, any>} patch - the values to merge.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<HarnessSettingsDocument>} the updated settings.
   * @throws {HarnessError} `ValidationError` (400) on an invalid group.
   * @method
   * @memberOf SettingsService
   */
  async update(
    patch: Record<string, any>,
    ...args: MaybeContextualArg<any>
  ): Promise<HarnessSettingsDocument> {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    return this.exclusive(async () => {
      const current = await this.ensure(...args);
      const incoming: Record<string, any> = { ...(patch ?? {}) };
      if (Object.prototype.hasOwnProperty.call(incoming, "workspace")) {
        incoming.workspace = normalizeWorkspacePreferences(incoming.workspace);
      }
      if (Object.prototype.hasOwnProperty.call(incoming, "branding")) {
        const stored = normalizeBrandingSettings(current.values?.branding);
        const fields = validateBrandingPatch(incoming.branding);
        incoming.branding = {
          ...stored,
          ...fields,
          logoVersion: stored.logoVersion,
          faviconVersion: stored.faviconVersion,
        };
      }
      let skillPreferences: SkillPreferences | undefined;
      if (Object.prototype.hasOwnProperty.call(incoming, "skills")) {
        skillPreferences = normalizeSkillPreferences(incoming.skills);
        incoming.skills = skillPreferences;
      }
      const values = { ...(current.values ?? {}), ...incoming };
      const updated = await this.repo().update(
        new Settings({
          id: current.id,
          values,
          updatedAt: new Date(),
        }),
        ...args
      );
      if (skillPreferences) {
        this.skills?.configure(skillPreferences, ...args);
      }
      log.info("Updated harness settings", {
        keys: Object.keys(patch ?? {}),
      });
      return {
        id: updated.id,
        values: this.withSkillDefaults(updated.values),
        updatedAt: updated.updatedAt,
      };
    });
  }

  /**
   * @description Record the current version of a branding asset
   * @summary Internal server write used by `BrandingService`: updates only the
   * `logoVersion` or `faviconVersion` field of the stored `branding` group,
   * preserving every text field and the sibling version.
   * @param {BrandingTarget} target - the asset target.
   * @param {number} version - the new stored version (`0` when removed).
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<HarnessSettingsDocument>} the updated settings.
   * @method
   * @memberOf SettingsService
   */
  async updateBrandingAssetVersion(
    target: BrandingTarget,
    version: number,
    ...args: MaybeContextualArg<any>
  ): Promise<HarnessSettingsDocument> {
    const { log } = (
      await this.logCtx(args, "updateBrandingAssetVersion", true)
    ).for(this.updateBrandingAssetVersion);
    return this.exclusive(async () => {
      const current = await this.ensure(...args);
      const stored = normalizeBrandingSettings(current.values?.branding);
      const branding = {
        ...stored,
        ...(target === "logo"
          ? { logoVersion: version }
          : { faviconVersion: version }),
      };
      const values = { ...(current.values ?? {}), branding };
      const updated = await this.repo().update(
        new Settings({
          id: current.id,
          values,
          updatedAt: new Date(),
        }),
        ...args
      );
      log.info("Updated branding asset version", { target, version });
      return {
        id: updated.id,
        values: this.withSkillDefaults(updated.values),
        updatedAt: updated.updatedAt,
      };
    });
  }

  /**
   * @description Run one read-merge-write of the settings row at a time
   * @summary Queues the task behind the previous one, whether that one worked
   * or failed, so a failed call never blocks the next. It orders the calls of
   * this process only: two servers on the same database can still overwrite
   * each other.
   * @template T
   * @param {function(): Promise<T>} task - the read-merge-write to run.
   * @return {Promise<T>} the result of the task.
   */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.writes.then(task);
    this.writes = result.catch(() => undefined);
    return result;
  }

  private defaults(): Record<string, any> {
    return {
      llm: { provider: env.harness.llm.provider },
      guard: resolveToolGuardMode(),
      logging: { level: env.logging.level, style: env.logging.style },
      persistence: { adapter: env.persistence.adapter },
      profile: env.harness.profile,
      skills: {
        ...DEFAULT_SKILL_PREFERENCES,
        excludedSkills: [],
        customRoots: [],
      },
    };
  }

  private withSkillDefaults(
    values: Record<string, any> | undefined
  ): Record<string, any> {
    const stored = values ?? {};
    if (stored["skills"] !== undefined) return stored;
    return {
      ...stored,
      skills: {
        ...DEFAULT_SKILL_PREFERENCES,
        excludedSkills: [],
        customRoots: [],
      },
    };
  }

  private repo(): ModelService<Settings> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        Settings,
        ModelService<Settings>
      >(Settings);
    }
    return this.persistence;
  }

  private async ensure(...args: MaybeContextualArg<any>): Promise<Settings> {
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
