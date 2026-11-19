import "reflect-metadata";
import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { HarnessError } from "../../core/errors.js";
import {
  isSkillLayer,
  type SkillContent,
  type SkillSummary,
} from "../../core/skills/SkillRegistryService.js";
import { SkillsApiService } from "../services/SkillsApiService.js";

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
      if (!isSkillLayer(layer)) {
        throw new HarnessError(
          `Unknown skill layer "${layer}"; expected project, custom, or user`,
          "ValidationError",
          400
        );
      }
      return this.skills.save(name, body.content, layer, this.context);
    }
    return this.skills.load(name, this.context);
  }
}
