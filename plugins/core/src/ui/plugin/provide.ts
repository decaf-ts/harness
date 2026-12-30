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
import { clearPluginInjector, rememberPluginComponents, setPluginInjector } from "./plugin-injectors";
import { DcfHarnessConnectionService, HARNESS_UPDATES } from "../connection/connection.service";
import { registerPluginPanels } from "./panels";
import { clearPluginWarmer, setPluginWarmer } from "./warm";
import type { HarnessPlugin } from "./plugin";
import { HARNESS_SHORTCUTS } from "../shortcuts";

/**
 * @description Registers the plugins in the application
 * @summary A plugin that is on has its own injector, with `HARNESS_UPDATES` of its connection and its services, and
 * its `start` run. Turned off, its screens leave and the injector is destroyed, with everything it created. What stays
 * is what turns it on again: what the owner of each slot keeps of a panel that is off, and the texts, which the
 * settings section needs too.
 * @summary With `inPage` (`true`), the plugins also put themselves in the page: their panels are registered in their
 * slots, their declared `shortcuts` are registered and their `page()` runs after `start()`, inside the plugin injector.
 * Without it (the default, for an application that only uses the plugins), a plugin turns on and runs `start()`, but
 * adds nothing to the page.
 * @param {readonly HarnessPlugin[]} plugins - one instance of each plugin.
 * @param {boolean} [inPage=false] - whether the plugins register themselves in the page.
 * @returns {EnvironmentProviders} the providers.
 * @function provideHarnessPlugins
 */
export function provideHarnessPlugins(plugins: readonly HarnessPlugin[], inPage = false): EnvironmentProviders {
  rememberPluginComponents(plugins);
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
            if (inPage) onCleanup(registerPluginPanels(plugin.panels, null));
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
          setPluginInjector(plugin.id, injector);
          const warmer = (): ReturnType<typeof plugin.warm> =>
            runInInjectionContext(injector, () => plugin.warm());
          setPluginWarmer(plugin.id, warmer);
          const removePanels = inPage ? registerPluginPanels(plugin.panels, injector) : undefined;
          const removeShortcuts = inPage && shortcuts ? plugin.shortcuts.map((entry) => shortcuts.register(entry)) : [];
          onCleanup(() => {
            clearPluginWarmer(plugin.id, warmer);
            for (const dispose of removeShortcuts) dispose();
            removePanels?.();
            clearPluginInjector(plugin.id, injector);
            injector.destroy();
          });
          runInInjectionContext(injector, () => {
            plugin.start();
            if (inPage) plugin.page();
          });
        });
      });
    }
  });
}
