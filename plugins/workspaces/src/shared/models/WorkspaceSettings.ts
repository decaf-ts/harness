/**
 * @module harness-workspaces/shared/models/WorkspaceSettings
 * @description The settings model of the plugin: the stored row and the Workspace group of the settings page.
 * @summary One row with a fixed id, stored by `harness-workspace-settings`. The provider/model and
 * discovered-editor options come from module-level catalogues filled when the group is loaded, before
 * the model is constructed.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, model, type ModelArg, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { parseSelectOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import {
  SIDEBAR_ACTIONS_MODES,
  SIDEBAR_COLLAPSE_MODES,
  type SidebarActionsMode,
  type SidebarCollapseMode,
} from "../constants/sidebar";
import { WORKSPACE_SETTINGS_TABLE } from "../constants/tables";
import { ARCHIVE_RETENTION_DAYS, DEFAULT_WORKSPACE_SETTINGS } from "../settings";

/** One provider/model select option. */
export interface ProviderModelOption {
  value: string;
  text: string;
}

let providerModelOptions: ProviderModelOption[] = [];
let editorOptions: ProviderModelOption[] = [];

/** Minimal discovered application row used to build the editor select options. */
export interface OpenInAppRow {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
}

/**
 * @description Replace the Default editor select options
 * @param {ProviderModelOption[]} options - options built from discovered editors.
 * @return {void}
 * @function setEditorOptions
 */
export function setEditorOptions(options: ProviderModelOption[]): void {
  editorOptions = [...options];
}

/**
 * @description Read the Default editor select options
 * @return {ProviderModelOption[]} the cached options.
 * @function getEditorOptions
 */
export function getEditorOptions(): ProviderModelOption[] {
  return editorOptions;
}

/**
 * @description Build the Default editor options from discovered applications
 * @summary Keeps only applications of kind `editor` (never the file manager or
 * terminals), in discovery order, using each app's own name as the option
 * text and its id as the option value.
 * @param {readonly OpenInAppRow[]} apps - discovered application rows.
 * @return {ProviderModelOption[]} the editor select options.
 * @function editorOptionsFromApps
 */
export function editorOptionsFromApps(
  apps: readonly OpenInAppRow[]
): ProviderModelOption[] {
  return apps
    .filter((app) => app.kind === "editor")
    .map((app) => ({ value: app.id, text: app.name }));
}

/**
 * @description Replace the Default editor options from a discovery response
 * @param {readonly OpenInAppRow[]} apps - discovered application rows.
 * @return {void}
 * @function setEditorOptionsFromApps
 */
export function setEditorOptionsFromApps(
  apps: readonly OpenInAppRow[]
): void {
  setEditorOptions(editorOptionsFromApps(apps));
}

/**
 * @description Replace the provider/model select options
 * @param {ProviderModelOption[]} options - options built from `/ai/providers`.
 * @return {void}
 * @function setProviderModelOptions
 */
export function setProviderModelOptions(
  options: ProviderModelOption[]
): void {
  providerModelOptions = [...options];
}

/**
 * @description Read the provider/model select options
 * @return {ProviderModelOption[]} the cached options.
 * @function getProviderModelOptions
 */
export function getProviderModelOptions(): ProviderModelOption[] {
  return providerModelOptions;
}

/**
 * @description Encode a provider/model pair as a select option value
 * @param {string} provider - provider id.
 * @param {string} model - model id.
 * @return {string} the encoded option value.
 * @function encodeProviderModel
 */
export function encodeProviderModel(provider: string, model: string): string {
  return JSON.stringify([provider, model]);
}

/**
 * @description Decode a select option value into a provider/model pair
 * @param {unknown} value - encoded option value.
 * @return {{ provider: string; model: string } | null} the decoded pair, or `null`.
 * @function decodeProviderModel
 */
