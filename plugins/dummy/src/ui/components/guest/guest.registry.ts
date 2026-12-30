/**
 * @module harness-dummy/ui/components/guest/registry
 * @description The cards the other plugins add to the settings page.
 */
import { signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@decaf-ts/harness-core/ui/common";

/** One card of another plugin. */
export interface GuestCardEntry {
  readonly order: number;
  /** Loads its component, the first time the page is drawn. */
  readonly loadComponent?: ComponentLoader;
  /** Creates the component; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
}

const registered = signal<readonly GuestCardEntry[]>([]);

/** The registered cards, by their order. */
export const guestCards = registered.asReadonly();

/**
 * @description Puts a card in the page
 * @param {GuestCardEntry} entry - the card.
 * @returns {() => void} disposer that takes it back.
 * @function registerGuestCard
 */
export function registerGuestCard(entry: GuestCardEntry): () => void {
  registered.update((all) => [...all, entry].sort((left, right) => left.order - right.order));
  return () => registered.update((all) => all.filter((other) => other !== entry));
}
