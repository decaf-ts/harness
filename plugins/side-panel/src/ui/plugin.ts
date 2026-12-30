/**
 * @module harness-side-panel/ui/plugin
 * @description The side panel plugin in the browser.
 */
import { effect, inject, untracked } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import {
  HarnessPlugin,
  type HarnessPluginApi,
  type HarnessPluginSettings,
} from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { SidePanelSettings } from "../shared/models/SidePanelSettings";
import { DcfHarnessSidePanelStateService } from "./services/state.service";

/** Key of a panel whose workspace is not known yet; the shell reads it as "still loading". */
const LOADING_KEY = "draft:";

/** The side panel: tabs, launcher and split panes, and the three settings that open and close it. */
export class SidePanelPlugin extends HarnessPlugin {
  readonly id = "side-panel";
  override readonly settingsGroup = "basics";
  override readonly settings = SidePanelSettings;
  override readonly texts = { en, pt };

  private store?: DcfHarnessSidePanelStateService;
  private baseUrl = "";
  private token?: () => string | undefined;
  private asked = false;

  /** Reads the settings once the key stops being `draft:` alone; a failed read asks again with the next key. */
  override start(): void {
    const store = inject(DcfHarnessSidePanelStateService);
    this.store = store;
    this.baseUrl = inject(HARNESS_UI_API_BASE);
    this.token = inject(HARNESS_UI_API_TOKEN, { optional: true }) ?? undefined;
    effect(() => {
      const key = store.key();
      if (this.asked || key === LOADING_KEY) return;
      untracked(() => {
        this.asked = true;
        void this.loadSettings(this.api()).catch(() => {
          this.asked = false;
        });
      });
    });
  }

  /** Address and the token as it is now: a login does not reload the page. */
  private api(): HarnessPluginApi {
    return { baseUrl: this.baseUrl, token: this.token?.() };
  }

  /**
   * @description Reads the settings and hands them to the panel at once
   * @param {HarnessPluginApi} api - address and token of the application.
   * @returns {Promise<HarnessPluginSettings>} the row the server answered.
   */
  override async loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    const values = await super.loadSettings(api);
    this.store?.applySettings(values);
    return values;
  }

  /**
   * @description Saves the settings: the number as a number, a blank one and the id left out; the answer goes to the panel at once
   * @param {HarnessPluginApi} api - address and token of the application.
   * @param {HarnessPluginSettings} values - submitted form values.
   * @returns {Promise<HarnessPluginSettings>} the row the server saved.
   */
  override saveSettings(
    api: HarnessPluginApi,
    { closedTabs, ...values }: HarnessPluginSettings
  ): Promise<HarnessPluginSettings> {
    const blank = String(closedTabs ?? "").trim() === "";
    return super
      .saveSettings(api, { ...values, id: undefined, ...(!blank && { closedTabs: Number(closedTabs) }) })
      .then((answer) => {
        this.store?.applySettings(answer);
        return answer;
      });
  }
}
