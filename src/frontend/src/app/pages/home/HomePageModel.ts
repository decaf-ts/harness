/**
 * @module app/pages/home/HomePageModel
 * @description Route model of the Home page.
 * @summary Rendered by the default lazy page through the route's `model` loader; hosts the workspaces list.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessWorkspacesList } from "@harness/ui";
import { BasePageModel } from "../../shared/BasePageModel";
import { uislot } from "../../slots/slot.decorator";
import { DcfSectionComponent } from "@decaf-ts/for-angular";

@uilayout("ngx-decaf-section", true, 1, {body: 'blank'})
@model()
export class HomePageModel extends BasePageModel {
  static ngxProviders = [HarnessWorkspacesList];

  constructor(args: ModelArg<HomePageModel> = {}) {
    super(args);
  }

  @uislot(HarnessWorkspacesList)
  override main!: string;
}
