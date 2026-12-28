/**
 * @module harness-hooks/ui/plugin
 * @description The hooks plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description The Hooks section of the settings and its texts
 * @summary The layout draws a component, so it is imported when the section is first opened.
 * @class HooksPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "hooks.settings", pluginId: "hooks", slot: "sidebar.settings", title: "settings.menu.hooks", order: 50 })
export class HooksPlugin extends HarnessPlugin {
  readonly id = "hooks";
  override readonly settingsGroup = "agents";
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/HooksLayoutModel").then((m) => m.HooksLayoutModel);
}
