import "reflect-metadata";
import { open, readFile, stat } from "node:fs/promises";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { asHarnessError, HarnessError } from "../../shared/errors";
import { isSkillName, type SkillSourceView } from "../../shared/skills";
import { SKILL_FILE_MAX_BYTES } from "../../core/skills/SkillFsProvider";
import {
  SkillError,
  SkillRegistryService,
} from "../../core/skills/SkillRegistryService";
import type {
  SkillContent,
  SkillLayer,
  SkillSummary,
} from "../../core/skills/SkillRegistryService";
import { SkillRecord } from "../models/SkillRecord";

function decodeBounded(buffer: Buffer, truncated: boolean): string {
  return new TextDecoder("utf-8").decode(buffer, { stream: truncated });
}

function boundText(text: string): { content: string; truncated: boolean } {
  const buffer = Buffer.from(text, "utf8");
  if (buffer.length <= SKILL_FILE_MAX_BYTES) {
    return { content: text, truncated: false };
  }
  return {
    content: decodeBounded(buffer.subarray(0, SKILL_FILE_MAX_BYTES), true),
    truncated: true,
  };
}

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

  /**
   * @description Read one listed skill's raw source for the preview
   * @summary Validates the kebab-case name (400 on an invalid name), resolves
   * the winning provider through the registry (404 when unknown or excluded),
   * and returns at most 256 KiB of the path that provider listed. A skill
   * without a listed path returns the loaded content without `path`. Content
   * over the limit is cut on a UTF-8 character boundary with `truncated: true`.
   * @param {string} name - the kebab-case skill name.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SkillSourceView>} the bounded raw source.
   * @throws {HarnessError} `ValidationError` (400) when the name is not kebab-case.
   * @throws {SkillError} `SKILL_NOT_FOUND` (404) when the skill is unknown, excluded or its listed file is unreadable.
   * @method
   * @memberOf SkillsApiService
   */
  async source(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillSourceView> {
    const { log } = (await this.logCtx(args, "source", true)).for(this.source);
    if (!isSkillName(name)) {
      throw new HarnessError(
        `Invalid skill name "${String(name)}"; expected kebab-case`,
        "ValidationError",
        400
      );
    }
    const skill = await this.skills.load(name, ...args);
    if (skill.path) {
      let info;
      try {
        info = await stat(skill.path);
      } catch {
        throw new SkillError(
          `Skill "${name}" source is unavailable`,
          "SKILL_NOT_FOUND",
          404
        );
      }
      if (!info.isFile()) {
        throw new SkillError(
          `Skill "${name}" source is unavailable`,
          "SKILL_NOT_FOUND",
          404
        );
      }
      const truncated = info.size > SKILL_FILE_MAX_BYTES;
      let content: string;
      try {
        if (!truncated) {
          content = await readFile(skill.path, "utf8");
        } else {
          const handle = await open(skill.path, "r");
          try {
            const buffer = Buffer.alloc(SKILL_FILE_MAX_BYTES);
            const { bytesRead } = await handle.read(
              buffer,
              0,
              SKILL_FILE_MAX_BYTES,
              0
            );
            content = decodeBounded(buffer.subarray(0, bytesRead), true);
          } finally {
            await handle.close();
          }
        }
      } catch (error: unknown) {
        throw new SkillError(
          `Skill "${name}" source is unavailable: ${
            error instanceof Error ? error.message : String(error)
          }`,
          "SKILL_NOT_FOUND",
          404
        );
      }
      log.info(`Read harness skill source "${name}"`, {
        truncated,
        path: skill.path,
      });
      return { name: skill.name, path: skill.path, content, truncated };
    }
    const bounded = boundText(skill.content);
    log.info(`Read harness skill source "${name}"`, {
      truncated: bounded.truncated,
      path: undefined,
    });
    return { name: skill.name, ...bounded };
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
