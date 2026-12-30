/**
 * @module harness-workspaces/ui/components/info/info.registry
 * @description Registry of what the session info box draws.
 * @summary Two places: `group`, a group of its own in the box, and `environment`, a line of the Environment group.
 * Nothing here may import a component.
 */
import { InjectionToken, signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@decaf-ts/harness-core/ui/common";

/** Where an entry is drawn. */
export type InfoPlace = "group" | "environment";

/** One thing a plugin gives to the box. */
export interface InfoEntry {
  readonly id: string;
  /** Position among the entries of its place; lower first. */
  readonly order: number;
  /** Translation key of its name. */
  readonly labelKey: string;
  readonly pluginId: string;
  /** Settings section; with it the line stays, as "Off", while the plugin is off. */
  readonly settingsKey?: string;
  /** Loads its component; absent for an entry that is only a line, "On" or "Off". */
  readonly loadComponent?: ComponentLoader;
  /** Injector that creates the component. */
  readonly injector?: EnvironmentInjector;
  /** Names of the inputs the box gives: `sessionId`, `workspaceId`, `provider`, `apiBaseUrl`, `apiToken`. */
  readonly hostInputs?: readonly string[];
}

/** What a component drawn in the box may ask of it. */
export interface InfoBox {
  /** Closes the box. */
  close(): void;
}

/** The box that draws the entry, when there is one. */
export const INFO_BOX = new InjectionToken<InfoBox>("harness.workspaces.infoBox");

const registered = signal<readonly (InfoEntry & { readonly place: InfoPlace })[]>([]);

/**
 * @description The entries of a place, in order. Reactive.
 * @param {InfoPlace} place - the place.
 * @returns {InfoEntry[]} entries, lower `order` first.
 * @function infoEntries
 */
export function infoEntries(place: InfoPlace): readonly InfoEntry[] {
  return registered()
    .filter((entry) => entry.place === place)
    .sort((a, b) => a.order - b.order);
}

/**
 * @description Adds an entry to the box; one with the same id in the same place replaces it
 * @param {InfoPlace} place - where it is drawn.
 * @param {InfoEntry} entry - the entry.
 * @returns {() => void} disposer, which removes this entry only.
 * @function registerInfoEntry
 */
export function registerInfoEntry(place: InfoPlace, entry: InfoEntry): () => void {
  const added = { ...entry, place };
  registered.update((all) => [...all.filter((other) => other.id !== entry.id || other.place !== place), added]);
  return () => registered.update((all) => all.filter((other) => other !== added));
}
