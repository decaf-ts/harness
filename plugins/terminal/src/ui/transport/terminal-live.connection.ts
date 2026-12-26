/**
 * @module harness-terminal/ui/transport/terminal-live.connection
 * @description One connection of the page to the live terminals.
 * @summary Follows the `Terminal` updates item of the page for every terminal tab, sends the typed
 * keys in order, counts the views of each terminal and connects again when the item is lost. A
 * browser opens few connections per server, so tabs never open a stream of their own.
 */
import { signal } from "@angular/core";
import type { HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import type { TerminalPtyTransport } from "../../shared/contracts";
import { TerminalPtyClient } from "./terminal-pty.client";
import type {
  TerminalAttachRequest,
  TerminalInfo,
  TerminalSettingsData,
  TerminalStreamEvent,
  TerminalTranscript,
  TerminalWatchRequest,
} from "../../shared/live";

/** Pause before the stream is opened again. */
export const TERMINAL_RECONNECT_MS = 2000;
/** Lost streams in a row after which the user decides. */
export const TERMINAL_RECONNECT_LIMIT = 3;

/** State of the event stream. */
export type TerminalLinkState = "connecting" | "open" | "reconnecting" | "failed";

/** Terminals the server listed, and the watched scope the list answers. */
export interface TerminalListing {
  readonly sessionId?: string;
  readonly workspaceId?: string;
  readonly terminals: readonly TerminalInfo[];
  /** Running terminals of the user one session may hold. */
  readonly limit?: number;
}

/** What one view of a terminal is told. */
export interface TerminalViewListener {
  /** Everything the server kept; the view clears its screen first. */
  replay(data: string): void;
  /** Live output. */
  data(data: string): void;
  /** The program ended. */
  exit(exitCode: number | null): void;
  /** The stream is back; the view attaches again. */
  reconnected(): void;
  /** Keys could not be delivered. */
  inputFailed(error: unknown): void;
}

interface InputQueue {
  buffer: string;
  busy: boolean;
}

/** A random page id; `randomUUID` is absent over plain HTTP on another host. */
function pageId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * @description Shared connection of a page to one terminal backend
 * @class TerminalLiveConnection
 */
export class TerminalLiveConnection {
  /** Id of this page load, not guessable: a stream of the same id replaces this one. */
  readonly client: string = pageId();
  /** State of the stream. */
  readonly state = signal<TerminalLinkState>("connecting");
  /** Reason of the last lost stream. */
  readonly error = signal<string | null>(null);
  /** Terminals the server listed for the watched scope. */
  readonly terminals = signal<readonly TerminalInfo[]>([]);
  /** The last `list` event with the scope it answers. */
  readonly listed = signal<TerminalListing | null>(null);
  /** Terminal settings, once read. */
  readonly settings = signal<TerminalSettingsData | null>(null);

  private readonly attaching = new Map<string, Promise<unknown>>();
  private readonly left = new Set<string>();
  /** Terminals an attach was sent for; only these can be parked. */
  private readonly asked = new Set<string>();
  private readonly listeners = new Map<string, Set<TerminalViewListener>>();
  private readonly views = new Map<string, number>();
  private readonly queues = new Map<string, InputQueue>();
  private readonly closed = new Set<string>();
  private abort: AbortController | null = null;
  private running = false;
  private opened = false;
  private stopped = false;
  private watched: TerminalWatchRequest | null = null;
  private waiters: Array<{ resolve: () => void; reject: (error: unknown) => void }> = [];
  private wake: (() => void) | null = null;

  /**
   * @param {TerminalPtyTransport} transport - backend of this connection.
   * @param {number} [reconnectMs] - pause before connecting again.
   */
  constructor(
    readonly transport: TerminalPtyTransport,
    private readonly reconnectMs: number = TERMINAL_RECONNECT_MS
  ) {}

  /**
   * @description Listens to one terminal and opens the stream on first use
   * @param {string} id - terminal id.
   * @param {TerminalViewListener} listener - the view.
   * @returns {function(): void} stops listening.
   */
  subscribe(id: string, listener: TerminalViewListener): () => void {
    const set = this.listeners.get(id) ?? new Set();
    this.listeners.set(id, set.add(listener));
    void this.run();
    return () => {
      set.delete(listener);
    };
  }

  /**
   * @description Attaches one terminal once the stream is open
   * @summary Nothing is sent when the last view left, or the terminal was closed, while the stream was awaited, and a view that
   * leaves while the request is in flight parks only after its answer.
   * @param {TerminalAttachRequest} request - terminal id, scope and size.
   * @returns {Promise<TerminalInfo>} the attached terminal.
   * @throws {Error} when the last view left, or the terminal was closed, before the request was sent.
   */
  async attach(request: TerminalAttachRequest): Promise<TerminalInfo> {
    const { id } = request;
    this.closed.delete(id);
    this.left.delete(id);
    await this.ready();
    if (this.left.has(id) || this.closed.has(id)) throw new Error("the view left before the attach");
    this.asked.add(id);
    const sent = this.transport.attach(this.client, request);
    const pending = Promise.allSettled([this.attaching.get(id), sent]);
    this.attaching.set(id, pending);
    void pending.then(() => {
      if (this.attaching.get(id) === pending) this.attaching.delete(id);
    });
    const info = await sent;
    // Read once, after the first attach proved the backend answers.
    if (!this.settings()) void this.loadSettings();
    return info;
  }

  /** Opens the stream for a page that shows no terminal yet, so the server's list reaches it. */
  open(): void {
    void this.run();
  }

  /** Counts a view of a terminal that is on screen. */
  retain(id: string): void {
    this.left.delete(id);
    this.views.set(id, (this.views.get(id) ?? 0) + 1);
  }

  /** Forgets a view; the last one parks the terminal. */
  release(id: string): void {
    const left = (this.views.get(id) ?? 0) - 1;
    if (left > 0) {
      this.views.set(id, left);
      return;
    }
    if (!this.views.delete(id) || this.closed.has(id)) return;
    this.left.add(id);
    if (!this.asked.has(id)) return;
    const park = (): void => {
      if (this.views.has(id) || this.closed.has(id)) return;
      void this.transport.livePark(this.client, id).catch(() => undefined);
    };
    const pending = this.attaching.get(id);
    if (pending) void pending.then(park);
    else park();
  }

  /** Sends keys in the order typed; those typed during a request leave together in the next one. */
  input(id: string, data: string): void {
    const queue = this.queues.get(id) ?? { buffer: "", busy: false };
    this.queues.set(id, queue);
    queue.buffer += data;
    if (!queue.busy) void this.drain(id, queue);
  }

  /** Sends the size of a view. */
  resize(id: string, cols: number, rows: number): void {
    if (this.closed.has(id)) return;
    void this.transport.liveResize(this.client, id, cols, rows).catch(() => undefined);
  }

  /** Kills a terminal because its tab was closed. */
  close(id: string): void {
    if (this.closed.has(id)) return;
    this.closed.add(id);
    this.views.delete(id);
    this.queues.delete(id);
    void this.transport.liveClose(this.client, id).catch(() => undefined);
  }

  /** Tells the server which terminals the page shows. */
  watch(scope: TerminalWatchRequest): void {
    const same =
      this.watched?.workspaceId === scope.workspaceId &&
      this.watched?.sessionId === scope.sessionId;
    if (same) return;
    this.watched = scope;
    if (this.state() === "open") this.sendWatch();
  }

  /** Reads what one terminal printed without attaching a page to its shell. */
  transcript(id: string): Promise<TerminalTranscript> {
    return this.transport.transcript(this.client, id);
  }

  /** Ends the agent's waits on a terminal. */
  skipWait(id: string): void {
    void this.transport.skipWait(this.client, id).catch(() => undefined);
  }

  /** Connects again after the automatic tries gave up. */
  retry(): void {
    this.stopped = false;
    void this.run();
  }

  /** Ends the stream. */
  stop(): void {
    this.stopped = true;
    this.abort?.abort();
    this.wake?.();
  }

  private ready(): Promise<void> {
    if (this.state() === "open") return Promise.resolve();
    const waiting = new Promise<void>((resolve, reject) =>
      this.waiters.push({ resolve, reject })
    );
    void this.run();
    return waiting;
  }

  private async run(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    let failures = 0;
    this.state.set("connecting");
    while (!this.stopped) {
      this.abort = new AbortController();
      const lost = (error: unknown): void => this.error.set(errorText(error));
      await this.transport
        .stream(this.client, {
          signal: this.abort.signal,
          onEvent: (event) => {
            if (event.type === "ready") failures = 0;
            this.dispatch(event);
          },
          onError: lost,
        })
        .catch(lost);
      if (this.stopped) break;
      if (++failures >= TERMINAL_RECONNECT_LIMIT) {
        this.state.set("failed");
        const reason = this.error();
        this.settle((waiter) => waiter.reject(reason));
        break;
      }
      this.state.set("reconnecting");
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, this.reconnectMs);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    this.running = false;
  }

  private dispatch(event: TerminalStreamEvent): void {
    switch (event.type) {
      case "ready": {
        const again = this.opened;
        this.opened = true;
        this.error.set(null);
        this.state.set("open");
        this.sendWatch();
        this.settle((waiter) => waiter.resolve());
        if (again) this.each(null, (view) => view.reconnected());
        break;
      }
      case "replay":
        this.each(event.id, (view) => view.replay(event.data));
        break;
      case "data":
        this.each(event.id, (view) => view.data(event.data));
        break;
      case "exit":
        this.each(event.id, (view) => view.exit(event.exitCode));
        break;
      case "list":
        this.terminals.set(event.terminals);
        this.listed.set({
          sessionId: event.sessionId,
          workspaceId: event.workspaceId,
          terminals: event.terminals,
          limit: event.limit,
        });
        break;
      case "settings":
        this.settings.set(event.settings);
        break;
    }
  }

  private each(id: string | null, call: (view: TerminalViewListener) => void): void {
    const sets = id === null ? [...this.listeners.values()] : [this.listeners.get(id)];
    for (const set of sets) for (const view of [...(set ?? [])]) call(view);
  }

  private settle(
    call: (waiter: { resolve: () => void; reject: (error: unknown) => void }) => void
  ): void {
    this.waiters.splice(0).forEach(call);
  }

  private sendWatch(): void {
    if (!this.watched) return;
    void this.transport.watch(this.client, this.watched).catch(() => undefined);
  }

  private async loadSettings(): Promise<void> {
    try {
      this.settings.set(await this.transport.getSettings());
    } catch {
      // The defaults stay; the next attach tries again.
    }
  }

  private async drain(id: string, queue: InputQueue): Promise<void> {
    queue.busy = true;
    while (queue.buffer && !this.closed.has(id)) {
      const data = queue.buffer;
      queue.buffer = "";
      try {
        await this.transport.liveInput(this.client, id, data);
      } catch (error) {
        queue.buffer = "";
        this.each(id, (view) => view.inputFailed(error));
      }
    }
    queue.busy = false;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const connections = new Map<unknown, TerminalLiveConnection>();

/**
 * @description The page's connection for one backend
 * @param {unknown} key - the transport, or the updates entry of the default client.
 * @param {function(): TerminalPtyTransport} create - builds the transport on first use.
 * @returns {TerminalLiveConnection} the shared connection.
 */
export function terminalConnection(
  key: unknown,
  create: () => TerminalPtyTransport
): TerminalLiveConnection {
  let connection = connections.get(key);
  if (!connection) {
    connection = new TerminalLiveConnection(create());
    connections.set(key, connection);
  }
  return connection;
}

/**
 * @description The page's connection for the backend a component or the panel was given
 * @summary The updates entry comes from whoever calls: the `HARNESS_UPDATES` of the plugin's
 * injector, never the root one, which would share the connection of the stored type in silence.
 * @param {TerminalPtyTransport | null | undefined} own - transport that wins over the default client.
 * @param {HarnessUpdates} updates - the updates entry of the plugin's injector.
 * @param {string} [apiBaseUrl] - harness API base URL of the default client.
 * @param {string} [token] - bearer token of the default client.
 * @returns {TerminalLiveConnection} the shared connection.
 */
export function terminalConnectionFor(
  own: TerminalPtyTransport | null | undefined,
  updates: HarnessUpdates,
  apiBaseUrl?: string,
  token?: string
): TerminalLiveConnection {
  const base = (apiBaseUrl ?? "").trim();
  return terminalConnection(
    own ?? updates,
    () => own ?? new TerminalPtyClient(base, { token, updates })
  );
}

/**
 * @description Kills the terminal of a closed tab, whichever backend holds it
 * @param {string} id - terminal id.
 * @returns {void}
 */
export function closeTerminal(id: string): void {
  for (const connection of connections.values()) connection.close(id);
}

/** Ends every stream and forgets the connections; for tests. */
export function resetTerminalConnections(): void {
  for (const connection of connections.values()) connection.stop();
  connections.clear();
}
