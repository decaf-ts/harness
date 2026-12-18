import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { GENUI_SETTINGS_TABLE } from "../constants";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { GenuiEnvironment } from "../config";
import { GENUI_LIMITS } from "../genui/runtime/limits";

export const GENUI_SETTINGS_PANEL_ID = "genui.settings";

/**
 * @description Primary key of the genui settings singleton row
 * @const GENUI_SETTINGS_ID
 * @type {string}
 * @category Plugins
 */
export const GENUI_SETTINGS_ID = "genui";

function fenceSectionLabel(): string {
  const section = GenuiEnvironment.genui.fence.section;
  return section === false ? "off" : section;
}

@table(GENUI_SETTINGS_TABLE)
@panel({
  id: GENUI_SETTINGS_PANEL_ID,
  slot: "sidebar",
  title: "GenUI",
  description: "Configure generative UI rendering and validation.",
  order: 50,
  weight: 1,
  width: "md",
  collapsible: true,
  props: { modelId: "genui" },
})
@uimodel("ngx-decaf-crud-form", { class: "dcfh-genui-settings-model" })
@model()
export class GenuiSettings extends Model {
  constructor(data?: ModelArg<GenuiSettings>) {
    super(data);
  }

  /** Fixed singleton id; always {@link GENUI_SETTINGS_ID}. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "Id",
    hidden: ["create", "update", "read", "delete"],
  })
  id: string = GENUI_SETTINGS_ID;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Fence section",
    type: "text",
  })
  fenceSection: string = fenceSectionLabel();

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Fence feedback",
    switcher: true,
  })
  fenceFeedback: boolean = GenuiEnvironment.genui.fence.feedback;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Render UI tool",
    switcher: true,
  })
  renderUi: boolean = GenuiEnvironment.genui.tools.renderUi;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Validate tool",
    switcher: true,
  })
  validate: boolean = GenuiEnvironment.genui.tools.validate;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Action relay",
    switcher: true,
  })
  actions: boolean = GenuiEnvironment.genui.actions.enabled;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Lazy assets",
    switcher: true,
  })
  assets: boolean = GenuiEnvironment.genui.assets.enabled;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "HTTP surface",
    switcher: true,
  })
  surface: boolean = GenuiEnvironment.genui.surface.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Max nodes",
    type: "number",
  })
  maxNodes: number = GENUI_LIMITS.maxNodes;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Max depth",
    type: "number",
  })
  maxDepth: number = GENUI_LIMITS.maxDepth;
}
