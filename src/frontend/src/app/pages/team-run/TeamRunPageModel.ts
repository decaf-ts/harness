/**
 * @module app/pages/team-run/TeamRunPageModel
 * @description Route model of the Team run page.
 * @summary Rendered by the default lazy page through the route's `model` loader: the title in `top` and, in
 * `main`, the team-run screen of the agents plugin. No guard: the screen asks the team of the address and the
 * workspace, and the server decides the run.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { DcfHarnessAgentsRunComponent } from "@decaf-ts/harness-agents/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1, { body: "blank", className: "mx-auto w-full max-w-6xl p-4 md:p-6" })
@model()
export class TeamRunPageModel extends HarnessPageModel {
  static ngxProviders = [DcfHarnessAgentsRunComponent];

  constructor(args: ModelArg<TeamRunPageModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "agents.run.title", translatable: true, ariaLevel: "1" })
  @uilayoutprop("full", 1)
  override top!: string;

  @uislot(DcfHarnessAgentsRunComponent)
  override main!: string;
}
