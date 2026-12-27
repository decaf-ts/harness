/**
 * @module app/pages/home/HomePageModel
 * @description Route model of the Home page.
 * @summary Rendered by the default lazy page through the route's `model` loader; hosts the workspaces list.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessWorkspacesList } from "@decaf-ts/harness-workspaces/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfSectionComponent } from "@decaf-ts/for-angular";

@uilayout("ngx-decaf-section", true, 1, {body: 'blank'})
@model()
export class HomePageModel extends HarnessPageModel {
  static ngxProviders = [HarnessWorkspacesList];

  constructor(args: ModelArg<HomePageModel> = {}) {
    super(args);
  }

  @uislot(HarnessWorkspacesList)
  override main!: string;
}
