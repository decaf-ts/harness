import "reflect-metadata";
import { open, readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { asHarnessError, HarnessError } from "../../../shared/errors";
import {
  isSkillName,
  type SkillImportMode,
  type SkillImportScan,
  type SkillImportResult,
  type SkillImportSelection,
  type SkillLibraryRow,
  type SkillSourceView,
} from "../../../shared/skills";
import {
  consolidateSkillLibrary,
  deleteSkill,
  importSkills,
  listSkillLibrary,
  refreshSkillLibrary,
  scanSkillImports,
} from "../../core/skills/SkillLibrary";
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
import { SkillImport } from "../models/SkillImport";
import { SkillRecord } from "../models/SkillRecord";
import type { SettingsService } from "./SettingsService";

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

  @service("harness-settings")
  protected settings!: SettingsService;

  private persistence?: ModelService<SkillRecord>;
  private importPersistence?: ModelService<SkillImport>;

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
   * @description List the global skills folder for Settings
   * @summary Each row says whether the skill is switched on. An excluded name that
   * is not in the folder is listed too, switched off, so it can be switched on again.
   * @param {...MaybeContextualArg<any>} args - optional context and tracing arguments.
   * @return {Promise<SkillLibraryRow[]>} the rows, sorted by name.
   * @method
   * @memberOf SkillsApiService
   */
  async library(
    ...args: MaybeContextualArg<any>
  ): Promise<SkillLibraryRow[]> {
    const { log } = (await this.logCtx(args, "library", true)).for(
      this.library
    );
    const rows: SkillLibraryRow[] = (await listSkillLibrary()).map((row) => ({
      ...row,
      enabled: !this.skills.isExcluded(row.name),
    }));
    const listed = new Set(rows.map((row) => row.name));
    for (const name of this.skills.preferences().excludedSkills) {
      if (listed.has(name)) continue;
      rows.push({
        name,
        dir: "",
        description: "",
        path: "",
        content: "",
        enabled: false,
      });
    }
    log.debug(`Skill library holds ${rows.length} skill(s)`);
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * @description Find the importable skills of the other agents
   * @param {...MaybeContextualArg<any>} args - optional context and tracing arguments.
   * @return {Promise<SkillImportScan[]>} one group per agent.
   * @method
   * @memberOf SkillsApiService
   */
  async candidates(
    ...args: MaybeContextualArg<any>
  ): Promise<SkillImportScan[]> {
    await this.logCtx(args, "candidates", true);
    return scanSkillImports();
  }

  /**
   * @description Copy the imported skills from their sources again and list the folder
   * @summary The record of a folder that is gone or is no longer an import is
   * dropped; the folder stays.
   * @param {...MaybeContextualArg<any>} args - optional context and tracing arguments.
   * @return {Promise<SkillLibraryRow[]>} the fresh rows.
   * @method
   * @memberOf SkillsApiService
   */
  async refreshLibrary(
    ...args: MaybeContextualArg<any>
  ): Promise<SkillLibraryRow[]> {
    await this.logCtx(args, "refreshLibrary", true);
    const records = (await this.imports()
      .select()
      .execute(...args)) as SkillImport[];
    const forgotten = await refreshSkillLibrary(
      Object.fromEntries(records.map(({ name, source }) => [name, source]))
    );
    for (const name of forgotten) {
      await this.imports().delete(name, ...(args as []));
    }
    this.skills.rescan(...args);
    return this.library(...args);
  }

  /**
   * @description Remove the broken skill links and list the folder
   * @param {...MaybeContextualArg<any>} args - optional context and tracing arguments.
   * @return {Promise<SkillLibraryRow[]>} the fresh rows.
   * @method
   * @memberOf SkillsApiService
   */
  async consolidateLibrary(
    ...args: MaybeContextualArg<any>
  ): Promise<SkillLibraryRow[]> {
    await this.logCtx(args, "consolidateLibrary", true);
    await consolidateSkillLibrary();
    this.skills.rescan(...args);
    return this.library(...args);
  }

  /**
   * @description Delete one skill of the global folder and list the folder
   * @summary Drops its import record. Its name leaves `excludedSkills` only when no other source holds it, so
   * deleting never switches another skill of the same name on.
   * @param {string} dir - entry name inside the global folder.
   * @param {...MaybeContextualArg<any>} args - optional context and tracing arguments.
   * @return {Promise<SkillLibraryRow[]>} the fresh rows.
   * @method
   * @memberOf SkillsApiService
   */
  async deleteLibrary(
    dir: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillLibraryRow[]> {
    const { log } = (await this.logCtx(args, "deleteLibrary", true)).for(
      this.deleteLibrary
    );
    const name = await deleteSkill(dir);
    await this.record(dir, undefined, ...args);
    this.skills.rescan(...args);
    if (this.skills.preferences().excludedSkills.includes(name)) {
      const held = await this.skills.loadUnexcluded(name, ...args).then(
        () => true,
        () => false
      );
      if (!held) await this.include([name], ...args);
    }
    log.info("Deleted skill", { dir });
    return this.library(...args);
  }

  /**
   * @description Import skill folders of other agents into the global folder
   * @summary The source of each copy is recorded. An imported skill that was
   * switched off is switched on.
   * @param {SkillImportMode} mode - copy or link.
   * @param {SkillImportSelection[]} selections - source folders.
   * @param {...MaybeContextualArg<any>} args - optional context and tracing arguments.
   * @return {Promise<Object>} one `results` entry per selection and the fresh `rows`.
   * @method
   * @memberOf SkillsApiService
   */
  async importLibrary(
    mode: SkillImportMode,
    selections: SkillImportSelection[],
    ...args: MaybeContextualArg<any>
  ): Promise<{ results: SkillImportResult[]; rows: SkillLibraryRow[] }> {
    const { log } = (await this.logCtx(args, "importLibrary", true)).for(
      this.importLibrary
    );
    const results = await importSkills(mode, selections);
    const imported = results.filter((result) => result.status === "imported");
    for (const { name, path } of imported) {
      await this.record(
        name,
        mode === "copy" ? resolve(path) : undefined,
        ...args
      );
    }
    this.skills.rescan(...args);
    await this.switchOn(
      imported.map((result) => result.name),
      ...args
    );
    log.info("Imported skills", {
      mode,
      imported: imported.length,
      selected: selections.length,
    });
    return { results, rows: await this.library(...args) };
  }

  private imports(): ModelService<SkillImport> {
    this.importPersistence ??= ModelService.forModel<
      SkillImport,
      ModelService<SkillImport>
    >(SkillImport);
    return this.importPersistence;
  }

  /** Keep the source of a copied folder; a linked one (no source) keeps none. */
  private async record(
    name: string,
    source: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    let exists = true;
    try {
      await this.imports().read(name, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      exists = false;
    }
    if (!source) {
      if (exists) await this.imports().delete(name, ...(args as []));
      return;
    }
    const record = new SkillImport({ name, source, updatedAt: Date.now() });
    if (exists) await this.imports().update(record, ...args);
    else await this.imports().create(record, ...args);
  }

  /** Take the skills of these library folders out of `excludedSkills`. */
  private async switchOn(
    folders: string[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    // The preference holds skill names, which may differ from the folder name.
    const names = new Set(
      (await listSkillLibrary())
        .filter((row) => folders.includes(row.dir))
        .map((row) => row.name)
    );
    await this.include(names, ...args);
  }

  /** Take these names out of `excludedSkills`. */
  private async include(
    names: Iterable<string>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const off = new Set(names);
    const preferences = this.skills.preferences();
    const excludedSkills = preferences.excludedSkills.filter(
      (name) => !off.has(name)
    );
    if (excludedSkills.length === preferences.excludedSkills.length) return;
    await this.settings.update(
      { skills: { ...preferences, excludedSkills } },
      ...args
    );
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
