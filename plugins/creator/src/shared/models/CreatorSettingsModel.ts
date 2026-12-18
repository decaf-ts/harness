import "reflect-metadata";
import { pk } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";

export const CREATOR_SETTINGS_ID = "creator";

@panel({
  id: "creator.settings",
  slot: "sidebar",
  title: "harness.creator.title",
  description:
    "Creator console settings for plugin generation and installation.",
  order: 70,
  weight: 1,
  width: "md",
  collapsible: true,
  props: { modelId: CREATOR_SETTINGS_ID },
})
@uimodel("ngx-decaf-crud-form", { class: "dcfh-creator-settings-model" })
@model()
export class CreatorSettingsModel extends Model {
  constructor(data?: ModelArg<CreatorSettingsModel>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.creator.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.creator.status.label",
    readonly: true,
  })
  status!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.creator.source.label",
    readonly: true,
  })
  source!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.creator.skills.label",
    type: "number",
    readonly: true,
  })
  skills!: number;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.creator.revision.label",
    type: "number",
    readonly: true,
  })
  revision!: number;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.creator.key.label",
    placeholder: "harness.creator.key.placeholder",
    type: "password",
    autocomplete: "off",
  })
  key!: string;
}
