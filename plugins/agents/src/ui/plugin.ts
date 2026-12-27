/**
 * @module harness-agents/ui/plugin
 * @description The agents plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { AgentsSettings } from "../shared/models/AgentsSettings.js";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description The Agents section of the settings and its texts
 * @summary The layout draws components, so it is imported when the section is first opened. The
 * settings model is the one of the limits tab, which the layout draws in its own cards; the
 * section is a layout, not the form of the model.
 * @class AgentsPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "agents.settings", pluginId: "agents", slot: "sidebar.settings", title: "settings.menu.agents", order: 10 })
export class AgentsPlugin extends HarnessPlugin {
  readonly id = "agents";
  override readonly settings = AgentsSettings;
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/AgentsTabsLayoutModel").then((m) => m.AgentsTabsLayoutModel);
}
