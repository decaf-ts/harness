/**
 * @module harness-board/ui/components/orchestration/views.registry
 * @description The views the other plugins add to the orchestration page.
 */
import { signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@decaf-ts/harness-core/ui/common";

/** One view of another plugin. */
export interface OrchestrationViewEntry {
  /** Id of the panel, and the value of `?view=`. */
  readonly id: string;
  /** Translation key of its title. */
  readonly title: string;
  readonly order: number;
  /** Loads its screen, the first time the view is opened. */
  readonly loadComponent?: ComponentLoader;
  /** Creates the screen; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
}

const registered = signal<readonly OrchestrationViewEntry[]>([]);

/** The registered views, by their order. */
export const orchestrationViews = registered.asReadonly();

/**
 * @description Adds a view after the board
 * @param {OrchestrationViewEntry} entry - the view.
 * @returns {() => void} disposer that takes it back.
 * @function registerOrchestrationView
 */
export function registerOrchestrationView(entry: OrchestrationViewEntry): () => void {
  registered.update((all) => [...all, entry].sort((left, right) => left.order - right.order));
  return () => registered.update((all) => all.filter((other) => other !== entry));
}
