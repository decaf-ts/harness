import "reflect-metadata";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { WorkflowEnvironment } from "../config";

/**
 * @description Identifier of the workflow settings client contribution
 * @const WORKFLOW_SETTINGS_PANEL_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const WORKFLOW_SETTINGS_PANEL_ID = "workflow.settings";

/**
 * @description Read-only projection of the active workflow configuration
 * @summary A non-persisted, config-backed settings model. Its values mirror
 * {@link WorkflowEnvironment} so the shared decaf model renderer can show the
 * active skill, model, role, subagent (including the model restriction), poteto
 * (including the checkpoint cadence), read-only and surface gates through the
 * plugin's `workflow.settings` panel. Editing happens through `WORKFLOW__...`
 * environment variables; the model carries no write path.
 * @param {ModelArg<WorkflowSettings>} [data] - optional initial field values.
 * @class WorkflowSettings
 * @extends Model
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * import { WorkflowSettings } from "@decaf-ts/harness-workflow";
 *
 * const settings = new WorkflowSettings();
 * console.log(settings.skillsEnabled, settings.subagentMaxDepth);
 * ```
 */
@panel({
  id: WORKFLOW_SETTINGS_PANEL_ID,
  slot: "sidebar",
  title: "Workflow",
  description: "Configure workflow skills, roles, and subagents.",
  order: 35,
  weight: 1,
  width: "md",
  collapsible: true,
  props: { modelId: "workflow" },
})
@uimodel("ngx-decaf-crud-form", { class: "dsw-workflow-settings-model" })
@model()
export class WorkflowSettings extends Model {
  constructor(data?: ModelArg<WorkflowSettings>) {
    super(data);
  }

  /** Whether any bundled skill provider is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Bundled skills",
    type: "boolean",
  })
  skillsEnabled: boolean = WorkflowEnvironment.workflow.skills.enabled;

  /** Whether the generated pstack skill tree is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Pstack skills",
    type: "boolean",
  })
  pstackSkillsEnabled: boolean = WorkflowEnvironment.workflow.skills.pstack;

  /** Whether the vendored cursor-team-kit subset is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Vendored skills",
    type: "boolean",
  })
  vendoredSkillsEnabled: boolean = WorkflowEnvironment.workflow.skills.vendored;

  /** Whether the authored project skills are registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Authored skills",
    type: "boolean",
  })
  authoredSkillsEnabled: boolean = WorkflowEnvironment.workflow.skills.authored;

  /** Whether the `pstack_models` tool is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Model catalogue tool",
    type: "boolean",
  })
  modelsEnabled: boolean = WorkflowEnvironment.workflow.models.enabled;

  /** Whether `pstack_roles` and the role service are registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Role catalog",
    type: "boolean",
  })
  rolesEnabled: boolean = WorkflowEnvironment.workflow.roles.enabled;

  /** Whether the delegation tools and service are registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Subagent delegation",
    type: "boolean",
  })
  subagentEnabled: boolean = WorkflowEnvironment.workflow.subagent.enabled;

  /** Maximum delegation depth; children with a deeper path are rejected. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Subagent max depth",
    type: "number",
  })
  subagentMaxDepth: number = WorkflowEnvironment.workflow.subagent.maxDepth;

  /** Whether the poteto settings surface and prompt section are registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Poteto workflow",
    type: "boolean",
  })
  potetoEnabled: boolean = WorkflowEnvironment.workflow.poteto.enabled;

  /** Default poteto state for sessions without an explicit switch. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Poteto default",
    type: "boolean",
  })
  potetoDefault: boolean = WorkflowEnvironment.workflow.poteto.defaultEnabled;

  /** Whether child routes must be declared in the role catalog. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Restrict subagent models",
    type: "boolean",
  })
  restrictSubagentModels: boolean =
    WorkflowEnvironment.workflow.subagent.restrictModels;

  /** Context-window share that starts a poteto checkpoint cycle. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Checkpoint context percent",
    type: "number",
  })
  checkpointContextPercent: number =
    WorkflowEnvironment.workflow.poteto.checkpoint.contextPercent;

  /** User turns after which the first poteto checkpoint fires. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Checkpoint trigger turns",
    type: "number",
  })
  checkpointTriggerTurns: number =
    WorkflowEnvironment.workflow.poteto.checkpoint.triggerTurns;

  /** User turns between poteto checkpoint reminders. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Checkpoint repeat turns",
    type: "number",
  })
  checkpointRepeatTurns: number =
    WorkflowEnvironment.workflow.poteto.checkpoint.repeatTurns;

  /** Whether read-only session enforcement is installed. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Read-only guard",
    type: "boolean",
  })
  readonlyEnabled: boolean = WorkflowEnvironment.workflow.readonly.enabled;

  /** Additional write-capable tool names denied in read-only sessions. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Extra read-only write tools",
    type: "text",
  })
  readonlyWriteTools: string = WorkflowEnvironment.workflow.readonly.writeTools;

  /** Whether the `/workflow` controller is mounted. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "HTTP surface",
    type: "boolean",
  })
  surfaceEnabled: boolean = WorkflowEnvironment.workflow.surface.enabled;
}
