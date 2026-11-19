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
 * Client-side projection of the singleton harness settings row.
 *
 * Settings surfaces are decorated models rendered by `ngx-decaf-model-renderer`,
 * so a plugin extends the settings drawer by decorating a model instead of
 * editing page markup.
 */
@uimodel("ngx-decaf-crud-form", { class: "dsw-settings-model", cols: 2 })
@model()
export class HarnessSettingsModel extends Model {
  constructor(data?: ModelArg<HarnessSettingsModel>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.model.label",
    placeholder: "harness.settings.model.placeholder",
  })
  model!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.guard.label",
    placeholder: "harness.settings.guard.placeholder",
  })
  guard!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.theme.label",
    placeholder: "harness.settings.theme.placeholder",
  })
  theme!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.language.label",
    placeholder: "harness.settings.language.placeholder",
  })
  language!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.selfUpdate.label",
    type: "boolean",
  })
  selfUpdate!: boolean;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.updatedAt.label",
    type: "text",
  })
  updatedAt!: string;
}
