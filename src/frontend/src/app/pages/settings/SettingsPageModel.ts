/**
 * @module app/pages/settings/SettingsPageModel
 * @description Route model of the Settings page.
 * @summary Rendered by the default lazy page through the route's `model` loader; hosts the app
 * settings page (plugin side menu and per-plugin placeholder).
 */
import { model, Model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { SettingsPageComponent } from "./settings-page.component";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class SettingsPageModel extends Model {
  static ngxProviders = [SettingsPageComponent];

  constructor(args: ModelArg<SettingsPageModel> = {}) {
    super(args);
  }

  @uielement("app-settings-page", {})
  @uilayoutprop("full")
  left!: string;

  @uielement("app-settings-page", {})
  @uilayoutprop("full")
  main!: string;
}
