/**
 * @module harness-agents/ui/layout/AgentsTabsLayoutModel
 * @description The agents section of the settings, with its tabs.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfHarnessSettingsTabsComponent } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { AgentsInstructionsModel } from "./AgentsInstructionsModel";
import { AgentsLayoutModel } from "./AgentsLayoutModel";
import { AgentsLimitsModel } from "./AgentsLimitsModel";
import { AgentsRulesLayoutModel } from "./AgentsRulesLayoutModel";
import { AgentsTeamLayoutModel } from "./AgentsTeamLayoutModel";

/**
 * @description Agents section: `main` the tabs: agents, team, rules, instructions and limits
 * @class AgentsTabsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1)
@model()
export class AgentsTabsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: each tab draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfHarnessSettingsTabsComponent];

  constructor(args: ModelArg<AgentsTabsLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessSettingsTabsComponent, {
    tabs: [
      { title: "agents.tabs.agents", layout: AgentsLayoutModel },
      { title: "agents.tabs.team", layout: AgentsTeamLayoutModel },
      { title: "agents.tabs.rules", layout: AgentsRulesLayoutModel },
      { title: "agents.tabs.instructions", layout: AgentsInstructionsModel },
      { title: "agents.tabs.limits", layout: AgentsLimitsModel },
    ],
  })
  override main!: string;
}
