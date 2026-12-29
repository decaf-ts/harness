/**
 * @module harness-side-panel/ui/registry
 * @description Right panel plugin registry.
 * @summary Module-level registry of the panel plugins available in the Workspace right panel
 * (`ngx-decaf-harness-side-panel-tabs`). Each plugin registers one {@link RightPanelEntry} — a stable id,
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
import { computed, signal, type EnvironmentInjector, type Type } from '@angular/core';
import type { ComponentLoader } from '@decaf-ts/harness-core/ui/common';

/**
 * @description What a page gives the side panel: its session, workspace and folder
 * @summary A page registers itself while it is on screen; the panel follows the last page registered
 * and takes its session, workspace and folder from it, and gives them back to the page before it when
 * the page leaves. A page with no workspace gives `null` for the workspace and still its folder.
 * @interface RightPanelPage
 */
export interface RightPanelPage {
  /** Id of the session on screen, or `null` when none is open. */
  sessionId(): string | null;
  /** Id the draft session on screen will get, or `null` when there is none. */
  draftSessionId?(): string | null;
  /** Id of the workspace on screen, or `null` when the page has none. */
  workspaceId(): string | null;
  /** Folder of the session on screen, or `undefined` until it is known. */
  workspacePath(): string | undefined;
  /** Whether a session id is one the page lists; asked before a draft's tabs pass to it. */
  hasSession?(sessionId: string): boolean;
}

const pages = signal<readonly RightPanelPage[]>([]);

/** The page on screen: the last one registered, or `undefined` when no page is. */
export const rightPanelPage = computed<RightPanelPage | undefined>(() => pages().at(-1));

/**
 * @description Registers the page the side panel follows
 * @summary The last page registered is on screen; its disposer gives the panel back to the page
 * before it.
 * @param {RightPanelPage} page - The page to register.
 * @returns {() => void} Disposer that removes the page.
 */
export function registerRightPanelPage(page: RightPanelPage): () => void {
  pages.update((list) => [...list, page]);
  return () => pages.update((list) => list.filter((other) => other !== page));
}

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
  /** Standalone component mounted as the tab content, when it is part of the first load. */
  readonly component?: Type<unknown>;
  /**
   * Used in place of `component`: loads it when the first tab of the entry opens, keeping it out
   * of the first load. The hooks of the entry work before that, so they must not need it.
   */
  readonly loadComponent?: ComponentLoader;
  /** Injector that creates the components of the entry; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
  /** Originating plugin or module name for diagnostics. */
  readonly registrant?: string;
  /** Optional static inputs forwarded to the component when it is mounted. */
  readonly data?: Readonly<Record<string, unknown>>;
  /**
   * Host context input names forwarded to the component when it is mounted. The host supplies
   * `sessionId` (active Workspace session id, when one is open), `workspaceId` (active workspace
   * id), `workspacePath` (active workspace folder path), `defaultEditor` (stored workspace default
   * editor), `apiBaseUrl` (harness server base URL) and `apiToken` (bearer token, when configured);
   * names not listed here are not passed. Also `savedState` and `saveState`, `instanceKey`,
   * `split` (`true` with a pane beside the one of the tab, `false` with another tab to put beside
   * it, `null` otherwise) and `setSplit(on)` (puts the tab in a pane at the right, or joins its
   * pane with the one beside it).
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
  /**
   * Count or short text shown on the entry's tabs; nothing for `0` or `""`. Reactive when it
   * reads signals. `key` is the instance key of the tab, `context` what the tab belongs to, so
   * a count may follow the tab's session and not the one on screen.
   */
  badge?(key?: string, context?: RightPanelTabContext): number | string | null | undefined;
  /**
   * Loads a component drawn after the title of the entry's tabs, for example a count of its own. It
   * gets no inputs, and must draw nothing, not even a box, when it has nothing to say.
   */
  readonly loadTitle?: ComponentLoader;
  /** Whether a tab holds unsaved work, marked on the tab. Reactive when it reads signals. */
  unsaved?(key: string | undefined, context: RightPanelTabContext): boolean;
  /**
   * Makes the entry open a new tab on each pick in the launcher, for example one per terminal.
   * The `key` of the answer must not repeat.
   */
  newInstance?(): RightPanelInstance;
  /**
   * Translation key of why no further tab may open, or nothing. `open` holds the instance keys of
   * the entry's open tabs in the panel on screen; `context` is that panel's context (its session
   * and workspace). Reactive when it reads signals.
   */
  unavailable?(open: readonly string[], context: RightPanelTabContext): string | null | undefined;
  /**
   * The person closed a tab of this entry (cross, Close, Close others, Close all), or the session
   * of the tab was archived: end what the tab runs. Called once, also when the component of the
   * tab is not mounted; never on a change of session, workspace or route, a reload or a destroy.
   */
  closed?(key: string | undefined, context: RightPanelTabContext): void;
  /** Entries of the plugin in the tab's right-click menu, above "Close". */
  tabActions?(key: string | undefined, context: RightPanelTabContext): readonly RightPanelTabAction[];
  /**
   * The tabs the server still holds for a session, shown again after a reload. Asked once per
   * session and page load, when the session is first on screen.
   */
  restore?(context: RightPanelTabContext): Promise<readonly RightPanelRestoredTab[]>;
  /**
   * Plugin id that owns this entry; while that plugin is off the card stays in the launcher dimmed
   * and nothing opens the entry. Absent for entries that do not belong to a plugin.
   */
  readonly pluginId?: string;
  /**
   * Settings section key (`/settings/<key>`) that turns the owning plugin on; the "Enable to use"
   * control of a dimmed card opens it. Falls back to {@link pluginId}.
   */
  readonly settingsKey?: string;
}

