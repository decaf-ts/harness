/**
 * @module harness-terminal/ui/provide
 * @description The one provider the application adds for the terminal plugin.
 */
import { type EnvironmentProviders, inject, provideAppInitializer } from "@angular/core";
import { addPluginTexts } from "@harness/ui";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { DcfHarnessTerminalPanelService } from "./panel/terminal-panel.service";

/**
 * @description Registers the terminal plugin in the application: its texts and the service of its tabs
 * @summary The service is built at start, so terminals of the agent and pinned ones get tabs with no
 * terminal tab open.
 * @returns {EnvironmentProviders} the providers.
 * @function provideHarnessTerminal
 */
export function provideHarnessTerminal(): EnvironmentProviders {
  return provideAppInitializer(() => {
    addPluginTexts({ en, pt });
    inject(DcfHarnessTerminalPanelService);
  });
}
