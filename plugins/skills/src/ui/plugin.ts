/**
 * @module harness-skills/ui/plugin
 * @description The skills plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description The Skills section of the settings and its texts
 * @summary The layout draws components, so it is imported when the section is first opened.
 * @class SkillsPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "skills.settings", pluginId: "skills", slot: "sidebar.settings", title: "settings.menu.skills", order: 30 })
export class SkillsPlugin extends HarnessPlugin {
  readonly id = "skills";
  override readonly settingsGroup = "agents";
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/SkillsLayoutModel").then((m) => m.SkillsLayoutModel);
}
