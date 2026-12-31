/**
 * @module harness-providers/ui/plugin
 * @description The providers plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { HarnessPlugin, OnboardingStepScope, registerPanelSlots, type WarmRead } from "@decaf-ts/harness-core/ui/shell";
import { CLI_TRANSPORT } from "../cli/ui/transport/cli.transport";
import { PROVIDERS_TRANSPORT } from "./transport/providers.transport";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { ProvidersOnboardingPanel } from "./panels";
import { PROVIDERS_SLOTS } from "./slots";

/**
 * @description The settings section of the providers, a layout the renderer draws, its texts, and the first step of the onboarding window
 * @summary It owns the slot `settings.providers.tab`: the other plugins put their tabs there. The layout draws components, so it is imported when the section is first opened.
 * @class ProvidersPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "providers.settings", pluginId: "providers", slot: "sidebar.settings", title: "settings.menu.providers", order: 10 })
export class ProvidersPlugin extends HarnessPlugin {
  readonly id = "providers";
  override readonly settingsGroup = "agents";
  override readonly panels = [ProvidersOnboardingPanel];
  override readonly providers = [OnboardingStepScope];
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/ProvidersTabsLayoutModel").then((m) => m.ProvidersTabsLayoutModel);

  /** The provider default holds the splash; the CLIs and their status warm in the background. */
  override warm(): readonly WarmRead[] {
    const providers = inject(PROVIDERS_TRANSPORT, { optional: true });
    const cli = inject(CLI_TRANSPORT, { optional: true });
    const reads: WarmRead[] = [];
    if (providers) reads.push({ load: () => providers.getDefault() });
    if (cli) {
      reads.push({
        background: true,
        load: async () => {
          const list = await cli.list().catch(() => []);
          await Promise.all(list.map(({ id }) => cli.get(id).catch(() => undefined)));
        },
      });
    }
    return reads;
  }

  override page(): void {
    inject(DestroyRef).onDestroy(registerPanelSlots(PROVIDERS_SLOTS));
  }
}
