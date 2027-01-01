/**
 * @module app/pages/orchestration/FirstWorkspacePage
 * @description Route model of the Orchestration entry while there is no workspace.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { DcfHarnessWorkspacesFirstComponent } from "@decaf-ts/harness-workspaces/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

/**
 * @description The first-workspace screen in the body
 * @class FirstWorkspacePage
 * @extends HarnessPageModel
 */
@uilayout("ngx-decaf-section", true, 1)
@model()
export class FirstWorkspacePage extends HarnessPageModel {
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfSectionComponent, DcfHarnessWorkspacesFirstComponent];

  constructor(args: ModelArg<FirstWorkspacePage> = {}) {
    super(args);
  }

  @uislot(DcfHarnessWorkspacesFirstComponent)
  override main!: string;
}
