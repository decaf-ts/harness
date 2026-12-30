/**
 * @module app/pages/settings/SettingsPage
 * @description Route model of the Settings page.
 * @summary Rendered by the default lazy page through the route's `model` loader. Properties are
 * named after the shell positions: `left` binds the plugin menu (it publishes its items to the
 * sidebar through `MenuService`), `main` shows the settings card of the selected plugin.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { MainComponent } from "../../components/main/main.component";
import { SettingsMenuComponent } from "../../components/settings-menu/settings-menu.component";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfCheckboxComponent } from "@decaf-ts/for-angular";
import { DcfHarnessOnboardingRowComponent, DcfHarnessSettingsVideoAccelerationComponent, HarnessBrandingAssetRowComponent } from "@decaf-ts/harness-core/ui";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class SettingsPage extends HarnessPageModel {
  static ngxProviders = [
    SettingsMenuComponent,
    DcfCheckboxComponent,
    MainComponent,
    HarnessBrandingAssetRowComponent,
    DcfHarnessOnboardingRowComponent,
    DcfHarnessSettingsVideoAccelerationComponent,
  ];

  constructor(args: ModelArg<SettingsPage> = {}) {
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
