/**
 * @module ui/harness/right-panel/harness-right-panel/lazy-component
 * @description Components loaded when they are first needed.
 * @summary Each loader is asked once and its answer kept for the life of the page, so a panel
 * mounted again shows a loaded component at once. A failure is kept until
 * {@link retryComponent} asks again.
 */
import { signal, type Type } from '@angular/core';

/** Loads a standalone component, usually through a dynamic `import()`. */
export type ComponentLoader = () => Promise<Type<unknown>>;

/** The component itself, or the loader of it. */
export interface LazyComponent {
  readonly component?: Type<unknown>;
  readonly loadComponent?: ComponentLoader;
}

/** Answer of each loader asked: `null` when it failed. */
const answers = signal<ReadonlyMap<ComponentLoader, Type<unknown> | null>>(new Map());
const asked = new Set<ComponentLoader>();

const keep = (loader: ComponentLoader, type: Type<unknown> | null): void =>
  answers.update((all) => new Map(all).set(loader, type));

/** The component when it is here. Reactive. */
export function componentOf(source: LazyComponent): Type<unknown> | undefined {
  return source.component ?? (source.loadComponent && answers().get(source.loadComponent)) ?? undefined;
}

/** Whether the last load failed. Reactive. */
export function componentFailed(source: LazyComponent): boolean {
  return !!source.loadComponent && answers().get(source.loadComponent) === null;
}

/** Starts the load, once; does nothing for a component that is not lazy. */
export function requestComponent({ loadComponent }: LazyComponent): void {
  if (!loadComponent || asked.has(loadComponent)) return;
  asked.add(loadComponent);
  loadComponent().then(
    (type) => keep(loadComponent, type),
    () => keep(loadComponent, null)
  );
}

/** Asks a failed loader again. */
export function retryComponent(source: LazyComponent): void {
  const loader = source.loadComponent;
  if (!loader || !componentFailed(source)) return;
  asked.delete(loader);
  answers.update((all) => {
    const next = new Map(all);
    next.delete(loader);
    return next;
  });
  requestComponent(source);
}
