/**
 * @module app/pages/orchestration/OrchestrationPage
 * @description Route model of the Orchestration page.
 * @summary Rendered by the default lazy page through the route's `model` loader: the orchestration
 * views of the board plugin in `main`, which draw the board of the workspace of the address.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfHarnessBoardViewsComponent } from "@decaf-ts/harness-board/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1, { body: "blank" })
@model()
export class OrchestrationPage extends HarnessPageModel {
  static ngxProviders = [DcfHarnessBoardViewsComponent];

  constructor(args: ModelArg<OrchestrationPage> = {}) {
    super(args);
  }

  @uislot(DcfHarnessBoardViewsComponent)
  override main!: string;
}