export function decodeProviderModel(
  value: unknown
): { provider: string; model: string } | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === "string" &&
      typeof parsed[1] === "string" &&
      parsed[0].trim() &&
      parsed[1].trim()
    ) {
      return { provider: parsed[0], model: parsed[1] };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * @description Decorated workspace settings model
 * @summary The backend closes the generated routes with `expose("never")`: the service validates
 * and merges every write.
 * @class WorkspaceSettings
 * @extends Model
 */
@table(WORKSPACE_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", {
  class: "dcf-workspace-settings-model",
})
@model()
export class WorkspaceSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Workspace settings of the harness.";

  constructor(data?: ModelArg<WorkspaceSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_WORKSPACE_SETTINGS);
  }

  /** Fixed id of the only row; always the one of {@link DEFAULT_WORKSPACE_SETTINGS}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.general.sections.workspace" })
  id!: string;

  /**
   * Selected default provider/model pair encoded as an option value. The pair itself is the default of
   * the providers (`/providers/default`); the row leaves it empty.
   */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.defaultModel.label",
    type: "select",
    helperText: "settings.workspace.defaultModel.description",
    translatable: false,
    options: () => getProviderModelOptions(),
  })
  defaultModel!: string;

  /** Server-discovered application id opened by the Workspace "Open with" button. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.defaultEditor.label",
    type: "select",
    helperText: "settings.workspace.defaultEditor.description",
    translatable: false,
    options: () => getEditorOptions(),
  })
  defaultEditor!: string;

  /** How the sidebar renders while collapsed. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.sidebarCollapse.label",
    type: "select",
    helperText: "settings.workspace.sidebarCollapse.description",
    startEmpty: false,
    options: parseSelectOptions(SIDEBAR_COLLAPSE_MODES, { label: "settings.workspace.sidebarCollapse.options" }),
  })
  sidebarCollapse!: SidebarCollapseMode;

  /** How the sidebar header actions render. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.sidebarActions.label",
    type: "select",
    helperText: "settings.workspace.sidebarActions.description",
    startEmpty: false,
    options: parseSelectOptions(SIDEBAR_ACTIONS_MODES, { label: "settings.workspace.sidebarActions.options" }),
  })
  sidebarActions!: SidebarActionsMode;

  /** Repository-relative folder that holds project documents, skills and specs. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.workFolder.label",
    type: "text",
    helperText: "settings.workspace.workFolder.description",
  })
  workFolder!: string;

  /** Turns a session must exceed before the chat turn rail shows. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.turnRailThreshold.label",
    type: "number",
    helperText: "settings.workspace.turnRailThreshold.description",
    min: 0,
  })
  turnRailThreshold!: number;

  /**
   * Whether a conversation can be deleted for good from its menu; off by default.
   * An older stored row without the field reads as off.
   */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.deleteConversations.label",
    helperText: "settings.workspace.deleteConversations.description",
    switcher: true,
  })
  deleteConversations!: boolean;

  /** Whether the server archives the conversations nobody used for {@link archiveRetention} days; off by default. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.autoArchive.label",
    helperText: "settings.workspace.autoArchive.description",
    switcher: true,
  })
  autoArchive!: boolean;

  /** Days without activity after which a conversation is old. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.workspace.archiveRetention.label",
    helperText: "settings.workspace.archiveRetention.description",
    type: "select",
    startEmpty: false,
    enabledBy: "autoArchive",
    options: parseSelectOptions(ARCHIVE_RETENTION_DAYS, { label: "settings.workspace.archiveRetention.options" }),
  })
  archiveRetention!: (typeof ARCHIVE_RETENTION_DAYS)[number];

  /**
   * Hash an earlier version kept here. `harness-workspace-settings` moves it to the secret vault and
   * empties the field; nothing else writes it.
   */
  @prop()
  approvalPinHash!: string;

  /** Whether approvals ask the PIN. Only the PIN route changes it: turning off asks the PIN. */
  @prop()
  approvalPinEnabled!: boolean;

  /** Digits of the next PIN created; a saved PIN keeps the length it was created with. */
  @prop()
  approvalPinLength!: number;

  /** Millisecond timestamp of the last save. */
  @required()
  @prop()
  updatedAt!: number;
}
