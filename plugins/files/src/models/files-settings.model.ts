import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type { FileIgnoreRuleInput, WorkspaceIgnoreFiles } from "../contracts.js";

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
 * defaults, and `updatedAt` is a millisecond timestamp refreshed on each update.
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
@table("harness_files_settings")
@model()
export class FilesSettings extends Model {
  constructor(data?: ModelArg<FilesSettings>) {
    super(data);
  }

  /** Fixed singleton id; always {@link FILES_SETTINGS_ID}. */
  @pk()
  id!: string;

  /** Whether `@path` mentions are active. */
  @prop()
  enabled!: boolean;

  /** Global file-ignore rules. */
  @prop()
  @list([String, Object])
  ignoreFiles!: FileIgnoreRuleInput[];

  /** Whether `ignoreFiles` was explicitly saved rather than defaulted. */
  @prop()
  ignoreFilesConfigured!: boolean;

  /** Per-workspace ignore rules. */
  @prop()
  @list([String, Object])
  workspaceIgnoreFiles!: WorkspaceIgnoreFiles[];

  /** Whether pasted `@` tokens are ignored. */
  @prop()
  ignorePastedMentions!: boolean;

  /** Millisecond timestamp of the last update. */
  @prop()
  updatedAt!: number;
}
