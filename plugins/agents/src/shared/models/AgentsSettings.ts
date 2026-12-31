import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { AGENTS_SETTINGS_TABLE } from "../constants/tables.js";
import {
  DEFAULT_AGENTS_SETTINGS,
  DEFAULT_LEAD_INSTRUCTIONS,
  DEFAULT_REVIEWER_INSTRUCTIONS,
  DEFAULT_WORKER_INSTRUCTIONS,
} from "@decaf-ts/harness-plugin-sdk/shared/agents";

/**
 * @description The stored row of the agents plugin settings
 * @summary One row with the limits of a team run (`maxDepth`, `maxChildren`, `maxSteps`,
 * `maxTokens`, `maxOutputTokens`), the defaults of every team (`worktrees`, `afterMerge`,
 * `tasksAtOnce`, `reviewRounds`, `talk`, `checkMinutes`, `stallMinutes`, `chainDepth`,
 * `chainRequests`, `chainTurns`, `chainTotal`, `chainFailures`,
 * `protectedBranches`, `taskNotices`, `followPullRequests`, `pullRequestSeconds`), the
 * instructions of the lead, of an agent on a task and of the reviewer, the limits of
 * the test bench (`testCalls`, `testSpend`) and the switch of the end-of-turn question
 * card (`questionCardOnQuestion`). The service checks every bound on its own; no
 * generated route may write the row.
 * @class AgentsSettings
 * @extends Model
 * @category Plugins
 */
