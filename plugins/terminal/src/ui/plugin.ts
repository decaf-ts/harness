/**
 * @module harness-terminal/ui/plugin
 * @description The terminal plugin in the browser.
 */
import { inject } from "@angular/core";
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { TerminalSettings } from "../shared/models/TerminalSettings";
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

  /** Settings the form was filled with; a save sends only what differs. */
  private loaded: HarnessPluginSettings = {};

  /** Builds the service of the tabs, so terminals of the agent and pinned ones show with no terminal tab open. */
  override start(): void {
    inject(DcfHarnessTerminalPanelService);
  }

  override async loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    this.loaded = await super.loadSettings(api);
    return { ...this.loaded };
  }

  override async saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    return (this.loaded = await super.saveSettings(api, { ...terminalSettingsFromValues(values, this.loaded) }));
  }
}
