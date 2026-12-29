/**
 * @module app/pages/orchestration/OrchestrationPage
 * @description Route model of the Orchestration page.
 * @summary Rendered by the default lazy page through the route's `model` loader: the title line and
 * the team line over the body, the conversation of the lead on the left and the board views on the
 * right. The panes come from the workspaces plugin; the views and the bar belong to the board plugin.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uichild, uilayout } from "@decaf-ts/ui-decorators";
import {
  DcfButtonComponent,
  DcfCardDescriptionComponent,
  DcfCardTitleComponent,
  DcfSectionComponent,
  DcfSelectComponent,
} from "@decaf-ts/for-angular";
import { DcfHarnessBoardViewsComponent, OrchestrationBarModel } from "@decaf-ts/harness-board/ui";
import { DcfHarnessWorkspacesPanesComponent } from "@decaf-ts/harness-workspaces/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

/**
 * @description Body: the conversation of the lead on the `left`, the views in `main`.
 * @class OrchestrationBodyModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 5, 1, { breakpoint: "large" })
@model()
export class OrchestrationBodyModel extends Model {
  constructor(args: ModelArg<OrchestrationBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessWorkspacesPanesComponent, {}, { layout: 2 })
  left!: string;

  @uislot(DcfHarnessBoardViewsComponent, {}, { layout: 3 })
  main!: string;
}

/**
 * @description Orchestration page: the bar over the body
 * @class OrchestrationPage
 * @extends HarnessPageModel
 */
@uilayout("ngx-decaf-section", true, 1)
@model()
export class OrchestrationPage extends HarnessPageModel {
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfButtonComponent,
    DcfCardTitleComponent,
    DcfCardDescriptionComponent,
    DcfHarnessBoardViewsComponent,
    DcfHarnessWorkspacesPanesComponent,
  ];

  constructor(args: ModelArg<OrchestrationPage> = {}) {
    super(args);
  }

  // A model cannot fill a region of a routed page: the engine draws the bar as the first part of the body.
  @uichild(OrchestrationBarModel.name, "ngx-decaf-section")
  override top!: string;

  @uislot(OrchestrationBodyModel)
  override main!: string;
}
