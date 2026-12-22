import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { asHarnessError } from "../../shared/errors";
import { env, resolveToolGuardMode } from "../../core/config";
import {
  normalizeBrandingSettings,
  normalizeGeneralPreferences,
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
import { SkillSettings } from "../../shared/settings/SkillSettings";

// The row names folders whose skills are loaded: no generated route. Applied here, as `shared/`
// cannot import for-nest.
expose("never")(SkillSettings);

/** Fixed id of the only skill settings row. */
const SKILL_SETTINGS_ID = "skills";

/**
 * @description Durable settings access for the harness server
 * @summary Owns the singleton {@link Settings} row. `get()` materializes the
 * row from the environment defaults on first read, and `update()` merges a
 * partial document into the stored values so callers never have to round-trip
 * the whole object. The `skills` group lives in its own {@link SkillSettings} row: it is composed
 * into every answer and never written to the general row.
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

  private skillPersistence?: ModelService<SkillSettings>;

  private writes: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Read the current settings document
   * @summary `values.skills` comes from the skill settings row; without one, the group an earlier
   * version kept in the general row is moved there once, and defaults apply when there is none.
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
      values: await this.withSkills(row.values, ...args),
      updatedAt: row.updatedAt,
    };
  }

  /**
   * @description Merge a partial settings document into the stored values
   * @summary Shallow-merges the top-level keys of the patch into the stored
   * values. When the patch carries the `workspace`, `preferences`, `branding` or `skills`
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
      if (Object.prototype.hasOwnProperty.call(incoming, "preferences")) {
        incoming.preferences = normalizeGeneralPreferences(incoming.preferences);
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
      // The old group leaves the general row only after its own row holds it.
      if (skillPreferences) await this.saveSkills(skillPreferences, ...args);
      else await this.skillsOf(current.values, ...args);
      delete incoming.skills;
      const values = await this.withoutSkills(current.values, ...args);
      Object.assign(values, incoming);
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
        values: await this.withSkills(updated.values, ...args),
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
      const values = { ...(await this.withoutSkills(current.values, ...args)), branding };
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
        values: await this.withSkills(updated.values, ...args),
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
    };
  }

  private async withSkills(
    values: Record<string, any> | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<Record<string, any>> {
    return { ...(values ?? {}), skills: await this.skillsOf(values, ...args) };
  }

  /** The general values without the old group, once the skill row exists to hold it. */
  private async withoutSkills(
    values: Record<string, any> | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<Record<string, any>> {
    const rest = { ...(values ?? {}) };
    if (await this.skillRow(...args)) delete rest["skills"];
    return rest;
  }

  /**
   * The skills group: its row, else the group of the general row, moved into a row of its own.
   * An invalid old group is answered as it is and left where it was.
   */
  private async skillsOf(
    values: Record<string, any> | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillPreferences> {
    const row = await this.skillRow(...args);
    if (row) {
      return {
        catalogDescriptionMaxLength: row.catalogDescriptionMaxLength,
        excludedSkills: [...(row.excludedSkills ?? [])],
        customRoots: [...((row.customRoots as string[]) ?? [])],
        watch: row.watch,
      };
    }
    const old = values?.["skills"];
    if (old === undefined) return normalizeSkillPreferences(undefined);
    let preferences: SkillPreferences;
    try {
      preferences = normalizeSkillPreferences(old);
    } catch {
      return old as SkillPreferences;
    }
    await this.saveSkills(preferences, ...args);
    return preferences;
  }

  private async saveSkills(
    preferences: SkillPreferences,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const next = new SkillSettings({
      id: SKILL_SETTINGS_ID,
      ...preferences,
      updatedAt: Date.now(),
    });
    if (await this.skillRow(...args)) await this.skillRepo().update(next, ...args);
    else await this.skillRepo().create(next, ...args);
  }

  private async skillRow(
    ...args: MaybeContextualArg<any>
  ): Promise<SkillSettings | undefined> {
    try {
      return await this.skillRepo().read(SKILL_SETTINGS_ID, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      throw asHarnessError(error, "Failed to read skill settings", "SettingsReadError");
    }
  }

  private skillRepo(): ModelService<SkillSettings> {
    this.skillPersistence ??= ModelService.forModel<
      SkillSettings,
      ModelService<SkillSettings>
    >(SkillSettings);
    return this.skillPersistence;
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
