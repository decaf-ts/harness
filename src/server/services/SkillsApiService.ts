import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { asHarnessError } from "../../shared/errors";
import { SkillRegistryService } from "../../core/skills/SkillRegistryService";
import type {
  SkillContent,
  SkillLayer,
  SkillSummary,
} from "../../core/skills/SkillRegistryService";
import { SkillRecord } from "../models/SkillRecord";

/**
 * @description Server-side skills facade
 * @summary Exposes the live skill catalog and self-update writes, and mirrors
 * the catalog into the durable {@link SkillRecord} read model so skills are
 * also reachable through generated model routes and the settings UI.
 * @class SkillsApiService
 * @category Server
 */
@service("harness-skill-api")
export class SkillsApiService extends Service {
  @service("harness-skills")
  protected skills!: SkillRegistryService;

  private persistence?: ModelService<SkillRecord>;

  constructor() {
    super();
  }

  /**
   * @description Read the merged skill catalog and refresh the read model
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SkillSummary[]>} the catalog entries.
   * @method
   * @memberOf SkillsApiService
   */
  async catalog(
    ...args: MaybeContextualArg<any>
  ): Promise<SkillSummary[]> {
    const { log } = (await this.logCtx(args, "catalog", true)).for(
      this.catalog
    );
    const catalog = await this.skills.catalog(...args);
    await this.sync(catalog, log, ...args);
    log.debug(`Listed ${catalog.length} harness skill(s)`);
    return catalog;
  }

  /**
   * @description Load one skill's full content
   * @param {string} name - the skill name.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SkillContent>} the loaded skill.
   * @method
   * @memberOf SkillsApiService
   */
  async load(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillContent> {
    const { log } = (await this.logCtx(args, "load", true)).for(this.load);
    const content = await this.skills.load(name, ...args);
    log.info(`Loaded harness skill "${name}"`);
    return content;
  }

  /**
   * @description Persist a self-update write to the requested skill layer
   * @summary Answers with the reloaded skill content even when the name is
   * excluded from the catalog.
   * @param {string} name - the skill name.
   * @param {string} content - the `SKILL.md` content.
   * @param {SkillLayer} layer - the target layer.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SkillContent>} the reloaded skill.
   * @method
   * @memberOf SkillsApiService
   */
  async save(
    name: string,
    content: string,
    layer: SkillLayer,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillContent> {
    const { log } = (await this.logCtx(args, "save", true)).for(this.save);
    await this.skills.save(name, content, layer, ...args);
    const reloaded = await this.skills.loadUnexcluded(name, ...args);
    await this.sync(await this.skills.catalog(...args), log, ...args);
    log.info(`Saved harness skill "${name}" to the ${layer} layer`);
    return reloaded;
  }

  private repo(): ModelService<SkillRecord> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        SkillRecord,
        ModelService<SkillRecord>
      >(SkillRecord);
    }
    return this.persistence;
  }

  private async sync(
    catalog: SkillSummary[],
    log: { error: (message: string, error: unknown) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const repo = this.repo();
    const now = new Date();
    for (const summary of catalog) {
      const record = new SkillRecord({
        name: summary.name,
        description: summary.description,
        source: summary.source,
        path: summary.path,
        updatedAt: now,
      });
      try {
        await repo.update(record, ...args);
      } catch (error) {
        if (!(error instanceof NotFoundError)) {
          const failure = asHarnessError(
            error,
            `Failed to refresh skill "${summary.name}"`,
            "SkillRecordError"
          );
          log.error(`Failed to refresh skill "${summary.name}"`, failure);
          continue;
        }
        try {
          await repo.create(record, ...args);
        } catch (createError) {
          const failure = asHarnessError(
            createError,
            `Failed to persist skill "${summary.name}"`,
            "SkillRecordError"
          );
          log.error(`Failed to persist skill "${summary.name}"`, failure);
        }
      }
    }
  }
}
