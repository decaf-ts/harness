/**
 * @module harness-terminal/ui/plugin
 * @description The terminal plugin in the browser.
 */
import { inject } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { CONNECTION_TYPE } from "@decaf-ts/harness/shared";
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { TERMINAL_FONT_DEFAULT, TerminalSettings, setTerminalFontOptions } from "../shared/models/TerminalSettings";
import { defaultTerminalFont, installedTerminalFonts } from "./helpers/font-list";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { DcfHarnessTerminalPanelService } from "./panel/terminal-panel.service";
import { TerminalBottomPanel, TerminalPanel } from "./panels";
import { terminalSettingsFromValues } from "./transport/terminal-pty.client";

/** One tab per terminal in the right panel, one terminal in the bottom part of the page, and the settings section. */
export class TerminalPlugin extends HarnessPlugin {
  readonly id = "terminal";
  override readonly settings = TerminalSettings;
  override readonly panels = [TerminalPanel, TerminalBottomPanel];
  override readonly texts = { en, pt };
  override readonly providers = [DcfHarnessTerminalPanelService];

  /** Terminals keep writing for the life of the page: a connection of its own, by WebSocket so it is not one of the browser's six and the entry can tell when a page is behind. */
  constructor() {
    super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } });
  }

  /** Settings the form was filled with; a save sends only what differs. */
  private loaded: HarnessPluginSettings = {};

  /** Translates the text of the default font, which names a font. */
  private translate?: TranslateService;

  /** Builds the service of the tabs, so terminals of the agent and pinned ones show with no terminal tab open. */
  override start(): void {
    this.translate = inject(TranslateService);
    inject(DcfHarnessTerminalPanelService);
  }

  override async loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    this.loaded = await super.loadSettings(api);
    const font = defaultTerminalFont(
      getComputedStyle(document.documentElement).getPropertyValue("--dcf-harness-font-mono").trim()
    );
    const key = `settings.terminal.fontFamily.${font ? "defaultNamed" : "default"}`;
    // `get` waits for a catalogue still loading; a missing text comes back as the key.
    const text = await new Promise<unknown>((resolve) =>
      this.translate ? this.translate.get(key, { font }).subscribe(resolve) : resolve(undefined)
    );
    // ponytail: the text keeps the language of the load. Following a change live needs the settings item
    // to give the select a new `options` function on `onLangChange`.
    setTerminalFontOptions(
      installedTerminalFonts(),
      typeof text === "string" && text !== key ? text : "Default",
      String(this.loaded["fontFamily"] ?? "")
    );
    return this.formValues(this.loaded);
  }

  override async saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    this.loaded = await super.saveSettings(api, { ...terminalSettingsFromValues(values, this.loaded) });
    return this.formValues(this.loaded);
  }

  /** The select is always filled: an empty font is its default entry. */
  private formValues(settings: HarnessPluginSettings): HarnessPluginSettings {
    return { ...settings, fontFamily: settings["fontFamily"] || TERMINAL_FONT_DEFAULT };
  }
}
