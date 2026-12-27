/**
 * @module harness-core/ui/api/page-updates
 * @description Narrow updates-entry contract consumed by the `src/ui` screens.
 * @summary The application binds {@link HARNESS_PAGE_UPDATES} to the core plugin's
 * `HARNESS_UPDATES`, so `src/ui` never imports the plugin: the screens ask to be told when an
 * item changes, and know no address and no type of connection.
 */
import { InjectionToken } from "@angular/core";
import type { UpdateOptions } from "@decaf-ts/harness/shared";

/** How a screen asks the updates entry to be told when one item changes. */
export interface HarnessPageUpdates {
  /**
   * @param {string} name - what is listened to.
   * @param {string} id - the item.
   * @param {function(unknown=): void} changed - called once when the item is watched, then on
   * each change: with a piece of data when the update carried one, or with none to read the
   * present state by the screen's own route.
   * @param {UpdateOptions} [options] - `hidden: true` keeps the item while the page is hidden.
   * @returns {function(): void} stops.
   */
  observe(
    name: string,
    id: string,
    changed: (data?: unknown) => void,
    options?: UpdateOptions
  ): () => void;
}

/** Injection token of the updates entry of the `src/ui` screens. */
export const HARNESS_PAGE_UPDATES = new InjectionToken<HarnessPageUpdates>(
  "HARNESS_PAGE_UPDATES"
);
