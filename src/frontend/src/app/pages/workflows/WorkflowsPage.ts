/**
 * @module app/pages/workflows/WorkflowsPage
 * @description Route model of the Workflows page.
 * @summary Rendered by the default lazy page through the route's `model` loader: the workflow editor of the
 * studio-workflows plugin in `main`. The canvas draws its own title line. The route guard keeps a turned-off
 * plugin from opening it.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessWorkflowCanvas } from "@decaf-ts/harness-studio-workflows/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class WorkflowsPage extends HarnessPageModel {
  static ngxProviders = [HarnessWorkflowCanvas];

  constructor(args: ModelArg<WorkflowsPage> = {}) {
    super(args);
  }

  @uislot(HarnessWorkflowCanvas)
  override main!: string;
}