/**
 * @description One instance of an entry opened in its own tab
 * @summary Two requests with the same entry id and `key` share a tab; `title` labels it.
 * A component of such a tab may expose `canClose()` to keep the tab open.
 * @interface RightPanelInstance
 */
export interface RightPanelInstance {
  /** Unique within the entry, for example a file path. */
  readonly key: string;
  /** Tab label, already readable (not a translation key). */
  readonly title: string;
  /** Said on hover when the title does not tell the tab apart, for example the path; else the title. */
  readonly tooltip?: string;
  /** Icon of this tab, for example the file type; the entry's icon when absent. */
  readonly icon?: string;
  /** Colour classes of that icon. */
  readonly iconClass?: string;
  /**
   * Pane to open in: `right` is a pane beside the focused one (the "Open to the side" action),
   * `down` the lower pane, split once and joined by the next ones.
   */
  readonly side?: "right" | "down";
  /**
   * Least width in pixels the docked right panel is grown to for this request (never shrunk);
   * the panel only opens a `side` pane when its final width is at least 560 px.
   */
  readonly minWidth?: number;
}

/** What a tab of an entry belongs to; given to the entry hooks that act without its component. */
export interface RightPanelTabContext {
  /** Session of the tab; the draft session id of a conversation not saved yet, when it has one. */
  readonly sessionId?: string;
  readonly workspaceId?: string;
  readonly workspacePath: string;
  /** What the tab's component saved, given to `unsaved`. */
  readonly state?: unknown;
  readonly apiBaseUrl: string;
  readonly apiToken?: string;
}

/** One plugin entry of a tab's right-click menu. */
export interface RightPanelTabAction {
  readonly id: string;
  /** Translation key. */
  readonly labelKey: string;
  readonly disabled?: boolean;
  run(): void;
}

/** A tab `restore` brings back: the instance of an entry that opens per key, and its inputs. */
export interface RightPanelRestoredTab {
  readonly instance?: RightPanelInstance;
  readonly data?: Readonly<Record<string, unknown>>;
}

/**
 * @description A tab that exists because the server says so
 * @summary See {@link setRightPanelGuests}. Without `sessionId` it goes to the panel on screen.
 * @interface RightPanelGuest
 */
export interface RightPanelGuest extends RightPanelInstance {
  readonly sessionId?: string;
}

const guests = signal<Readonly<Record<string, readonly RightPanelGuest[]>>>({});

/** The guest tabs of each entry, by entry id. */
export const rightPanelGuests = guests.asReadonly();

/**
 * @description Sets the tabs of an entry that the server decides
 * @summary The panel shows one tab per guest in its session panel (a guest without `sessionId`
 * goes to the panel on screen), without taking the focus, and removes the guest tabs that left
 * the list. Leaving the list never calls `closed`; the person closing a guest tab does, and it
 * stays closed in that panel while the list still names it.
 * @param {string} entryId - registered entry id.
 * @param {readonly RightPanelGuest[]} instances - every guest of the entry.
 * @returns {void}
 */
