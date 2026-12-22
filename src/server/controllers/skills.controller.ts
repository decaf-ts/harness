import "reflect-metadata";
import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { HarnessError } from "../../shared/errors";
import type { SkillSourceView } from "../../shared/skills";
import { SKILL_FILE_MAX_BYTES } from "../../core/skills/SkillFsProvider";
import {
  isWritableSkillLayer,
  type SkillContent,
  type SkillSummary,
} from "../../core/skills/SkillRegistryService";
import { SkillsApiService } from "../services/SkillsApiService";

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
