import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { FILES_SETTINGS_TABLE } from "../constants/tables";
import {
  Model,
  type ModelArg,
  list,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import type { FileIgnoreRuleInput, WorkspaceIgnoreFiles } from "../contracts";
import {
  excludedPatternsText,
  ignoreRulesText,
  workspaceIgnoreRulesText,
} from "../ignore-rules";
import { defaultAtFileSettings } from "../defaults";

/**
 * @description Primary key of the settings singleton row
 * @summary The files settings are stored as one row with a fixed id, so every
 * read and update targets the same record.
 * @const FILES_SETTINGS_ID
 * @type {string}
 * @memberOf module:harness-files
 */
export const FILES_SETTINGS_ID = "files";

/**
 * @description Persisted files plugin settings
 * @summary One singleton row in `harness_files_settings`, managed by
 * {@link FilesSettingsService}. `id` is the fixed {@link FILES_SETTINGS_ID};
 * every other field maps to a mutable setting. `ignoreFilesConfigured`
 * distinguishes an explicitly saved empty global list from the built-in
 * defaults, `openInPlace` is off so a file opens in a tab of its own by default, and
 * `updatedAt` is a millisecond timestamp refreshed on each update.
 * The class carries additive `@uimodel`/`@uielement` metadata so the files
 * settings surface can render it through the shared decaf model renderer. The
 * form edits the list fields as text, converted by `filesFormValues` and
 * `filesSettingsUpdates`; the row keeps lists.
 * @param {ModelArg<FilesSettings>} [data] - optional initial property bag.
 * @class FilesSettings
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesSettings, FILES_SETTINGS_ID } from "@decaf-ts/harness-files";
 *
 * const row = new FilesSettings({
 *   id: FILES_SETTINGS_ID,
 *   enabled: true,
 *   ignoreFiles: ["Thumbs.db"],
 *   ignoreFilesConfigured: true,
 *   workspaceIgnoreFiles: [],
 *   ignorePastedMentions: true,
 *   updatedAt: Date.now(),
 * });
 * console.log(row.id, row.enabled);
 * ```
 */
@table(FILES_SETTINGS_TABLE)
@panel({
  id: "files.settings",
  slot: "sidebar",
  title: "harness.plugins.config.filesTitle",
  description: "Configure workspace file search and mention behavior.",
  order: 40,
  weight: 1,
  width: "md",
  collapsible: true,
  props: { modelId: "files" },
})
@uimodel("ngx-decaf-crud-form", { class: "dcf-files-settings-model" })
@model()
export class FilesSettings extends Model {
  static readonly description =
    "Persisted files plugin settings for workspace search, @path mentions, and the file surface.";

  constructor(data?: ModelArg<FilesSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, { id: FILES_SETTINGS_ID }, defaultAtFileSettings());
  }

  /** Fixed singleton id; always {@link FILES_SETTINGS_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "harness.files.settings.id.label" })
  id!: string;

  /** Whether `@path` mentions are active. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.enabled.label",
    switcher: true,
  })
  enabled!: boolean;

  /** Global file-ignore rules. */
  @prop()
  @list([String, Object])
  @ignoreRulesText()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.ignoreFiles.label",
    type: "text",
  })
  ignoreFiles!: FileIgnoreRuleInput[];

  /** Whether `ignoreFiles` was explicitly saved rather than defaulted. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.ignoreFilesConfigured.label",
    switcher: true,
  })
  ignoreFilesConfigured!: boolean;

  /** Per-workspace ignore rules. */
  @prop()
  @list([String, Object])
  @workspaceIgnoreRulesText()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.workspaceIgnoreFiles.label",
    type: "text",
  })
  workspaceIgnoreFiles!: WorkspaceIgnoreFiles[];

  /** Whether pasted `@` tokens are ignored. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.ignorePastedMentions.label",
    switcher: true,
  })
  ignorePastedMentions!: boolean;

  /** Glob patterns left out of the tree and the search. */
  @prop()
  @list([String])
  @excludedPatternsText()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.excludedPatterns.label",
    type: "text",
  })
  excludedPatterns?: string[];

  /** Whether chains of single folders show as one row. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.compactFolders.label",
    switcher: true,
  })
  compactFolders?: boolean;

  /** Whether the editor marks the lines git sees as changed. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.gitGutter.label",
    switcher: true,
  })
  gitGutter?: boolean;

  /** Ids of the applications pinned to the first level of the row menus. */
  @prop()
  @list([String])
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.pinnedApps.label",
    type: "text",
  })
  pinnedApps?: string[];

  /** Whether a file opens in place in the tab instead of in a tab of its own. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.openInPlace.label",
    switcher: true,
  })
  openInPlace?: boolean;

  /** Whether a file clicked in the tree opens in a pane beside it; on by default. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.splitView.label",
    switcher: true,
  })
  splitView?: boolean;

  /** Whether closing or leaving a file with unsaved text asks to discard it; off keeps the text. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.askUnsaved.label",
    switcher: true,
  })
  askUnsaved?: boolean;

  /** Millisecond timestamp of the last update. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.files.settings.updatedAt.label",
    type: "number",
  })
  updatedAt!: number;
}
