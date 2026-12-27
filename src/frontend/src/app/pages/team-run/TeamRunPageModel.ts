/**
 * @module app/pages/team-run/TeamRunPageModel
 * @description Route model of the Team run page.
 * @summary Rendered by the default lazy page through the route's `model` loader: the team-run screen of the
 * agents plugin in `main`. The screen draws its own title line. No guard: the screen asks the team of the
 * address and the workspace, and the server decides the run.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfHarnessAgentsRunComponent } from "@decaf-ts/harness-agents/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1, { body: "blank", className: "mx-auto w-full max-w-[67rem] py-6" })
@model()
export class TeamRunPageModel extends HarnessPageModel {
  static ngxProviders = [DcfHarnessAgentsRunComponent];

  constructor(args: ModelArg<TeamRunPageModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessAgentsRunComponent)
  override main!: string;
}
