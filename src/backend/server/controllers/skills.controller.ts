import "reflect-metadata";
import { Body, Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { HarnessError } from "../../../shared/errors";
import type {
  SkillImportResult,
  SkillImportScan,
  SkillImportSelection,
  SkillLibraryRow,
  SkillSourceView,
} from "../../../shared/skills";
import {
  SKILL_FILE_MAX_BYTES,
  skillImportSources,
} from "../../core/skills/SkillFsProvider";
import {
  isWritableSkillLayer,
  type SkillContent,
  type SkillSummary,
} from "../../core/skills/SkillRegistryService";
import { SkillsApiService } from "../services/SkillsApiService";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

/**
 * @description HTTP surface for the harness skill catalog and self-updates
 * @class SkillsController
 * @category Server
 */
@Controller("skills")
export class SkillsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly skills: SkillsApiService
  ) {}

  /**
   * @description List the merged skill catalog
   * @return {Promise<SkillSummary[]>} the catalog entries.
   * @method
   * @memberOf SkillsController
   */
  @Get()
  list(): Promise<SkillSummary[]> {
    return this.skills.catalog(this.context);
  }

  /**
   * @description List the global skills folder for Settings
   * @return {Promise<SkillLibraryRow[]>} the rows.
   * @method
   * @memberOf SkillsController
   */
  @Get("library")
  library(): Promise<SkillLibraryRow[]> {
    return this.skills.library(this.context);
  }

  /**
   * @description Find the importable skills of the other agents
   * @return {Promise<SkillImportScan[]>} one group per agent.
   * @method
   * @memberOf SkillsController
   */
  @Get("library/candidates")
  candidates(): Promise<SkillImportScan[]> {
    return this.skills.candidates(this.context);
  }

  /**
   * @description Copy the imported skills from their sources again
   * @return {Promise<SkillLibraryRow[]>} the fresh rows.
   * @method
   * @memberOf SkillsController
   */
  @ComputerOnly()
  @Post("library/refresh")
  refresh(): Promise<SkillLibraryRow[]> {
    return this.skills.refreshLibrary(this.context);
  }

  /**
   * @description Remove the broken skill links
   * @return {Promise<SkillLibraryRow[]>} the fresh rows.
   * @method
   * @memberOf SkillsController
   */
  @ComputerOnly()
  @Post("library/consolidate")
  consolidate(): Promise<SkillLibraryRow[]> {
    return this.skills.consolidateLibrary(this.context);
  }

  /**
   * @description Delete one skill of the global folder
   * @param {string} dir - entry name inside the global folder.
   * @return {Promise<SkillLibraryRow[]>} the fresh rows.
   * @method
   * @memberOf SkillsController
   */
  @ComputerOnly()
  @Delete("library/:dir")
  remove(@Param("dir") dir: string): Promise<SkillLibraryRow[]> {
    return this.skills.deleteLibrary(dir, this.context);
  }

  /**
   * @description Import skill folders into the global folder
   * @param {Object} body - `mode` (`copy` by default) and `selections`.
   * @return {Promise<Object>} the `results` and the fresh `rows`.
   * @method
   * @memberOf SkillsController
   */
  @ComputerOnly()
  @Post("library/import")
  import(
    @Body() body: { mode?: string; selections?: SkillImportSelection[] } = {}
  ): Promise<{ results: SkillImportResult[]; rows: SkillLibraryRow[] }> {
    const { mode = "copy", selections } = body;
    const harnesses = skillImportSources().map((source) => source.id);
    if (
      (mode !== "copy" && mode !== "symlink") ||
      !Array.isArray(selections) ||
      !selections.every(
        (selection) =>
          typeof selection?.path === "string" &&
          (selection.harnessId === undefined ||
            harnesses.includes(selection.harnessId))
      )
    ) {
      throw new HarnessError(
        "Import needs a mode (copy or symlink) and a list of skill folders",
        "ValidationError",
        400
      );
    }
    return this.skills.importLibrary(mode, selections, this.context);
  }

  /**
   * @description Read one listed skill's raw source for the preview
   * @param {string} name - the kebab-case skill name.
   * @return {Promise<SkillSourceView>} the bounded raw source text.
   * @method
   * @memberOf SkillsController
   */
  @Get(":name/source")
  source(@Param("name") name: string): Promise<SkillSourceView> {
    return this.skills.source(name, this.context);
  }

  /**
   * @description Load one skill, or save a self-update when content is supplied
   * @param {string} name - the skill name.
   * @param {Object} body - optional write payload (`content`, `layer`). optional write payload.
   * @return {Promise<SkillContent>} the loaded skill.
   * @method
   * @memberOf SkillsController
   */
  @Post(":name")
  invoke(
    @Param("name") name: string,
    @Body() body: { content?: string; layer?: string } = {}
  ): Promise<SkillContent> {
    if (typeof body?.content === "string") {
      const layer = body.layer ?? "project";
      if (!isWritableSkillLayer(layer)) {
        throw new HarnessError(
          `Unknown skill layer "${layer}"; expected project, custom, or user`,
          "ValidationError",
          400
        );
      }
      if (Buffer.byteLength(body.content, "utf8") > SKILL_FILE_MAX_BYTES) {
        throw new HarnessError(
          `Skill content exceeds ${SKILL_FILE_MAX_BYTES} bytes`,
          "ValidationError",
          400
        );
      }
      return this.skills.save(name, body.content, layer, this.context);
    }
    return this.skills.load(name, this.context);
  }
}
