/**
 * @module harness-agents/ui/layout/AgentsLimitsModel
 * @description Layout of the Limits tab of the agents settings.
 * @summary `top` the title of the tab; `main` the three cards of `AgentsSettings`: the limits of
 * a team run, the limits of the test bench and the defaults of a team's tasks. Each card reads and
 * saves through a settings handler, so every change is saved by itself.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsGroupComponent } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { AgentsSettings } from "../../shared/models/AgentsSettings.js";
import { AgentsSettingsHandler } from "../handlers/settings.handler";

/** Fields of the card "Team run". */
const TEAM_RUN_FIELDS = ["maxDepth", "maxChildren", "maxSteps", "maxTokens", "maxOutputTokens"] as const;
/** Fields of the card "Test". */
const TEST_FIELDS = ["testCalls", "testSpend"] as const;
/** Fields of the card "Tasks of a team". */
const TASKS_FIELDS = [
  "worktrees",
  "afterMerge",
  "tasksAtOnce",
  "reviewRounds",
  "talk",
  "checkMinutes",
  "stallMinutes",
  "protectedBranches",
  "taskNotices",
  "followPullRequests",
  "pullRequestSeconds",
] as const;

/**
 * @description Title of the Limits tab
 * @class AgentsLimitsHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class AgentsLimitsHeadingModel extends Model {
  constructor(args: ModelArg<AgentsLimitsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "agents.tabs.limits", translatable: true, ariaLevel: "1" })
  left!: string;
}

/**
 * @description The three cards: one row for each, with the space of the settings cards
 * @class AgentsLimitsCardsModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1, 3, { gap: "medium" })
@model()
export class AgentsLimitsCardsModel extends Model {
  constructor(args: ModelArg<AgentsLimitsCardsModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessSettingsGroupComponent, {
    title: "agents.limits.teamRun",
    settings: AgentsSettings,
    fields: [...TEAM_RUN_FIELDS],
    handler: AgentsSettingsHandler,
    row: 1,
  })
  top!: string;

  @uislot(DcfHarnessSettingsGroupComponent, {
    title: "agents.limits.test",
    settings: AgentsSettings,
    fields: [...TEST_FIELDS],
    handler: AgentsSettingsHandler,
    row: 2,
  })
  main!: string;

  @uislot(DcfHarnessSettingsGroupComponent, {
    title: "agents.limits.tasks",
    settings: AgentsSettings,
    fields: [...TASKS_FIELDS],
    handler: AgentsSettingsHandler,
    row: 3,
  })
  bottom!: string;
}

/**
 * @description Limits tab: `top` the title, `main` the cards
 * @class AgentsLimitsModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class AgentsLimitsModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfSectionComponent, DcfHarnessSettingsGroupComponent];

  constructor(args: ModelArg<AgentsLimitsModel> = {}) {
    super(args);
  }

  @uislot(AgentsLimitsHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(AgentsLimitsCardsModel)
  override main!: string;
}
