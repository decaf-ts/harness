/**
 * @module harness-dummy/ui/plugin
 * @description The dummy plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import {
  HarnessPlugin,
  registerPanelSlots,
  type HarnessPluginApi,
  type HarnessPluginSettings,
} from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { DummySettings } from "./models";
import { DummyPingCard, DummyPingPanel } from "./panels";
import { DUMMY_SLOTS } from "./slots";

/**
 * One tab in the right panel of the Workspace page, and the settings section, written in the two forms there are. A plugin draws
 * one of them: when the class has both `settings` and `layout`, the layout is drawn, which is how this example is.
 *
 * | Form | Use it when | What draws it |
 * |:--|:--|:--|
 * | A, one card from the model (as `browser`) | the page is only fields: start here | `settings` |
 * | B, a layout with tabs and cards (as General) | the page also has a list, buttons, groups with titles, or cards of other plugins | `layout` |
 *
 * In both, the row that turns the plugin on and off is written by the application, in the first card, and only for a plugin that
 * can be turned off. While it is off the page is drawn disabled and nothing is read or saved. A plugin writes none of it.
 *
 * **To keep form A**, without the list of notes. Each step is all there is to change:
 * 1. Delete `layout/`, `handlers/`, `components/{notes,guest,ping-card}/`, `slots.ts` and `transport/notes.*` of `src/ui/`;
 *    `models/DummyNote.ts` and `notes.ts` of `src/shared/`; `notes.*` of `src/backend/`; `tests/unit/notes.test.ts`.
 * 2. In this file delete `@panel(...)`, `layout`, `start()`, `DummyPingCard` in `panels`, and the imports of `@angular/core`,
 *    `registerPanelSlots`, `panel`, `DummyPingCard` and `DUMMY_SLOTS`. The title and the order are then those of the `@panel` of
 *    `DummySettings`, repeated in `decaf.plugin.settings` of `package.json`.
 * 3. Delete the class `DummyPingCard` in `panels.ts`, and every line with a name you deleted in `public-api.ts`, `models/index.ts`,
 *    `shared/index.ts`, `backend/index.ts`, `backend/bundle.ts`, `shared/constants/tables.ts` (with its comment) and
 *    `tests/unit/bundle.test.ts`.
 * 4. Delete the texts `dummy.layout` and `dummy.notes` of `i18n/`, and the sections "Form B" of `README.md` and `AGENTS.md`.
 *
 * **To keep form B**, change nothing: `settings` stays, because `saveSettings` sends only the fields of that model.
 * - Without the list: step 1 for `components/notes/`, `handlers/notes.handler.ts`, `transport/notes.*` and the files of notes of
 *   `shared/`, `backend/` and `tests/`; step 3 for the lines of the notes; in `layout/DummyLayoutModel.ts` the class
 *   `DummyNotesModel` with its import, tab and provider, and in its spec what it says of the notes; the texts `dummy.notes` and
 *   `dummy.layout.notes`.
 * - Without cards of other plugins: `components/{guest,ping-card}/`, `slots.ts`, `start()` and its imports, `DummyPingCard` here, in
 *   `panels.ts` and in `public-api.ts`; in the layout, `main` of `DummyGeneralModel` with its import and provider, and 1 row; in its
 *   spec what it says of that card; the text `dummy.layout.card`.
 */
@panel({ id: "dummy.settings", pluginId: "dummy", slot: "sidebar.settings", title: "dummy.settings.title", order: 200 })
export class DummyPlugin extends HarnessPlugin {
  readonly id = "dummy";
  /** Form A, and the fields that `saveSettings` sends in both forms. */
  override readonly settings = DummySettings;
  /** Form B. Without this line the section is form A. */
  override readonly layout = () => import("./layout/DummyLayoutModel").then((m) => m.DummyLayoutModel);
  override readonly panels = [DummyPingPanel, DummyPingCard];
  override readonly texts = { en, pt };

  /** Only for a page with a place for cards of other plugins. */
  override start(): void {
    inject(DestroyRef).onDestroy(registerPanelSlots(DUMMY_SLOTS));
  }

  /**
   * Both forms save here. The form gives text for every input: the number is converted, and a blank one is left out. So is the id,
   * which is fixed. A cleared select gives `null`: its default is saved.
   */
  override saveSettings(api: HarnessPluginApi, { repeat, ...values }: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const blank = String(repeat ?? "").trim() === "";
    const filled = this.withDefaults(values, { letters: new DummySettings().letters });
    return super.saveSettings(api, { ...filled, id: undefined, ...(!blank && { repeat: Number(repeat) }) });
  }
}
