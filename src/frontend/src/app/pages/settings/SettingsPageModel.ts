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
import { BasePageModel } from "../../shared/BasePageModel";
import { slot, slotComponent } from "../../slots/slot.decorator";
import { DcfCheckboxComponent } from "@decaf-ts/for-angular";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class SettingsPageModel extends BasePageModel {
  static ngxProviders = [
    SettingsMenuComponent,
    DcfCheckboxComponent,
    MainComponent,
  ];

  constructor(args: ModelArg<SettingsPageModel> = {}) {
    super(args);
  }

  @uielement("app-settings-menu", {})
  @uilayoutprop("full")
  override left!: string;

  @slot()
  @slotComponent(MainComponent)
  @uielement("app-main", {
    model: "settings",
    title: "settings",
    plugin: "settings",
  })
  @uilayoutprop("full")
  override main!: string;
}
