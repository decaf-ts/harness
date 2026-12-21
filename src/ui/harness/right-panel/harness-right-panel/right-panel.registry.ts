/**
 * @module ui/harness/right-panel/harness-right-panel/right-panel.registry
 * @description Right panel plugin registry.
 * @summary Module-level registry of the panel plugins available in the Workspace right panel
 * (`ngx-decaf-harness-right-panel`). Each plugin registers one {@link RightPanelEntry} — a stable id,
 * i18n label/description keys, an icon, an order, the standalone component mounted in the tab
 * content and optional inputs — and receives a disposer. The registry is reactive (signals), so
 * the tab host picks up entries registered after it mounted.
 */
import { signal, type Type } from '@angular/core';

/** One panel plugin registered for the Workspace right panel. */
export interface RightPanelEntry {
  /** Stable unique id of the entry; also the dedupe key. */
  readonly id: string;
  /** Translation key of the card title and tab label. */
  readonly labelKey: string;
  /** Translation key of the card description. */
  readonly descriptionKey: string;
  /** Icon name rendered in the card tile and the tab label. */
  readonly icon: string;
  /** Sort order of the card and initial tab; lower first. */
  readonly order: number;
  /** Standalone component mounted as the tab content. */
  readonly component: Type<unknown>;
  /** Originating plugin or module name for diagnostics. */
  readonly registrant?: string;
  /** Optional static inputs forwarded to the component when it is mounted. */
  readonly data?: Readonly<Record<string, unknown>>;
  /**
   * Host context input names forwarded to the component when it is mounted. The host supplies
   * `sessionId` (active Workspace session id, when one is open) and `apiBaseUrl` (harness server
   * base URL) and `apiToken` (bearer token, when configured); names not listed here are not passed.
   */
  readonly hostInputs?: readonly string[];
}

const registered = signal<readonly RightPanelEntry[]>([]);

/** Registered panel entries, sorted by `order`. */
export const rightPanelEntries = registered.asReadonly();

/**
 * @description Registers a panel plugin for the Workspace right panel.
 * @summary Registering an id that already exists replaces the previous entry.
 * @param {RightPanelEntry} entry - The panel entry to register.
 * @returns {() => void} Disposer that removes the entry.
 */
export function registerRightPanelEntry(entry: RightPanelEntry): () => void {
  const add = (): void => {
    registered.update((entries) => {
      const next = [...entries.filter((candidate) => candidate.id !== entry.id), entry];
      return next.sort((left, right) => left.order - right.order);
    });
  };
  add();
  return () => {
    registered.update((entries) => entries.filter((candidate) => candidate !== entry));
  };
}
