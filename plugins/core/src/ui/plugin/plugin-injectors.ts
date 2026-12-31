/**
 * @module harness-core/ui/plugin/plugin-injectors
 * @description The injectors of the plugins that are on, and the components each plugin declares for the page.
 * @summary `provideHarnessPlugins` keeps this registry. A component a plugin declares in its `components` (its
 * selector) is created with the injector of that plugin while the plugin is on, and not drawn while it is off;
 * a component of no plugin is created with the injector of the page.
 */
import { EnvironmentInjector, reflectComponentType, signal, type Type } from "@angular/core";
import type { HarnessPlugin } from "./plugin";

/** Injectors of the plugins that are on, by plugin id. Reading it in an effect or a computed follows each turn on/off. */
const injectors = signal<ReadonlyMap<string, EnvironmentInjector>>(new Map());

/** Selector of a component, by the component class. */
const owners = new Map<string, string>();

/** The injectors of the plugins that are on, by plugin id. */
export const activePluginInjectors = injectors.asReadonly();

/**
 * @description Remembers the selectors the plugins declare in `components`, so a page can tell the plugin of a component.
 * @param {readonly HarnessPlugin[]} plugins - the plugins of `provideHarnessPlugins`.
 * @returns {void}
 */
export function rememberPluginComponents(plugins: readonly HarnessPlugin[]): void {
  for (const plugin of plugins) {
    for (const selector of plugin.components) owners.set(selector, plugin.id);
  }
}

/**
 * @description Registers the injector of a plugin that turned on.
 * @param {string} id - plugin id.
 * @param {EnvironmentInjector} injector - its injector, destroyed when the plugin turns off.
 * @returns {void}
 */
export function setPluginInjector(id: string, injector: EnvironmentInjector): void {
  injectors.update((current) => new Map(current).set(id, injector));
}

/**
 * @description Removes the injector of a plugin that turned off.
 * @param {string} id - plugin id.
 * @param {EnvironmentInjector} injector - the injector registered for it; another one is left alone.
 * @returns {void}
 */
export function clearPluginInjector(id: string, injector: EnvironmentInjector): void {
  injectors.update((current) => {
    if (current.get(id) !== injector) return current;
    const next = new Map(current);
    next.delete(id);
    return next;
  });
}

/** Reads the selector of an Angular component class (the key of the `@Dynamic()` registry). */
function selectorOf(component: unknown): string | undefined {
  try {
    const selector = reflectComponentType(component as Type<unknown>)?.selector;
    if (selector) return selector;
  } catch {
    // JIT resources unresolved while the module loads: fall back to the class annotations.
  }
  const annotations = (component as Record<string, unknown>)["__annotations__"] as { selector?: string }[] | undefined;
  return annotations?.[0]?.selector;
}

/**
 * @description Tells which plugin declares a component for the page.
 * @param {unknown} component - the Angular component class.
 * @returns {string | undefined} the id of the plugin that declares its selector, or `undefined` for a component of no plugin.
 */
export function pluginOfComponent(component: unknown): string | undefined {
  const selector = selectorOf(component);
  return selector === undefined ? undefined : owners.get(selector);
}

/**
 * @description The injector that creates a component placed by hand on a page
 * @summary Reads the signal of the plugins that are on, so a computed or an effect that calls it follows each turn on/off.
 * @param {unknown} component - the Angular component class.
 * @returns {EnvironmentInjector | null | undefined} the injector of the plugin that declares the component while that
 * plugin is on, `null` while it is off (the component is not drawn), or `undefined` when no plugin declares it (the
 * component is created with the injector of the page).
 */
export function pluginInjectorOfComponent(component: unknown): EnvironmentInjector | null | undefined {
  const id = pluginOfComponent(component);
  if (id === undefined) return undefined;
  return injectors().get(id) ?? null;
}
