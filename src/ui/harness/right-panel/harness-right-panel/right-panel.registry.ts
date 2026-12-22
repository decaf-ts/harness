/**
 * @module ui/harness/right-panel/harness-right-panel/right-panel.registry
 * @description Right panel plugin registry.
 * @summary Module-level registry of the panel plugins available in the Workspace right panel
 * (`ngx-decaf-harness-right-panel`). Each plugin registers one {@link RightPanelEntry} — a stable id,
 * i18n label/description keys, an icon, an order, the standalone component mounted in the tab
 * content and optional inputs — and receives a disposer. The registry is reactive (signals), so
 * the tab host picks up entries registered after it mounted.
 *
 * The module also carries the external open request: `requestRightPanelEntry(id, data)` asks the
 * panel to open or activate the tab of an entry (optionally with fresh tab inputs), and the shell
 * to open the right region or the narrow drawer. The request stays pending until a mounted panel
 * serves it once; a panel mounted later serves a still-pending request, while a remounted panel
 * never serves a request the previous instance already served.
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
   * `sessionId` (active Workspace session id, when one is open), `workspaceId` (active workspace
   * id), `workspacePath` (active workspace folder path), `defaultEditor` (stored workspace default
   * editor), `apiBaseUrl` (harness server base URL) and `apiToken` (bearer token, when configured);
   * names not listed here are not passed.
   */
  readonly hostInputs?: readonly string[];
  /**
   * Optional keyboard shortcut that opens this entry. The panel listens on the document while
   * mounted; `Mod+P` matches Ctrl+P and Meta+P (macOS) without Shift or Alt and prevents the
   * browser default action.
   */
  readonly shortcut?: string;
  /**
   * Whether the launcher lists a card for this entry. Defaults to `true`; an entry opened only
   * from outside the launcher (for example `skill.source`) sets it to `false`.
   */
  readonly showInLauncher?: boolean;
}

/**
 * @description One external request to open a right-panel entry
 * @summary `token` increases on every request so a panel serves each request once; `data` are the
 * inputs forwarded to the mounted entry component (merged over the entry's static `data`).
 * @interface RightPanelRequest
 */
export interface RightPanelRequest {
  /** Monotonic request identifier. */
  readonly token: number;
  /** Id of the registered entry to open or activate. */
  readonly id: string;
  /** Optional inputs forwarded to the entry component. */
  readonly data?: Readonly<Record<string, unknown>>;
}

const registered = signal<readonly RightPanelEntry[]>([]);
const pending = signal<RightPanelRequest | null>(null);
const latest = signal<RightPanelRequest | null>(null);
let requestSeq = 0;

/** Registered panel entries, sorted by `order`. */
export const rightPanelEntries = registered.asReadonly();

/**
 * @description Latest external request issued by `requestRightPanelEntry`
 * @summary The shell watches this signal and opens the right region (or the narrow drawer) on
 * every new request token; it stays set after the request is served.
 * @const rightPanelRequest
 */
export const rightPanelRequest = latest.asReadonly();

/**
 * @description External request not yet served by a mounted right panel
 * @summary Cleared once a panel serves the request; a panel mounted later serves it when still
 * pending and never serves an already-served request.
 * @const pendingRightPanelRequest
 */
export const pendingRightPanelRequest = pending.asReadonly();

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

/**
 * @description Requests that the Workspace right panel open or activate an entry's tab
 * @summary Keeps the request pending until a mounted panel serves it once (opening the tab,
 * activating it, forwarding `data` as component inputs). The latest request also feeds
 * `rightPanelRequest`, so the shell opens the region — or the drawer at the narrow breakpoint —
 * on every call regardless of whether the shell or the panel observes it first.
 * @param {string} id - Registered entry id to open or activate.
 * @param {Readonly<Record<string, unknown>>} [data] - Optional inputs forwarded to the entry.
 * @returns {void}
 */
export function requestRightPanelEntry(
  id: string,
  data?: Readonly<Record<string, unknown>>
): void {
  requestSeq += 1;
  const request: RightPanelRequest = { token: requestSeq, id, data };
  latest.set(request);
  pending.set(request);
}

/**
 * @description Marks an external request served
 * @summary Clears the pending request only when its token matches, so a stale acknowledgement
 * cannot drop a newer request.
 * @param {number} token - Token of the served request.
 * @returns {void}
 */
export function acknowledgeRightPanelRequest(token: number): void {
  if (pending()?.token === token) pending.set(null);
}
