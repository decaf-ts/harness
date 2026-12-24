import { InjectionToken, type Type } from "@angular/core";

/**
 * @description Loads the component that draws a `mermaid` block of a previewed file.
 * @summary Provided by the application, so the core UI imports no plugin. The component takes the
 * source of the diagram in its input `code`. With no provider, or when the load fails, the preview
 * shows the block as code.
 * @const HARNESS_MERMAID_RENDERER
 * @type {InjectionToken<function(): Promise<Type<unknown>>>}
 * @category Harness UI
 */
export const HARNESS_MERMAID_RENDERER = new InjectionToken<() => Promise<Type<unknown>>>(
  "HARNESS_MERMAID_RENDERER"
);