@table(AGENTS_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form")
@model()
export class AgentsSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Limits of agent team runs and of the agent test bench.";

  constructor(data?: ModelArg<AgentsSettings>) {
    super(data);
    Object.assign(this, DEFAULT_AGENTS_SETTINGS);
  }

  /** Fixed id of the only row; always `agents`. */
  @pk()
  id!: string;

  /** How many levels a team run may delegate below its root. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxDepth.label",
    helperText: "agents.settings.maxDepth.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxDepth!: number;

  /** How many children one agent may call in a team run. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxChildren.label",
    helperText: "agents.settings.maxChildren.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxChildren!: number;

  /** How many turns one agent of a team run may take. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxSteps.label",
    helperText: "agents.settings.maxSteps.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxSteps!: number;

  /** Tokens a team run may spend in total. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxTokens.label",
    helperText: "agents.settings.maxTokens.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxTokens!: number;

  /** Output tokens a call gets when the agent sets none. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxOutputTokens.label",
    helperText: "agents.settings.maxOutputTokens.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxOutputTokens!: number;

  /** Calls of the test bench each minute for an agent. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.testCalls.label",
    helperText: "agents.settings.testCalls.help",
    type: "number",
    theme: { required: "hidden" },
  })
  testCalls!: number;

  /** Cost of the test bench each minute for an agent. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.testSpend.label",
    helperText: "agents.settings.testSpend.help",
    type: "number",
    theme: { required: "hidden" },
  })
  testSpend!: number;

  /** Whether an answer that ends with a question opens the question card. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.questionCardOnQuestion.label",
    helperText: "agents.settings.questionCardOnQuestion.help",
    switcher: true,
    theme: { required: "hidden" },
  })
  questionCardOnQuestion!: boolean;

  /** Whether every code task works in its own copy of the repository. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.worktrees.label",
    helperText: "agents.settings.worktrees.help",
    switcher: true,
  })
  worktrees!: boolean;

  /** What happens to the folder and the branch of a task after it is merged. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.afterMerge.label",
    helperText: "agents.settings.afterMerge.help",
    type: "select",
    startEmpty: false,
    options: [
      {
        value: "remove",
        text: "agents.settings.afterMerge.options.remove",
      },
      {
        value: "keep-branch",
        text: "agents.settings.afterMerge.options.keep-branch",
      },
      {
        value: "keep",
        text: "agents.settings.afterMerge.options.keep",
      },
    ],
  })
  afterMerge!: "remove" | "keep-branch" | "keep";

  /** How many tasks of one request run at the same time. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.tasksAtOnce.label",
    helperText: "agents.settings.tasksAtOnce.help",
    type: "number",
    theme: { required: "hidden" },
  })
  tasksAtOnce!: number;

  /** How many times a reviewer may ask for changes before a person decides. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.reviewRounds.label",
    helperText: "agents.settings.reviewRounds.help",
    type: "number",
    theme: { required: "hidden" },
  })
  reviewRounds!: number;

  /** Who an agent may start a talk with: only the agents under it, anyone of its team, or any agent. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.talk.label",
    helperText: "agents.settings.talk.help",
    type: "select",
    startEmpty: false,
    options: [
      {
        value: "under",
        text: "agents.settings.talk.options.under",
      },
      {
        value: "team",
        text: "agents.settings.talk.options.team",
      },
      {
        value: "any",
        text: "agents.settings.talk.options.any",
      },
    ],
  })
  talk!: "under" | "team" | "any";

  /** Minutes between two checks of the running tasks by the program. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.checkMinutes.label",
    helperText: "agents.settings.checkMinutes.help",
    type: "number",
    theme: { required: "hidden" },
  })
  checkMinutes!: number;

  /** Minutes without activity after which a task is stopped and tried again. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.stallMinutes.label",
    helperText: "agents.settings.stallMinutes.help",
    type: "number",
    theme: { required: "hidden" },
  })
  stallMinutes!: number;

  /** How many agents may be asked, one by the other, from one message of the person. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.chainDepth.label",
    helperText: "agents.settings.chainDepth.help",
    type: "number",
    theme: { required: "hidden" },
  })
  chainDepth!: number;

  /** Talks a chain may make before a task of it is finished. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.chainRequests.label",
    helperText: "agents.settings.chainRequests.help",
    type: "number",
    theme: { required: "hidden" },
  })
  chainRequests!: number;

  /** Turns of talks a chain may take before a task of it is finished. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.chainTurns.label",
    helperText: "agents.settings.chainTurns.help",
    type: "number",
    theme: { required: "hidden" },
  })
  chainTurns!: number;

  /** Turns one chain may take in all. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.chainTotal.label",
    helperText: "agents.settings.chainTotal.help",
    type: "number",
    theme: { required: "hidden" },
  })
  chainTotal!: number;

  /** Talks that may fail in a row before no other starts. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.chainFailures.label",
    helperText: "agents.settings.chainFailures.help",
    type: "number",
    theme: { required: "hidden" },
  })
  chainFailures!: number;

  /** Branches named as protected, separated by commas. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.protectedBranches.label",
    helperText: "agents.settings.protectedBranches.help",
    type: "text",
  })
  protectedBranches!: string;

  /** Whether a notice of the system tells the person that a task waits for them. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.taskNotices.label",
    helperText: "agents.settings.taskNotices.help",
    switcher: true,
  })
  taskNotices!: boolean;

  /** What to do when a check fails or somebody comments on a pull request. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.followPullRequests.label",
    helperText: "agents.settings.followPullRequests.help",
    type: "select",
    startEmpty: false,
    options: [
      {
        value: "fix",
        text: "agents.settings.followPullRequests.options.fix",
      },
      {
        value: "ask",
        text: "agents.settings.followPullRequests.options.ask",
      },
      {
        value: "off",
        text: "agents.settings.followPullRequests.options.off",
      },
    ],
  })
  followPullRequests!: "fix" | "ask" | "off";

  /** Seconds between two looks at a pull request of a task. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.pullRequestSeconds.label",
    helperText: "agents.settings.pullRequestSeconds.help",
    type: "number",
    theme: { required: "hidden" },
  })
  pullRequestSeconds!: number;

  /** The instructions of the lead of a team; blank reads as the default text. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.leadInstructions.label",
    helperText: "agents.settings.leadInstructions.help",
    type: "textarea",
    rows: 8,
    maxlength: 20000,
    restoreValue: DEFAULT_LEAD_INSTRUCTIONS,
  })
  leadInstructions!: string;

  /** The instructions of an agent on a task; blank reads as the default text. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.workerInstructions.label",
    helperText: "agents.settings.workerInstructions.help",
    type: "textarea",
    rows: 8,
    maxlength: 20000,
    restoreValue: DEFAULT_WORKER_INSTRUCTIONS,
  })
  workerInstructions!: string;

  /** The instructions of the reviewer of a team; blank reads as the default text. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.reviewerInstructions.label",
    helperText: "agents.settings.reviewerInstructions.help",
    type: "textarea",
    rows: 8,
    maxlength: 20000,
    restoreValue: DEFAULT_REVIEWER_INSTRUCTIONS,
  })
  reviewerInstructions!: string;
}
