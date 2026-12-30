/**
 * @module harness-providers/ui/slots
 * @description The slot of the providers settings: a tab after the one of the keys.
 */
import type { PanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { registerProvidersTab } from "./components/tabs/tabs.registry";

/** A plugin that is off gives no injector, and then its tab is not there. */
export const PROVIDERS_SLOTS: PanelSlots = {
  "settings.providers.tab": ({ panel, load, injector }) =>
    injector === null
      ? undefined
      : registerProvidersTab({
          id: panel.id,
          title: panel.title ?? panel.id,
          order: panel.order ?? 0,
          loadComponent: load,
          injector,
        }),
};
