/**
 * @module harness-commands/ui/plugin
 * @description The custom commands plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description The Commands section of the settings and its texts
 * @summary The layout draws a component, so it is imported when the section is first opened.
 * @class CommandsPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "commands.settings", pluginId: "commands", slot: "sidebar.settings", title: "settings.menu.commands", order: 40 })
export class CommandsPlugin extends HarnessPlugin {
  readonly id = "commands";
  override readonly settingsGroup = "agents";
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/CommandsLayoutModel").then((m) => m.CommandsLayoutModel);
}
