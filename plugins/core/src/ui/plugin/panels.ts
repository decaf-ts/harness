/**
 * @module harness-core/ui/plugin/panels
 * @description Gives the panels a plugin declares with `@panel` to the owners of their slots.
 * @summary No slot is known here: whoever draws one declares it with `registerPanelSlots`. A panel and the owner of its
 * slot may arrive in any order; a panel whose slot has no owner is not drawn.
 */
import type { EnvironmentInjector, Type } from "@angular/core";
import { getPluginContributions, type PanelContribution } from "@decaf-ts/ui-decorators/plugin";

type Loader = () => Promise<Type<unknown>>;

/** A class with `@panel`, the loader of each component it names and, when its slot takes them, its hooks. */
export interface PluginPanelClass {
  new (): unknown;
  readonly components: Readonly<Record<string, Loader>>;
  /** Functions for the owner of the slot, which says what they are: `props` holds only data. */
  readonly hooks?: object;
}

/** What the owner of a slot gets of each panel. */
export interface PluginPanel {
  readonly panel: PanelContribution;
  /** Loader of the component the panel names. */
  readonly load?: Loader;
  readonly hooks?: object;
  /** Creates the screens of the plugin; the one of the application when absent, `null` while the plugin is off. */
  readonly injector?: EnvironmentInjector | null;
  /** Panels registered together with this one, itself included. */
  readonly siblings: readonly PluginPanel[];
}

/** What the owner does with each panel, by slot: it draws the panel and gives how to take it back, or ignores it. */
export type PanelSlots = Readonly<Record<string, (panel: PluginPanel) => (() => void) | undefined>>;

const owners = new Map<string, PanelSlots[string]>();
/** Every registered panel, in order, with how to take it back once it is drawn. */
const panels = new Map<PluginPanel, (() => void) | undefined>();

/** Changes the owner of a slot and gives it the panels already registered. */
function setOwner(slot: string, owner?: PanelSlots[string]): void {
  if (owner) owners.set(slot, owner);
  else owners.delete(slot);
  for (const [entry, remove] of panels) {
    if (entry.panel.slot !== slot) continue;
    remove?.();
    panels.set(entry, owner?.(entry));
  }
}

/**
 * @description Declares the slots of a page, with what it does with each panel
 * @summary Panels registered before are given at once. A slot has one owner: the last one wins.
 * @param {PanelSlots} slots - owner of each slot, by its name.
 * @returns {() => void} disposer: the panels leave and wait for another owner.
 * @function registerPanelSlots
 */
export function registerPanelSlots(slots: PanelSlots): () => void {
  for (const [slot, owner] of Object.entries(slots)) setOwner(slot, owner);
  return () => {
    for (const [slot, owner] of Object.entries(slots)) if (owners.get(slot) === owner) setOwner(slot);
  };
}

/**
 * @description Registers the panels of the listed classes
 * @param {readonly PluginPanelClass[]} classes - classes decorated with `@panel`.
 * @param {EnvironmentInjector | null} [injector] - injector of the plugin, which creates its screens. `null` while the
 * plugin is off: the owner of the slot decides what stays.
 * @returns {() => void} disposer of every panel.
 * @function registerPluginPanels
 */
export function registerPluginPanels(classes: readonly PluginPanelClass[], injector?: EnvironmentInjector | null): () => void {
  const siblings: PluginPanel[] = [];
  for (const type of classes) {
    for (const entry of getPluginContributions(type, "panel")) {
      const panel = entry as PanelContribution;
      siblings.push({ panel, load: type.components[panel.component ?? ""], hooks: type.hooks, injector, siblings });
    }
  }
  for (const entry of siblings) panels.set(entry, owners.get(entry.panel.slot)?.(entry));
  return () => {
    for (const entry of siblings) {
      panels.get(entry)?.();
      panels.delete(entry);
    }
  };
}
