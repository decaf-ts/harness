/**
 * @module harness-browser/ui/plugin
 * @description The browser plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { CONNECTION_TYPE } from "@decaf-ts/harness/shared";
import { DcfHarnessComposerInsertService } from "@decaf-ts/harness-core/ui/common";
import { BrowserSettings, setBrowserOutputDirRoot } from "../shared/models/BrowserSettings.js";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { BrowserPanel } from "./panels.js";
import { BROWSER_PICK_CHAT } from "./transport/pick-chat.js";

/** Fields the form gives as text and the server takes as numbers. */
const NUMBERS = new Set([
  "viewportWidth",
  "viewportHeight",
  "toolTimeoutMs",
  "maxWaitSeconds",
  "scriptMaxLines",
  "scriptMaxBytes",
  "maxContextDeltas",
]);

/** The Browser tab of the right panel and its settings section. */
export class BrowserPlugin extends HarnessPlugin {
  readonly id = "browser";
  override readonly settingsGroup = "tools";
  override readonly settings = BrowserSettings;
  override readonly panels = [BrowserPanel];
  override readonly texts = { en, pt };
  /** The picked page elements go to the composer of the application. */
  override readonly providers = [{ provide: BROWSER_PICK_CHAT, useExisting: DcfHarnessComposerInsertService }];

  /** Images keep arriving: a connection of its own, by WebSocket so it is not one of the browser's six and the entry can tell when a page is behind. */
  constructor() {
    super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } });
  }

  /** `GET /browser/settings` answers `{ settings, defaults, display, outputDirRoot }`; the form takes the settings. */
  override async loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    const body = await super.loadSettings(api);
    setBrowserOutputDirRoot(typeof body["outputDirRoot"] === "string" ? body["outputDirRoot"] : "");
    const { settings } = body as { settings?: HarnessPluginSettings };
    return { chromePath: "", outputDir: "", ...(settings ?? {}), id: "browser" };
  }

  /**
   * `PUT /browser/settings` takes `{ settings }`, numbers as numbers and without the row id. `enabled` is not sent: in
   * the form it is the switch of the plugin, not the setting of the same name.
   */
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    return this.request(api, "PUT", {
      settings: Object.fromEntries(
        Object.entries(values)
          .filter(([key, value]) => key !== "id" && key !== "enabled" && value !== undefined && value !== null)
          .map(([key, value]) => [key, NUMBERS.has(key) ? Number(value) : value])
      ),
    });
  }
}
