import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import type { SelectOption } from "@decaf-ts/harness-plugin-sdk/utils";
import { DEFAULT_GIT_SETTINGS, GIT_COMMIT_MODEL_DEFAULT } from "../settings.js";

let commitModelOptions: SelectOption[] = [
  {
    value: GIT_COMMIT_MODEL_DEFAULT,
    text: "harness.git.settings.commitModel.options.default",
  },
];

/**
 * @description Replace the commit-message model select options
 * @summary Built by the settings section from `GET /ai/providers` with the
 * harness default first and a stored model kept when it left the list.
 * @param {SelectOption[]} options - select options.
 * @return {void}
 * @function setGitCommitModelOptions
 */
export function setGitCommitModelOptions(options: SelectOption[]): void {
  commitModelOptions = [...options];
}

/**
 * @description Read the commit-message model select options
 * @return {SelectOption[]} the cached options.
 * @function getGitCommitModelOptions
 */
export function getGitCommitModelOptions(): SelectOption[] {
  return commitModelOptions;
}

/** Singleton id of the persisted git settings row. */
export const GIT_SETTINGS_ID = DEFAULT_GIT_SETTINGS.id;

/** Table of the persisted git settings singleton row. */
export const GIT_SETTINGS_TABLE = "harness_git_settings";

/**
 * @description Persisted git plugin settings
 * @summary One singleton row in `harness_git_settings`, managed by the
 * `harness-git-settings` service through decaf `ModelService`. The class
 * carries `@uimodel`/`@uielement` metadata so the settings section is drawn by
 * the shared decaf model renderer.
 * @param {ModelArg<GitSettings>} [data] - optional initial values.
 * @class GitSettings
 * @extends Model
 */
// The `@panel` feeds the catalogue the server publishes (`GET /plugins/ui-contributions`), where the settings page
// reads the title and the order of the section. `decaf.plugin.settings` of package.json repeats them for when the
// plugin is off.
@table(GIT_SETTINGS_TABLE)
@panel({ id: "git.settings", pluginId: "git", slot: "sidebar.settings", title: "Git", description: "Worktree isolation, the agent worktree tool, AI commit messages and pull request texts.", order: 30 })
@uimodel("ngx-decaf-crud-form", { class: "dcf-git-settings-model" })
@model()
export class GitSettings extends Model {
  static readonly description =
    "Persisted git plugin settings for worktrees, the agent tool, commit messages and pull request texts.";

  constructor(data?: ModelArg<GitSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_GIT_SETTINGS);
  }

  /** Fixed singleton id; always {@link GIT_SETTINGS_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "harness.git.settings.id.label" })
  id!: string;

  /** Whether the git plugin is enabled; drives the switch of the settings page. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.git.settings.enabled.label",
    switcher: true,
  })
  enabled!: boolean;

  /** Auto-isolate every new session of a git workspace into a fresh worktree. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.git.settings.autoIsolate.label",
    helperText: "harness.git.settings.autoIsolate.description",
    switcher: true,
  })
  autoIsolate!: boolean;

  /** Baseline for auto-created worktrees: the current HEAD or the remote default branch. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.git.settings.autoBaseline.label",
    helperText: "harness.git.settings.autoBaseline.description",
    type: "select",
    startEmpty: false,
    options: [
      {
        value: "current",
        text: "harness.git.settings.autoBaseline.options.current",
      },
      {
        value: "default",
        text: "harness.git.settings.autoBaseline.options.default",
      },
    ],
  })
  autoBaseline!: "current" | "default";

  /** Relative to the repository root, or absolute for a repository-keyed layout. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.git.settings.worktreesPath.label",
    helperText: "harness.git.settings.worktreesPath.description",
    type: "text",
    kind: "folder",
  })
  worktreesPath!: string;

  /** Register the model-facing `git_worktree` tool. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.git.settings.agentTool.label",
    helperText: "harness.git.settings.agentTool.description",
    switcher: true,
  })
  agentTool!: boolean;

  /** Show Generate in the Git commit box and the pull request dialog; when off, no model is ever called. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.git.settings.commitAiEnabled.label",
    helperText: "harness.git.settings.commitAiEnabled.description",
    switcher: true,
  })
  commitAiEnabled!: boolean;

  /**
   * `provider/model` for commit messages and pull request texts; `default` uses the server default model.
   * Hidden while the commit-message switch is off (evaluated against the form values).
   */
  @prop()
  @required()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.git.settings.commitModel.label",
    helperText: "harness.git.settings.commitModel.description",
    type: "select",
    startEmpty: false,
    options: () => getGitCommitModelOptions(),
    hidden: (context: { values?: Record<string, unknown> }) =>
      context?.values?.["commitAiEnabled"] === false,
  })
  commitModel!: string;

  /**
   * Mask secrets in the diff viewer. Switched from the diff itself, so it is neither a field of
   * the settings form nor of the plugin configuration; absent (an older row) means hidden.
   */
  @required()
  @prop()
  redactDiff!: boolean;

  /** Changes tab: draw old and new columns side by side. Saved by `POST /view-options`. */
  @prop()
  diffSideBySide!: boolean;

  /** Changes tab: wrap long lines instead of horizontal scroll. Saved by `POST /view-options`. */
  @prop()
  diffWrap!: boolean;

  /** Changes tab: reload diffs ignoring whitespace (`git diff -w`). Saved by `POST /view-options`. */
  @prop()
  diffHideWhitespace!: boolean;

  /** Changes tab: show the file list column. Saved by `POST /view-options`. */
  @prop()
  fileListOpen!: boolean;

  /** Changes tab: side of the file list (`auto`, `left` or `right`). Saved by `POST /view-options`. */
  @prop()
  fileListPosition!: "auto" | "left" | "right";

  /** Changes tab: group the files by folder. Saved by `POST /view-options`. */
  @prop()
  fileTree!: boolean;

  /** Millisecond timestamp of the last update. */
  @required()
  @prop()
  updatedAt!: number;
}

/**
 * @description Rows of the default settings singleton
 * @param {Partial<GitSettings>} [overrides] - values overriding the defaults.
 * @return {GitSettings} a settings row carrying every default.
 * @function defaultGitSettingsRow
 */
export function defaultGitSettingsRow(
  overrides: Partial<GitSettings> = {}
): GitSettings {
  return new GitSettings({ updatedAt: Date.now(), ...overrides });
}
