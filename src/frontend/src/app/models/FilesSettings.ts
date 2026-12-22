/**
 * @module app/models/FilesSettings
 * @description Form model of the Files plugin settings.
 * @summary Extends the plugin's `FilesSettings` and overrides the two ignore-rule lists as text: the
 * form works with strings (`a, b, c`), while the backend keeps lists. The conversion between the
 * two shapes happens in the settings registry, at load and at save time.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { FilesSettings as BaseModel } from "@decaf-ts/harness-files/ui";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import {
  excludedPatternsText,
  ignoreRulesText,
  workspaceIgnoreRulesText,
} from "./ignore-rules";

@uimodel("ngx-decaf-crud-form", { class: "dcf-files-settings-model" })
@model()
export class FilesSettings extends BaseModel {
  constructor(data?: ModelArg<FilesSettings>) {
    super(data as ModelArg<FilesSettings>);
  }

  /** Global ignore rules as comma separated text. */
  @prop()
  @ignoreRulesText()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.files.settings.ignoreFiles.label",
    type: "text",
  })
  // @ts-expect-error the form edits the list as text
  override ignoreFiles!: string;

  /** Excluded glob patterns as comma-separated text. */
  @prop()
  @excludedPatternsText()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.files.settings.excludedPatterns.label",
    type: "text",
  })
  // @ts-expect-error the form edits the list as text
  override excludedPatterns!: string;

  /** Pinned application ids as comma-separated text. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.files.settings.pinnedApps.label",
    type: "text",
  })
  // @ts-expect-error the form edits the list as text
  override pinnedApps!: string;

  /** Per-workspace ignore rules as text (`workspace: rule, rule; workspace: rule`). */
  @prop()
  @workspaceIgnoreRulesText()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.files.settings.workspaceIgnoreFiles.label",
    type: "text",
  })
  // @ts-expect-error the form edits the list as text
  override workspaceIgnoreFiles!: string;
}
