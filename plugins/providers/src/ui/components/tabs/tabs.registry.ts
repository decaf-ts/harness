/**
 * @module harness-providers/ui/components/tabs/registry
 * @description The tabs the other plugins add to the providers settings.
 */
import { signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@decaf-ts/harness-core/ui/common";

/** One tab of another plugin. */
export interface ProvidersTabEntry {
  readonly id: string;
  /** Translation key of its title. */
  readonly title: string;
  readonly order: number;
  /** Loads its screen, the first time the tab is opened. */
  readonly loadComponent?: ComponentLoader;
  /** Creates the screen; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
}

const registered = signal<readonly ProvidersTabEntry[]>([]);

/** The registered tabs, by their order. */
export const providersTabs = registered.asReadonly();

/**
 * @description Adds a tab after the one of the keys
 * @param {ProvidersTabEntry} entry - the tab.
 * @returns {() => void} disposer that takes it back.
 * @function registerProvidersTab
 */
export function registerProvidersTab(entry: ProvidersTabEntry): () => void {
  registered.update((all) => [...all, entry].sort((left, right) => left.order - right.order));
  return () => registered.update((all) => all.filter((other) => other !== entry));
}
