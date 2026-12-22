/**
 * @module app/pages/settings/SettingsPageModel
 * @description Route model of the Settings page.
 * @summary Rendered by the default lazy page through the route's `model` loader. Properties are
 * named after the shell positions: `left` binds the plugin menu (it publishes its items to the
 * sidebar through `MenuService`), `main` shows the settings card of the selected plugin.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { MainComponent } from "../../components/main/main.component";
import { SettingsMenuComponent } from "../../components/settings-menu/settings-menu.component";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfCheckboxComponent } from "@decaf-ts/for-angular";
import { HarnessBrandingAssetRowComponent } from "@decaf-ts/harness-settings/ui";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class SettingsPageModel extends HarnessLayoutModel {
  static ngxProviders = [
    SettingsMenuComponent,
    DcfCheckboxComponent,
    MainComponent,
    HarnessBrandingAssetRowComponent,
  ];

  constructor(args: ModelArg<SettingsPageModel> = {}) {
    super(args);
  }

  @uielement("app-settings-menu", {})
  @uilayoutprop("full")
  override left!: string;

  @uislot(MainComponent, "main", {
    model: "settings",
    title: "settings",
    plugin: "settings",
    size: "sm",
  })
  override main!: string;
}
