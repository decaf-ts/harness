/**
 * @module harness-remote/ui/plugin
 * @description The remote control plugin in the browser.
 */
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
  override readonly providers = [DcfHarnessRemoteInfoService];
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/RemoteLayoutModel").then((m) => m.RemoteLayoutModel);
}
