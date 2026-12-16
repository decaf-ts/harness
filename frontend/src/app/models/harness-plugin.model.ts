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
 * Client-side projection of one installed harness plugin.
 *
 * Plugins are the unit of application customisation; the plugins page renders
 * this decorated model through the shared model renderer so plugin-provided
 * fields appear without bespoke markup.
 */
@uimodel("ngx-decaf-crud-form", { class: "dsw-plugin-model" })
@model()
export class HarnessPluginModel extends Model {
  constructor(data?: ModelArg<HarnessPluginModel>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.plugins.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.plugins.name.label",
  })
  name!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.plugins.version.label",
  })
  version!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.plugins.enabled.label",
  })
  enabled!: boolean;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.plugins.state.label",
  })
  state!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.plugins.bundles.label",
  })
  bundles!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.plugins.error.label",
  })
  error!: string;
}
