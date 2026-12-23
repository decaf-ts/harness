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
 * | B, a layout with tabs and cards (as General) | the page also has a list, buttons, groups with titles, or a card of another plugin | `layout` |
 *
 * **To keep form A**, delete in this class the `@panel(...)`, the `layout` line, the `start()` method and `DummyPingCard` of
 * `panels`; then the folders `layout/`, `components/{group,notes,delete-dialog,guest,ping-card}/`, the files `slots.ts`,
 * `transport/settings.transport.ts` and `transport/notes.*`, and the texts `dummy.{tabs,groups,notes,card}`. The title and the
 * order are then those of the `@panel` of `DummySettings`, repeated in `decaf.plugin.settings` of `package.json`.
 *
 * **To keep form B**, change nothing here: `settings` stays, because `saveSettings` sends only the fields of that model. Delete
 * from `DummyLayoutModel` the cards and tabs you do not need, with their components.
 *
 * With no list of records also delete `DummyNote` and `backend/notes.*`, and their lines in `backend/bundle.ts` and the indexes.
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

  /** Only for a page with a place for the cards of other plugins. */
  override start(): void {
    inject(DestroyRef).onDestroy(registerPanelSlots(DUMMY_SLOTS));
  }

  /**
   * Both forms save here. The form gives text for every input: the number is converted, and a blank one is left out. So is the id,
   * which is fixed.
   */
  override saveSettings(api: HarnessPluginApi, { repeat, ...values }: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const blank = String(repeat ?? "").trim() === "";
    return super.saveSettings(api, { ...values, id: undefined, ...(!blank && { repeat: Number(repeat) }) });
  }
}
