/**
 * @module harness-providers/ui/plugin
 * @description The providers plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description The settings section of the providers, a layout the renderer draws, and its texts
 * @summary The layout draws components, so it is imported when the section is first opened.
 * @class ProvidersPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "providers.settings", pluginId: "providers", slot: "sidebar.settings", title: "settings.menu.providers" })
export class ProvidersPlugin extends HarnessPlugin {
  readonly id = "providers";
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/ProvidersLayoutModel").then((m) => m.ProvidersLayoutModel);
}
