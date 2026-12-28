/**
 * @module harness-core/ui/plugin/provide
 * @description Turns the plugins of the application on and off with those of the server.
 */
import {
  type EnvironmentProviders,
  EnvironmentInjector,
  computed,
  createEnvironmentInjector,
  effect,
  inject,
  provideAppInitializer,
  runInInjectionContext,
  untracked,
} from "@angular/core";
import { addPluginTexts, isPluginActive } from "./plugin-activity";
import { DcfHarnessConnectionService, HARNESS_UPDATES } from "../connection/connection.service";
import { registerPluginPanels } from "./panels";
import type { HarnessPlugin } from "./plugin";
import { HARNESS_SHORTCUTS } from "../shortcuts";

/**
 * @description Registers the plugins in the application
 * @summary A plugin that is on has its own injector, with `HARNESS_UPDATES` of its connection, its panels in
 * their slots and its `start` run. Turned off,
 * its screens leave and the injector is destroyed, with everything it created. What stays is what turns it on again:
 * what the owner of each slot keeps of a panel that is off, and the texts, which the settings section needs too.
 * @param {readonly HarnessPlugin[]} plugins - one instance of each plugin.
 * @returns {EnvironmentProviders} the providers.
 * @function provideHarnessPlugins
 */
export function provideHarnessPlugins(plugins: readonly HarnessPlugin[]): EnvironmentProviders {
  return provideAppInitializer(() => {
    const parent = inject(EnvironmentInjector);
    const shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
    for (const plugin of plugins) {
      addPluginTexts(plugin.texts);
      // The list changes when any plugin is turned on or off: only a change of this one counts.
      const on = computed(() => isPluginActive(plugin.id));
      effect((onCleanup) => {
        const active = on();
        untracked(() => {
          if (!active) {
            onCleanup(registerPluginPanels(plugin.panels, null));
            return;
          }
          const injector = createEnvironmentInjector(
            [
              {
                provide: HARNESS_UPDATES,
                useFactory: () => inject(DcfHarnessConnectionService).for(plugin.connection, plugin.id),
              },
              ...plugin.providers,
            ],
            parent,
            plugin.id
          );
          const removePanels = registerPluginPanels(plugin.panels, injector);
          const removeShortcuts = shortcuts ? plugin.shortcuts.map((entry) => shortcuts.register(entry)) : [];
          onCleanup(() => {
            for (const dispose of removeShortcuts) dispose();
            removePanels();
            injector.destroy();
          });
          runInInjectionContext(injector, () => plugin.start());
        });
      });
    }
  });
}
