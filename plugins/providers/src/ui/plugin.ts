/**
 * @module harness-providers/ui/plugin
 * @description The providers plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { HarnessPlugin, registerPanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { ProvidersOnboardingPanel } from "./panels";
import { DcfHarnessProvidersOnboardingService } from "./services/onboarding.service";
import { PROVIDERS_SLOTS } from "./slots";

/**
 * @description The settings section of the providers, a layout the renderer draws, its texts, and the first step of the onboarding window
 * @summary It owns the slot `settings.providers.tab`: the other plugins put their tabs there. The layout draws components, so it is imported when the section is first opened.
 * @class ProvidersPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "providers.settings", pluginId: "providers", slot: "sidebar.settings", title: "settings.menu.providers" })
export class ProvidersPlugin extends HarnessPlugin {
  readonly id = "providers";
  override readonly panels = [ProvidersOnboardingPanel];
  override readonly providers = [DcfHarnessProvidersOnboardingService];
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/ProvidersTabsLayoutModel").then((m) => m.ProvidersTabsLayoutModel);

  override start(): void {
    inject(DestroyRef).onDestroy(registerPanelSlots(PROVIDERS_SLOTS));
  }
}