export function setRightPanelGuests(entryId: string, instances: readonly RightPanelGuest[]): void {
  guests.update((all) => ({ ...all, [entryId]: instances }));
}

const sessionEnds = new Set<(sessionId: string) => void>();

/** Listens for sessions whose tabs have to go; returns the disposer. */
export function onRightPanelSessionEnd(listener: (sessionId: string) => void): () => void {
  sessionEnds.add(listener);
  return () => sessionEnds.delete(listener);
}

/**
 * @description Closes the tabs of an archived session, on screen or not
 * @summary Each tab's `closed` runs, so their processes end.
 * @param {string} sessionId - the session.
 * @returns {void}
 */
export function forgetRightPanelSession(sessionId: string): void {
  for (const listener of sessionEnds) listener(sessionId);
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
  /** Instance of the entry to open in its own tab. */
  readonly instance?: RightPanelInstance;
}

/**
 * @description A change to the open instance tabs of an entry
 * @summary `map` answers, for each tab key, `undefined` to leave the tab, `null` to close
 * it, or the new key, title and inputs.
 * @interface RightPanelUpdate
 */
export interface RightPanelUpdate {
  readonly id: string;
  /** Workspace of the action: only its tabs change. The one on screen when absent. */
  readonly workspaceId?: string;
  map(
    key: string
  ):
    | { readonly instance: RightPanelInstance; readonly data?: Readonly<Record<string, unknown>> }
    | null
    | undefined;
}

const updates = signal<readonly RightPanelUpdate[]>([]);

/** Updates a mounted panel has not applied yet. */
export const pendingRightPanelUpdates = updates.asReadonly();

/**
 * @description Renames or closes open instance tabs
 * @param {RightPanelUpdate} update - entry id and mapping of tab keys.
 * @returns {void}
 */
export function updateRightPanelTabs(update: RightPanelUpdate): void {
  updates.update((list) => [...list, update]);
}

/** Marks the pending updates applied. */
export function clearRightPanelUpdates(): void {
  updates.set([]);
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
 * on every call regardless of whether the shell or the panel observes it first; a docked panel
 * smaller than the request's `instance.minWidth` is grown to it (never shrunk).
 * @param {string} id - Registered entry id to open or activate.
 * @param {Readonly<Record<string, unknown>>} [data] - Optional inputs forwarded to the entry.
 * @param {RightPanelInstance} [instance] - Opens one tab per `instance.key` instead of the
 * single tab of the entry; its `minWidth` asks the shell for room.
 * @returns {void}
 */
export function requestRightPanelEntry(
  id: string,
  data?: Readonly<Record<string, unknown>>,
  instance?: RightPanelInstance
): void {
  requestSeq += 1;
  const request: RightPanelRequest = { token: requestSeq, id, data, instance };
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

/** Which tabs a question is about, by entry and instance key; all of them when absent. */
export type RightPanelTabMatch = (entryId: string, key?: string) => boolean;

/** Answers whether tabs may be closed, asking about unsaved work. */
type LeaveGuard = (match?: RightPanelTabMatch, workspaceId?: string) => Promise<boolean>;

const leaveGuards = new Set<LeaveGuard>();

/**
 * @description Registers a question asked before tabs are torn down
 * @param {LeaveGuard} guard - resolves `false` to keep them.
 * @returns {() => void} Disposer of the guard.
 */
export function registerRightPanelLeaveGuard(guard: LeaveGuard): () => void {
  leaveGuards.add(guard);
  return () => leaveGuards.delete(guard);
}

/**
 * @description Asks every panel whether its tabs may be closed
 * @param {RightPanelTabMatch} [match] - tabs asked about; all of the workspace when absent.
 * @param {string} [workspaceId] - workspace asked about; the one on screen when absent.
 * @returns {Promise<boolean>} `false` when the user keeps unsaved work on screen.
 */
export async function mayLeaveRightPanelWorkspace(
  match?: RightPanelTabMatch,
  workspaceId?: string
): Promise<boolean> {
  for (const guard of leaveGuards) {
    if (!(await guard(match, workspaceId))) return false;
  }
  return true;
}
