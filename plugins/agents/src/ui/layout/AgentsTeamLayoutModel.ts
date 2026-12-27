/**
 * @module harness-agents/ui/layout/AgentsTeamLayoutModel
 * @description The Team tab of the agents section: the persisted teams and their places.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessAgentsTreeComponent } from "../components/tree/tree.component";

/**
 * @description Team tab: `main` the teams tree
 * @class AgentsTeamLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank" })
@model()
export class AgentsTeamLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: each tab draws its own title and frame. */
  static readonly ownCard = true;
  // Component drawn by name: listed here, the build keeps it.
  static ngxProviders = [DcfHarnessAgentsTreeComponent];

  constructor(args: ModelArg<AgentsTeamLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessAgentsTreeComponent)
  override main!: string;
}
