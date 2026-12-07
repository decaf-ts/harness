import {
  activateTab,
  addTab,
  applyFrame,
  applySnapshot,
  closeTab,
  creatingTab,
  emptyTabsState,
  findTab,
  isLive,
  markStatus,
  updateTab,
  type TerminalAckLike,
  type TerminalOutputLike,
  type TerminalPtyInfoLike,
  type TerminalSnapshotLike,
  type TerminalStateLike,
  type TerminalTab,
  type TerminalTabsState,
} from "./terminal-tabs";

/**
 * Transport surface the controller needs from the PTY REST client.
 *
 * Declared structurally so unit tests can drive the whole tab lifecycle with a
 * deterministic in-memory fake — no HTTP, no Angular.
 */
export interface TerminalPtyTransport {
  listSessions(owner: string): Promise<TerminalPtyInfoLike[]>;
  open(owner: string, request?: Record<string, unknown>): Promise<TerminalSnapshotLike>;
  reconnect(owner: string, sessionId: string): Promise<TerminalSnapshotLike>;
  read(
    owner: string,
    sessionId: string,
    options?: { offset?: number; count?: number; maxBytes?: number },
  ): Promise<TerminalOutputLike>;
  input(owner: string, sessionId: string, data: string, submit?: boolean): Promise<TerminalAckLike>;
  resize(owner: string, sessionId: string, cols: number, rows: number): Promise<TerminalStateLike>;
  close(owner: string, sessionId: string, reason?: string): Promise<TerminalStateLike>;
}

/** Timer seam so tests drive polling without real time. */
export interface TerminalTabsScheduler {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
  now(): number;
}

const defaultScheduler: TerminalTabsScheduler = {
  setInterval: (callback, ms) => globalThis.setInterval(callback, ms),
  clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>),
  now: () => Date.now(),
};

/** Options for {@link TerminalTabsController}. */
export interface TerminalTabsControllerOptions {
  owner: string;
  transport: TerminalPtyTransport;
  pollIntervalMs?: number;
  scheduler?: TerminalTabsScheduler;
  /** Default spawn request used when the user opens a plain terminal tab. */
  spawn?: Record<string, unknown>;
  /** Line bound kept per tab. */
  maxLines?: number;
}

interface PollerHandle {
  sessionId: string;
  generation: number;
  timer: unknown;
}

/**
 * Runtime controller for the terminal tab strip.
 *
 * Owns the tab-strip state, opens/switches/closes PTY sessions, restores a tab
 * screen on reconnect, and streams output by polling `read` for the active tab.
 * Every tab owns at most one poller; closing a tab (or disposing the
 * controller) clears its timer and bumps a generation so an in-flight read can
 * never resurrect a closed tab — no leaked timers, listeners, or pending
 * streams survive a close.
 */
export class TerminalTabsController {
  private readonly owner: string;
  private readonly transport: TerminalPtyTransport;
  private readonly pollIntervalMs: number;
  private readonly scheduler: TerminalTabsScheduler;
  private readonly spawn: Record<string, unknown>;
  private readonly maxLines: number;

  private state: TerminalTabsState = emptyTabsState();
  private readonly listeners = new Set<(state: TerminalTabsState) => void>();
  private readonly pollers = new Map<string, PollerHandle>();
  private readonly generations = new Map<string, number>();
  private localSeq = 0;
  private disposed = false;

  constructor(options: TerminalTabsControllerOptions) {
    this.owner = options.owner;
    this.transport = options.transport;
    this.pollIntervalMs = options.pollIntervalMs ?? 900;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.spawn = options.spawn ?? {};
    this.maxLines = options.maxLines ?? 4000;
  }

  /** Current immutable tab-strip snapshot. */
  getState(): TerminalTabsState {
    return this.state;
  }

