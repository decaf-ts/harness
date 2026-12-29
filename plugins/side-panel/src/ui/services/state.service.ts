/**
 * @module harness-side-panel/ui/services/state.service
 * @description The right panel of each session.
 * @summary Tabs, panes, active tab and the open state, per workspace and session, kept in the
 * memory of the page only: a reload starts again, and the panel component may be destroyed and
 * mounted again without losing them. It also holds the three settings that open, close and
 * remember the panel, with the defaults until the server answers. A conversation without a
 * session id is held per workspace and follows the session once it gets one.
 */
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { DEFAULT_SIDE_PANEL_SETTINGS, type SidePanelSettings } from "../../shared/models/SidePanelSettings";
import { onRightPanelSessionEnd, rightPanelEntries, rightPanelPage } from "../registry";
import type { RightPanelInstance, RightPanelPage, RightPanelTabContext, RightPanelUpdate } from "../registry";
import { leaves, removeTab } from "../helpers/split-tree";
import type { PaneNode } from "../helpers/split-tree";

/** What the shell keeps of the panel of one session. */
export interface SessionPanelState {
  /** Whether the panel is open. */
  readonly open?: boolean;
  readonly width?: number;
  readonly expanded?: boolean;
}

/** One open tab of the right panel; `entryId` is `null` for a launcher tab. */
export interface RightPanelTab {
  readonly id: string;
  readonly entryId: string | null;
  /** Per-tab inputs supplied by an external request, merged over the entry's static data. */
  readonly data?: Readonly<Record<string, unknown>>;
  /** Instance of a tab opened per key; absent for the single tab of an entry. */
  readonly instance?: RightPanelInstance;
  /** Session panel the tab belongs to, and the inputs it keeps while hidden. */
  readonly context?: {
    readonly key: string;
    readonly workspaceId?: string;
    readonly workspacePath: string;
    readonly sessionId?: string;
    /** Page that opened the tab; with no workspace, the page tells its tabs apart. */
    readonly page?: RightPanelPage;
  };
  /** What the mounted component saved through its `saveState` input. */
  readonly state?: unknown;
  /** Shown because the server says so (`setRightPanelGuests`). */
  readonly guest?: boolean;
}

/** A tab the person closed, kept to be opened again. */
export interface ClosedRightPanelTab {
  readonly id: string;
  readonly entryId: string;
  readonly instance?: RightPanelInstance;
  readonly workspaceId?: string;
  /** Page that opened the tab; with no workspace, the page tells its closed tabs apart. */
  readonly page?: RightPanelPage;
  /** Inputs the tab opens with again. */
  readonly data?: Readonly<Record<string, unknown>>;
}

/** Key of a conversation that has no session id yet. */
const DRAFT = "draft:";
/** How many workspaces keep their panels, the least recently used going first. */
export const PANEL_WORKSPACES_MAX = 50;

/** The panels, one per session. */
@Injectable({ providedIn: "root" })
export class DcfHarnessSidePanelStateService {
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly docs = signal<Readonly<Record<string, SessionPanelState>>>({});
  private seq = 0;
  /** Ids that were a draft's: only these take a draft's tabs along. */
  private readonly drafted = new Set<string>();
  /** Sessions archived while the page lives: nothing of them comes back. */
  readonly ended = new Set<string>();
  /** `<entry>::<session>` already asked for the tabs the server holds. */
  readonly restored = new Set<string>();
  /** `<entry>::<key>` of guest tabs the person closed, still listed by the server. */
  readonly dismissed = new Set<string>();
  private previous = "";
  /** Page of the previous key, so that a session of another page never takes a draft's tabs. */
  private previousPage: RightPanelPage | undefined;
  /** Workspaces in order of use, the last one the most recent. */
  private workspaces: string[] = [];

  /** Tabs closed in each session, the last one first. */
  readonly closedTabs = signal<Readonly<Record<string, readonly ClosedRightPanelTab[]>>>({});
  /** How the panel opens, closes and remembers tabs; the defaults until the server answers. */
  readonly settings = signal<Pick<SidePanelSettings, "closedTabs" | "openInNewConversation" | "closeWithLastTab">>({
    closedTabs: DEFAULT_SIDE_PANEL_SETTINGS.closedTabs,
    openInNewConversation: DEFAULT_SIDE_PANEL_SETTINGS.openInNewConversation,
    closeWithLastTab: DEFAULT_SIDE_PANEL_SETTINGS.closeWithLastTab,
  });

