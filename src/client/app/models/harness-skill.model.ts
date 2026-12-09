import "reflect-metadata";
import { pk } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * Client-side projection of one catalogued harness skill.
 *
 * The skills surface is rendered from this decorated model so a skill provider
 * can add decorated fields without changing the plugins page.
 */
@uimodel("ngx-decaf-crud-form", { class: "dsw-skill-model" })
@model()
export class HarnessSkillModel extends Model {
  constructor(data?: ModelArg<HarnessSkillModel>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skills.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skills.name.label",
  })
  name!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skills.description.label",
  })
  description!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skills.source.label",
  })
  source!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.skills.path.label",
  })
  path?: string;

  @prop()
  withAi?: boolean;
}
