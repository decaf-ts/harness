/**
 * @module harness-remote/ui/plugin
 * @description The remote control plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { registerMenuFooterAction } from "@decaf-ts/harness-core/ui/common";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { REMOTE_PANELS } from "./panels";
import { DcfHarnessRemoteInfoService } from "./services/info.service";

/** The remote control section of the settings, drawn as a layout. */
@panel({ id: "remote.settings", pluginId: "remote", slot: "sidebar.settings", title: "remote.settings.title", order: 220 })
export class RemotePlugin extends HarnessPlugin {
  readonly id = "remote";
  override readonly panels = REMOTE_PANELS;
  override readonly components = ["ngx-decaf-harness-remote-info-line"];
  override readonly providers = [DcfHarnessRemoteInfoService];
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/RemoteLayoutModel").then((m) => m.RemoteLayoutModel);

  /**
   * Adds the shortcut of the menu footer while the plugin is on. It has no `active`: the state of remote control is
   * only known after a request.
   */
  override page(): void {
    inject(DestroyRef).onDestroy(
      registerMenuFooterAction({
        id: "remote",
        labelKey: "remote.settings.title",
        icon: "ti-device-mobile",
        order: 10,
        route: "/settings/remote",
      })
    );
  }
}
