import "reflect-metadata";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { GenuiEnvironment } from "../config";
import { GENUI_LIMITS } from "../genui/runtime/limits";

export const GENUI_SETTINGS_PANEL_ID = "genui.settings";

function fenceSectionLabel(): string {
  const section = GenuiEnvironment.genui.fence.section;
  return section === false ? "off" : section;
}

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
@uimodel("ngx-decaf-crud-form", { class: "dsw-genui-settings-model" })
@model()
export class GenuiSettings extends Model {
  constructor(data?: ModelArg<GenuiSettings>) {
    super(data);
  }

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Fence section",
    type: "text",
  })
  fenceSection: string = fenceSectionLabel();

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Fence feedback",
    type: "boolean",
  })
  fenceFeedback: boolean = GenuiEnvironment.genui.fence.feedback;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Render UI tool",
    type: "boolean",
  })
  renderUi: boolean = GenuiEnvironment.genui.tools.renderUi;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Validate tool",
    type: "boolean",
  })
  validate: boolean = GenuiEnvironment.genui.tools.validate;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Action relay",
    type: "boolean",
  })
  actions: boolean = GenuiEnvironment.genui.actions.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Lazy assets",
    type: "boolean",
  })
  assets: boolean = GenuiEnvironment.genui.assets.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "HTTP surface",
    type: "boolean",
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