  /** Open tabs of every session, in strip order. */
  readonly tabs = signal<RightPanelTab[]>([]);
  /** Focused tab of each session panel. */
  readonly actives = signal<Readonly<Record<string, string | null>>>({});
  /** Panes and their tabs, per session panel. */
  readonly layouts = signal<Readonly<Record<string, PaneNode>>>({});
  /**
   * Width in pixels of the right region of the session on screen, as the shell computed it
   * (docked, floating, expanded or the narrow drawer); `0` while the region is closed.
   */
  readonly panelWidth = signal(0);

  /** Key of the panel on screen: the session id, or one draft per workspace. */
  readonly key = computed(() => {
    const page = rightPanelPage();
    return page?.sessionId() ?? `${DRAFT}${page?.workspaceId() ?? ""}`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(onRightPanelSessionEnd((id) => this.forget(id)));
    effect(() => {
      const id = rightPanelPage()?.draftSessionId?.();
      if (id) this.drafted.add(id);
    });
    effect(() => {
      const key = this.key();
      rightPanelPage();
      untracked(() => this.enter(key));
    });
    effect(() => {
      const limit = this.settings().closedTabs;
      untracked(() => this.keepClosed(limit));
    });
    effect(() => {
      const key = this.key();
      if (!this.settings().openInNewConversation) return;
      if (!key.startsWith(DRAFT) || key === DRAFT) return;
      if (untracked(this.docs)[key]?.open !== undefined) return;
      untracked(() => this.patch(key, { open: true }));
    });
  }

  /**
   * @description Takes the settings read or saved by the server
   * @summary A field the answer does not have keeps its default.
   * @param {Readonly<Record<string, unknown>>} values - The row the server answered.
   * @returns {void}
   */
  applySettings(values: Readonly<Record<string, unknown>>): void {
    const { closedTabs, openInNewConversation, closeWithLastTab } = values;
    this.settings.set({
      closedTabs: typeof closedTabs === "number" && Number.isFinite(closedTabs)
        ? closedTabs
        : DEFAULT_SIDE_PANEL_SETTINGS.closedTabs,
      openInNewConversation: typeof openInNewConversation === "boolean"
        ? openInNewConversation
        : DEFAULT_SIDE_PANEL_SETTINGS.openInNewConversation,
      closeWithLastTab: typeof closeWithLastTab === "boolean"
        ? closeWithLastTab
        : DEFAULT_SIDE_PANEL_SETTINGS.closeWithLastTab,
    });
  }

  /** A smaller number of closed tabs holds at once, for what is already remembered too. */
  private keepClosed(limit: number): void {
    const all = untracked(this.closedTabs);
    if (Object.values(all).every((list) => list.length <= limit)) return;
    this.closedTabs.set(Object.fromEntries(Object.entries(all).map(([key, list]) => [key, list.slice(0, limit)])));
  }

  /** An id no other tab of this page has. */
  nextId(): string {
    this.seq += 1;
    return `tab-${this.seq}`;
  }

  /** What a tab belongs to, as the entry hooks take it. */
  contextFor(context: RightPanelTab["context"]): RightPanelTabContext {
    return {
      sessionId: context?.sessionId,
      workspaceId: context?.workspaceId,
      workspacePath: context?.workspacePath ?? "",
      apiBaseUrl: this.apiBaseUrl,
      apiToken: this.apiToken?.(),
    };
  }

  /** Whether a tab holds unsaved work. Reactive. */
  isUnsaved(tab: RightPanelTab): boolean {
    const entry = rightPanelEntries().find((candidate) => candidate.id === tab.entryId);
    return !!entry?.unsaved?.(tab.instance?.key, { ...this.contextFor(tab.context), state: tab.state });
  }

  /** Ends what a tab runs: the person closed it, or its session is gone. */
  end(tab: RightPanelTab): void {
    const entry = untracked(rightPanelEntries).find((candidate) => candidate.id === tab.entryId);
    try {
      entry?.closed?.(tab.instance?.key, this.contextFor(tab.context));
    } catch {
      // A plugin that fails to end its process does not keep the tab.
    }
  }

  /** Takes one tab out of the panel of its session, leaving the focus on a neighbour. */
  remove(id: string): void {
    const tab = untracked(this.tabs).find((candidate) => candidate.id === id);
    const key = tab?.context?.key;
    if (!tab || !key) return;
    this.tabs.update((tabs) => tabs.filter((other) => other.id !== id));
    const layout = untracked(this.layouts)[key];
    if (!layout) return;
    const pane = leaves(layout).find((leaf) => leaf.tabs.includes(id));
    const next = removeTab(layout, id);
    this.layouts.update((all) => ({ ...all, [key]: next }));
    if (untracked(this.actives)[key] !== id) return;
    const sibling = leaves(next).find((leaf) => leaf.id === pane?.id) ?? leaves(next)[0];
    this.actives.update((all) => ({ ...all, [key]: sibling.active }));
  }

  /** Drops the panel of an archived session, ending what its tabs run. */
  private forget(sessionId: string): void {
    this.ended.add(sessionId);
    const keys = new Set([sessionId]);
    for (const tab of untracked(this.tabs)) if (tab.context?.key === sessionId) this.end(tab);
    this.tabs.update((tabs) => tabs.filter((tab) => tab.context?.key !== sessionId));
    this.drop(keys);
  }

  private drop(keys: ReadonlySet<string>): void {
    this.docs.update((all) => without(all, keys));
    this.layouts.update((all) => without(all, keys));
    this.actives.update((all) => without(all, keys));
    this.closedTabs.update((all) => without(all, keys));
  }

  /** Shell state of a session, or `undefined` while it has none. */
  state(key: string): SessionPanelState | undefined {
    return this.docs()[key];
  }

  /** Whether the panel of a session is open: what the person chose, else whether it has tabs. */
  isOpen(key: string): boolean {
    return this.docs()[key]?.open ?? this.tabs().some((tab) => tab.context?.key === key);
  }

  /**
   * @description Whether a tab belongs to the page on screen
   * @summary With a workspace, the workspace decides, because tab keys such as file paths repeat across workspaces. With none, the page that opened the tab tells its tabs apart; a page that is gone matches no other page. A closed tab keeps its page too.
   * @param {{ readonly workspaceId?: string; readonly page?: RightPanelPage }} tab - The context of an open tab, or a closed tab.
   * @param {string} [workspaceId] - Workspace asked about; the one on screen when absent.
   * @returns {boolean} Whether the tab belongs to it.
   */
  belongsTo(
    tab: { readonly workspaceId?: string; readonly page?: RightPanelPage },
    workspaceId = rightPanelPage()?.workspaceId() ?? undefined
  ): boolean {
    if (workspaceId === undefined) {
      return !tab.workspaceId && !!tab.page && tab.page === rightPanelPage();
    }
    return tab.workspaceId === workspaceId;
  }

  /** Remembers a closed tab; launchers and guests of the server are not kept. */
  remember(tab: RightPanelTab, data?: Readonly<Record<string, unknown>>): void {
    const key = tab.context?.key;
    if (!key || !tab.entryId || tab.guest) return;
    const closed = {
      id: tab.id,
      entryId: tab.entryId,
      instance: tab.instance,
      workspaceId: tab.context?.workspaceId,
      page: tab.context?.page,
      data,
    };
    this.closedTabs.update((all) => ({
      ...all,
      [key]: [closed, ...(all[key] ?? [])].slice(0, this.settings().closedTabs),
    }));
  }

  /** Renames or drops the recently closed tabs of an entry in one workspace, or on the one page with no workspace. */
  mapClosed(entryId: string, workspaceId: string | undefined, map: RightPanelUpdate["map"]): void {
    this.closedTabs.update((all) =>
      Object.fromEntries(
        Object.entries(all).map(([key, list]) => [
          key,
          list.flatMap((tab) => {
            if (tab.entryId !== entryId || !tab.instance || !this.belongsTo(tab, workspaceId)) return [tab];
            const next = map(tab.instance.key);
            if (next === undefined) return [tab];
            return next ? [{ ...tab, instance: next.instance, data: next.data ?? tab.data }] : [];
          }),
        ])
      )
    );
  }

  /** Takes a tab out of the recently closed ones. */
  forgetClosed(key: string, id: string): void {
    this.closedTabs.update((all) => ({ ...all, [key]: (all[key] ?? []).filter((tab) => tab.id !== id) }));
  }

  /** Merges a change of the user into the shell state of a session. */
  patch(key: string, change: SessionPanelState): void {
    const current: Record<string, unknown> = { ...untracked(this.docs)[key] };
    const changed = Object.entries(change).some(([name, value]) => value !== current[name]);
    if (changed) this.docs.update((docs) => ({ ...docs, [key]: { ...current, ...change } }));
  }

  /**
   * @description Records that a session panel is on screen
   * @summary A new conversation that got its id takes its panel along, and the workspaces past
   * {@link PANEL_WORKSPACES_MAX} lose theirs. Calling it again for the same key does nothing.
   * @param {string} key - key of the panel on screen.
   * @returns {void}
   */
  enter(key: string): void {
    const page = rightPanelPage();
    this.touch(page?.workspaceId() ?? undefined);
    const previous = this.previous;
    const previousPage = this.previousPage;
    this.previousPage = page;
    if (key === previous) return;
    this.previous = key;
    if (key.startsWith(DRAFT) || !previous.startsWith(DRAFT)) return;
    // A session of another page never takes the draft's tabs of this one.
    if (page !== previousPage) return;
    // A session the server already listed is another conversation, not the draft's.
    if (page?.hasSession?.(key)) return;
    // Nor is one that was never a draft, listed or not yet.
    if (this.drafted.size && !this.drafted.has(key)) return;
    this.adopt(previous, key);
  }

  /** A new conversation takes the draft's tabs and open state; an untouched "New tab" stays. */
  private adopt(from: string, key: string): void {
    if (untracked(this.tabs).some((tab) => tab.context?.key === key)) return;
    for (const tab of untracked(this.tabs)) {
      if (tab.context?.key === from && tab.entryId === null) this.remove(tab.id);
    }
    const tabs = untracked(this.tabs);
    this.closedTabs.update((all) => moved(all, from, key));
    const doc = untracked(this.docs)[from];
    if (doc && !untracked(this.docs)[key]) this.docs.update((docs) => moved(docs, from, key));
    if (!tabs.some((tab) => tab.context?.key === from)) return;
    this.tabs.set(
      tabs.map((tab) =>
        tab.context?.key === from ? { ...tab, context: { ...tab.context, key, sessionId: key } } : tab
      )
    );
    this.layouts.update((all) => moved(all, from, key));
    this.actives.update((all) => moved(all, from, key));
  }

  private touch(workspaceId: string | undefined): void {
    if (!workspaceId || this.workspaces.at(-1) === workspaceId) return;
    this.workspaces = [...this.workspaces.filter((id) => id !== workspaceId), workspaceId];
    // The least recently used go first, never one with unsaved work.
    while (this.workspaces.length > PANEL_WORKSPACES_MAX) {
      const oldest = this.workspaces.find(
        (id) =>
          id !== workspaceId &&
          !untracked(this.tabs).some((tab) => tab.context?.workspaceId === id && untracked(() => this.isUnsaved(tab)))
      );
      if (!oldest) return;
      this.workspaces = this.workspaces.filter((id) => id !== oldest);
      this.evict(oldest);
    }
  }

  private evict(workspaceId: string): void {
    const keys = new Set(
      untracked(this.tabs)
        .filter((tab) => tab.context?.workspaceId === workspaceId)
        .map((tab) => tab.context!.key)
    );
    keys.add(`${DRAFT}${workspaceId}`);
    this.tabs.update((tabs) => tabs.filter((tab) => !keys.has(tab.context?.key ?? "")));
    this.drop(keys);
  }
}

/** The record with the value of `from` under `to`. */
function moved<T>(all: Readonly<Record<string, T>>, from: string, to: string): Readonly<Record<string, T>> {
  if (!(from in all)) return all;
  const { [from]: value, ...rest } = all;
  return { ...rest, [to]: value as T };
}

function without<T>(all: Readonly<Record<string, T>>, keys: ReadonlySet<string>): Readonly<Record<string, T>> {
  return Object.fromEntries(Object.entries(all).filter(([key]) => !keys.has(key)));
}
