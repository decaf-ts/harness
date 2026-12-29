/**
 * @module harness-files/ui/plugin
 * @description The files plugin in the browser.
 */
import { HarnessPlugin, shortcutDefaults } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { FilesPanel, FilesSidebarPanel } from "./panels";

/**
 * The Files tab of the right panel and the file tree of the side menu of the Workspace. It has no `settings`: its settings are a group of the general ones
 * (`FILES_SECTION`). What the chat and other plugins ask it is provided by `provideHarnessFiles`.
 */
export class FilesPlugin extends HarnessPlugin {
  readonly id = "files";
  override readonly panels = [FilesPanel, FilesSidebarPanel];
  override readonly texts = { en, pt };
  override readonly shortcuts = [
    {
      id: "files.open",
      title: "shortcuts.actions.filesOpen",
      group: "shortcuts.groups.files",
      defaults: shortcutDefaults("KeyP", ["primary"]),
    },
  ];
}
