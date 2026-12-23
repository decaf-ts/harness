import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { DEFAULT_GIT_SETTINGS } from "../settings.js";

/** One select option of the commit-message model field. */
export interface GitCommitModelOption {
  /** `provider/model`, or empty for the harness default. */
  value: string;
  /** Already readable label, or a translation key. */
  text: string;
}

/**
 * @description Value of the default model in the commit-model select
 * @summary An option with an empty value leaves the select blank. It is stored as `""`.
 * @const GIT_COMMIT_MODEL_DEFAULT
 */
export const GIT_COMMIT_MODEL_DEFAULT = "default";

let commitModelOptions: GitCommitModelOption[] = [
  {
    value: GIT_COMMIT_MODEL_DEFAULT,
    text: "harness.git.settings.commitModel.options.default",
  },
];

/**
 * @description Replace the commit-message model select options
 * @summary Built by the settings registry from `GET /ai/providers` with the
 * harness default first and a stored model kept when it left the list.
 * @param {GitCommitModelOption[]} options - select options.
 * @return {void}
 * @function setGitCommitModelOptions
 */
export function setGitCommitModelOptions(options: GitCommitModelOption[]): void {
  commitModelOptions = [...options];
}

/**
 * @description Read the commit-message model select options
 * @return {GitCommitModelOption[]} the cached options.
 * @function getGitCommitModelOptions
 */
export function getGitCommitModelOptions(): GitCommitModelOption[] {
  return commitModelOptions;
}

/** Singleton id of the persisted git settings row. */
export const GIT_SETTINGS_ID = "git";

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
@table(GIT_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcfh-git-settings-model" })
@model()
export class GitSettings extends Model {
  static readonly description =
    "Persisted git plugin settings for worktrees, the agent tool and commit messages.";

  constructor(data?: ModelArg<GitSettings>) {
    super(data);
  }

  /** Fixed singleton id; always {@link GIT_SETTINGS_ID}. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.git.settings.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  /** Whether the git plugin is enabled; drives the switch of the settings page. */
  @required()
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "harness.git.settings.enabled.label",
    switcher: true,
  })
  enabled!: boolean;

  /** Auto-isolate every new session of a git workspace into a fresh worktree. */
  @required()
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "harness.git.settings.autoIsolate.label",
    helperText: "harness.git.settings.autoIsolate.description",
    switcher: true,
  })
  autoIsolate!: boolean;

  /** Baseline for auto-created worktrees: the current HEAD or the remote default branch. */
  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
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
  @uielement("ngx-decaf-crud-field", {
    label: "harness.git.settings.worktreesPath.label",
    helperText: "harness.git.settings.worktreesPath.description",
    type: "text",
  })
  worktreesPath!: string;

  /** Register the model-facing `git_worktree` tool. */
  @required()
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "harness.git.settings.agentTool.label",
    helperText: "harness.git.settings.agentTool.description",
    switcher: true,
  })
  agentTool!: boolean;

  /** Show Generate in the Git commit box; when off, no model is ever called. */
  @required()
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "harness.git.settings.commitAiEnabled.label",
    helperText: "harness.git.settings.commitAiEnabled.description",
    switcher: true,
  })
  commitAiEnabled!: boolean;

  /**
   * `provider/model` for commit messages; empty uses the server default model.
   * Hidden while the commit-message switch is off (evaluated against the form values).
   */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.git.settings.commitModel.label",
    helperText: "harness.git.settings.commitModel.description",
    type: "select",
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
  return new GitSettings({
    id: GIT_SETTINGS_ID,
    enabled: true,
    redactDiff: true,
    ...DEFAULT_GIT_SETTINGS,
    updatedAt: Date.now(),
    ...overrides,
  });
}
