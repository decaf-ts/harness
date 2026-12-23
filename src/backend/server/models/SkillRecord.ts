import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { HARNESS_SKILLS_TABLE } from "../../../shared/constants/tables";

/**
 * @description Durable record of one harness skill in the catalog
 * @summary Mirrors the live `SkillRegistryService` catalog into persistence so
 * the skills are addressable through the generated model REST routes and the
 * UI model renderer. The registry remains the source of truth; the record is a
 * read model refreshed on catalog reads and skill writes.
 * @class SkillRecord
 * @category Server
 * @example
 * ```typescript
 * const record = new SkillRecord({
 *   name: "release-notes",
 *   description: "Drafts release notes from merged issues",
 *   source: "project",
 *   updatedAt: new Date(),
 * });
 * ```
 */
@table(HARNESS_SKILLS_TABLE)
@uimodel("div", { class: "dcfh-skill" })
@model()
export class SkillRecord extends Model {
  constructor(data?: ModelArg<SkillRecord>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skill.name.label",
    hidden: true,
  })
  name!: string;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skill.description.label",
  })
  description!: string;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skill.source.label",
  })
  source!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skill.path.label",
    hidden: true,
  })
  path?: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skill.updatedAt.label",
    type: "datetime",
  })
  updatedAt!: Date;
}
