/**
 * @module harness-dummy/ui/components/guest/registry
 * @description The card another plugin adds to the settings page.
 */
import { computed, signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@harness/ui";

/** A card of another plugin. */
export interface GuestCardEntry {
  /** Loads its component, the first time the page is drawn. */
  readonly loadComponent?: ComponentLoader;
  /** Creates the component; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
}

const registered = signal<readonly GuestCardEntry[]>([]);

/** The card on screen: there is room for one, and the last one registered wins. */
export const guestCard = computed(() => registered().at(-1));

/**
 * @description Puts a card in the page
 * @param {GuestCardEntry} entry - the card.
 * @returns {() => void} disposer that takes it back.
 * @function registerGuestCard
 */
export function registerGuestCard(entry: GuestCardEntry): () => void {
  registered.update((all) => [...all, entry]);
  return () => registered.update((all) => all.filter((other) => other !== entry));
}
