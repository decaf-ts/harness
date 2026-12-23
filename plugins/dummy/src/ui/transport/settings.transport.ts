/**
 * @module harness-dummy/ui/transport/settings
 * @description How the cards of the layout load and save the settings.
 */
import { InjectionToken, inject } from "@angular/core";
import type { HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import { DummyPlugin } from "../plugin";

/** Reads the settings, and saves the fields it gets; both answer the whole settings. */
export interface DummySettingsTransport {
  load(): Promise<HarnessPluginSettings>;
  save(values: HarnessPluginSettings): Promise<HarnessPluginSettings>;
}

/**
 * @description Load and save of the settings
 * @summary Those of the plugin class, which the form of the page uses too, on the address and token of the application: a
 * conversion is written once, there. Provide another one to replace it.
 * @const DUMMY_SETTINGS_TRANSPORT
 */
export const DUMMY_SETTINGS_TRANSPORT = new InjectionToken<DummySettingsTransport>("DUMMY_SETTINGS_TRANSPORT", {
  providedIn: "root",
  factory: () => {
    const plugin = new DummyPlugin();
    const baseUrl = inject(HARNESS_UI_API_BASE);
    const token = inject(HARNESS_UI_API_TOKEN, { optional: true });
    const api = () => ({ baseUrl, token: token?.() });
    return { load: () => plugin.loadSettings(api()), save: (values) => plugin.saveSettings(api(), values) };
  },
});
