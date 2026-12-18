/**
 * @module app/pages/home/HomePageModel
 * @description Route model of the Home page.
 * @summary Rendered by the default lazy page through the route's `model` loader; hosts the workspaces list.
 */
import { model, Model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { HarnessWorkspacesList } from "@harness/ui";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class HomePageModel extends Model {
  static ngxProviders = [HarnessWorkspacesList];

  constructor(args: ModelArg<HomePageModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-harness-workspaces-list", {})
  @uilayoutprop("full")
  main!: string;
}