  /** Subscribe to tab-strip changes; returns an unsubscribe function. */
  subscribe(listener: (state: TerminalTabsState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Restore the owner's existing sessions as tabs (screen restore on select). */
  async restore(): Promise<void> {
    if (this.disposed) return;
    const sessions = await this.transport.listSessions(this.owner);
    for (const info of sessions) {
      if (this.disposed) return;
      const id = this.nextId();
      let tab = creatingTab(id, info.name?.trim() || info.sessionId, this.scheduler.now());
      tab = { ...tab, sessionId: info.sessionId, status: "disconnected" };
      this.commit(addTab(this.state, tab, false));
    }
    const active = this.state.activeId ?? this.state.tabs[0]?.id ?? null;
    if (active) await this.switch(active);
  }

  /** Open a new terminal tab and make it active. */
  async create(title?: string): Promise<TerminalTab> {
    const id = this.nextId();
    const label = title?.trim() || `Terminal ${this.state.tabs.length + 1}`;
    this.commit(addTab(this.state, creatingTab(id, label, this.scheduler.now())));
    try {
      const snapshot = await this.transport.open(this.owner, this.spawn);
      if (this.disposed) return this.require(id);
      this.commit(updateTab(this.state, id, (tab) => applySnapshot(tab, snapshot)));
      this.startPolling(id);
      return this.require(id);
    } catch (error) {
      if (this.disposed) return this.require(id);
      this.commit(
        updateTab(this.state, id, (tab) => markStatus(tab, "failed", messageOf(error))),
      );
      this.stopPolling(id);
      return this.require(id);
    }
  }

  /** Activate a tab, reconnecting it (screen restore) when it has a session. */
  async switch(id: string): Promise<void> {
    if (this.disposed) return;
    const tab = findTab(this.state, id);
    if (!tab) return;
    this.commit(activateTab(this.state, id));
    if (tab.sessionId && (tab.status === "disconnected" || tab.lines.length === 0)) {
      await this.reconnect(id);
    }
    this.startPolling(id);
  }

  /** Reconnect one tab and replace its screen with the restored snapshot. */
  async reconnect(id: string): Promise<void> {
    const tab = findTab(this.state, id);
    if (!tab || !tab.sessionId || this.disposed) return;
    try {
      const snapshot = await this.transport.reconnect(this.owner, tab.sessionId);
      if (this.disposed) return;
      this.commit(updateTab(this.state, id, (entry) => applySnapshot(entry, snapshot)));
    } catch (error) {
      if (this.disposed) return;
      this.commit(
        updateTab(this.state, id, (entry) => markStatus(entry, "disconnected", messageOf(error))),
      );
    }
  }

  /** Send ordered input to a live tab. */
  async sendInput(id: string, data: string, submit = false): Promise<void> {
    const tab = findTab(this.state, id);
    if (!isLive(tab) || this.disposed || !tab.sessionId) return;
    try {
      await this.transport.input(this.owner, tab.sessionId, data, submit);
      if (this.disposed) return;
      // Refresh immediately so the typed input and its output show without
      // waiting for the next poll interval.
      const poller = this.pollers.get(id);
      if (poller) void this.poll(id, poller);
    } catch (error) {
      if (this.disposed) return;
      this.commit(
        updateTab(this.state, id, (entry) => markStatus(entry, "disconnected", messageOf(error))),
      );
    }
  }

  /** Resize a live tab's emulated screen. */
  async resize(id: string, cols: number, rows: number): Promise<void> {
    const tab = findTab(this.state, id);
    if (!tab || !tab.sessionId || this.disposed) return;
    try {
      const state = await this.transport.resize(this.owner, tab.sessionId, cols, rows);
      if (this.disposed) return;
      this.commit(updateTab(this.state, id, (entry) => applyFrame(entry, state)));
    } catch (error) {
      if (this.disposed) return;
      this.commit(
        updateTab(this.state, id, (entry) => markStatus(entry, "disconnected", messageOf(error))),
      );
    }
  }

  /**
   * Close a tab: stop its poller first (clears the timer and invalidates any
   * in-flight read), then close the server session, then remove the tab.
   */
  async close(id: string): Promise<void> {
    const tab = findTab(this.state, id);
    this.stopPolling(id);
    if (!tab) return;
    const sessionId = tab.sessionId;
    this.commit(closeTab(this.state, id));
    if (sessionId) {
      try {
        await this.transport.close(this.owner, sessionId, "client closed tab");
      } catch (error) {
        this.logCloseFailure(sessionId, error);
      }
    }
    const nextActive = this.state.activeId;
    if (nextActive) this.startPolling(nextActive);
  }

  /** Stop every poller, clear listeners, and mark the controller unusable. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const id of Array.from(this.pollers.keys())) this.stopPolling(id);
    this.listeners.clear();
  }

  private nextId(): string {
    this.localSeq += 1;
    return `tab-${this.localSeq}`;
  }

  private commit(next: TerminalTabsState): void {
    if (next === this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener(next);
  }

  private generationOf(id: string): number {
    return this.generations.get(id) ?? 0;
  }

  private startPolling(id: string): void {
    if (this.disposed) return;
    const tab = findTab(this.state, id);
    if (!tab || !tab.sessionId) return;
    const existing = this.pollers.get(id);
    if (existing && existing.sessionId === tab.sessionId) return;
    this.stopPolling(id);
    const generation = this.generationOf(id) + 1;
    this.generations.set(id, generation);
    const poller: PollerHandle = {
      sessionId: tab.sessionId,
      generation,
      timer: undefined,
    };
    poller.timer = this.scheduler.setInterval(() => {
      void this.poll(id, poller);
    }, this.pollIntervalMs);
    this.pollers.set(id, poller);
  }

  private stopPolling(id: string): void {
    const poller = this.pollers.get(id);
    this.generations.set(id, this.generationOf(id) + 1);
    if (!poller) return;
    this.scheduler.clearInterval(poller.timer);
    this.pollers.delete(id);
  }

  private async poll(id: string, poller: PollerHandle): Promise<void> {
    if (this.disposed) return;
    if (this.pollers.get(id) !== poller) return;
    const tab = findTab(this.state, id);
    if (!tab || tab.sessionId !== poller.sessionId || !isLive(tab) || !tab.sessionId) return;
    try {
      // A reconnect snapshot is the canonical complete screen: it carries the
      // emulated scrollback and current process status, so polling it streams
      // output and self-heals a tab whose screen drifted without any offset
      // bookkeeping.
      const snapshot = await this.transport.reconnect(this.owner, tab.sessionId);
      if (this.disposed) return;
      if (this.pollers.get(id) !== poller) return;
      if (this.generationOf(id) !== poller.generation) return;
      this.commit(updateTab(this.state, id, (entry) => applySnapshot(entry, snapshot)));
    } catch (error) {
      if (this.disposed) return;
      if (this.pollers.get(id) !== poller) return;
      this.commit(
        updateTab(this.state, id, (entry) => markStatus(entry, "disconnected", messageOf(error))),
      );
      this.stopPolling(id);
    }
  }

  private require(id: string): TerminalTab {
    const tab = findTab(this.state, id);
    if (!tab) throw new Error(`terminal tab ${id} disappeared`);
    return tab;
  }

  private logCloseFailure(sessionId: string, error: unknown): void {
    // A close failure leaves the tab removed; the server session expires on its
    // own. Never throw from a close path so a caller's finally/cleanup runs.
    void error;
    void sessionId;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
