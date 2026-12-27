/**
 * @module harness-agents/ui/handlers/team-heading.handler
 * @description The two buttons over the Teams tab: Run without a team and New team.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessAgentsTeamsService } from "../services/teams.service";

/**
 * @description Handler of Run without a team (`main`) and New team (`right`)
 * @summary A handler member is called on the button, which gives no injector: the list of the same
 * section hands the service over when it is drawn.
 * @class AgentsTeamHeadingHandler
 * @extends NgxEventHandler
 */
export class AgentsTeamHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessAgentsTeamsService;

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    if (prop === "right") AgentsTeamHeadingHandler.state?.openNewTeam();
    else AgentsTeamHeadingHandler.state?.runWithoutTeam();
  }
}
