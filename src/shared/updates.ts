/**
 * @module harness/shared/updates
 * @description What the two sides of the updates entry agree on
 * @summary A screen asks to be told when one item changes; an update says that it changed and may
 * carry one piece of data given to `changed(data)`. The connection types, the path, the limits,
 * how an item is written in a topic, and how a piece is told from decaf's own context.
 */

import { CONNECTION_TYPE, CONNECTION_TYPES, type ConnectionType } from "@decaf-ts/harness-plugin-sdk/utils";

export { CONNECTION_TYPE, CONNECTION_TYPES, type ConnectionType };

/** Name of the page global that forces the connection type for the temporary address. */
export const HARNESS_CONNECTION_TYPE = "HARNESS_CONNECTION_TYPE";

/**
 * @description The type of connection a plugin uses
 * @param {ConnectionType} [declared] - the one the plugin declares.
 * @param {unknown} [stored] - the stored setting; nothing when it could not be read.
 * @param {unknown} [forced] - a page rule that wins over both; ignored when it is not a known type.
 * @return {ConnectionType} the forced one when valid, else the declared one, else the stored one, else SSE.
 */
export function connectionType(
  declared: ConnectionType | undefined,
  stored?: unknown,
  forced?: unknown
): ConnectionType {
  return (
    CONNECTION_TYPES.find((type) => type === forced) ??
    declared ??
    CONNECTION_TYPES.find((type) => type === stored) ??
    CONNECTION_TYPE.SSE
  );
}

/**
 * @description The key of the connection a plugin observes through
 * @param {ConnectionType} type - its type.
 * @param {string} plugin - its id.
 * @param {boolean} [own] - whether no other plugin may use it.
 * @return {string} the type when it shares, `<type>:<plugin>` when it is its own.
 */
export function connectionKey(type: ConnectionType, plugin: string, own?: boolean): string {
  return own ? `${type}:${plugin}` : type;
}

/** Path of the updates entry, the same for every type. */
export const UPDATES_PATH = "/updates";

/** The only operation an update names. */
export const UPDATE_EVENT = "update";

/** Update item of one workflow run; the item is the run id. */
export const WORKFLOW_RUN_UPDATES = "WorkflowRun";

/** Update item of one agentic run; the item is the run id. */
export const AGENTIC_RUN_UPDATES = "AgenticRun";

/** Update item of the board; the item is always `all`. A page reads its own filter again. */
export const BOARD_UPDATES = "Board";

/** Update item of the agents of a workspace; the item is the workspace id. */
export const AGENT_CONVERSATION_UPDATES = "AgentConversations";

/** Update item of the checks of a workspace; the item is the workspace id. */
export const WORKSPACE_CHECKS_UPDATES = "WorkspaceChecks";

/** Update item of the projects list; the item is always `all`. A page reads the projects again. */
export const PROJECT_UPDATES = "Project";

/** Update item of the workflow triggers; the item is always `all`. A page reads the triggers again. */
export const WORKFLOWS_UPDATES = "Workflows";

/** Update item of the budgets; the item is always `all`. A page reads the budgets again. */
export const BUDGET_UPDATES = "Budget";

/**
 * @description Limits of the updates entry
 * @summary `retryMinMs` doubles up to `retryMaxMs` between two connections of a page.
 * `hiddenMs` is how long a hidden SSE page waits before it closes its stream. `stalledMs` is how
 * long a WebSocket page may take nothing before it is dropped. `sendingGraceMs` is how long bytes
 * written since the page's last sign of life keep a page without a pong alive, so a slow link
 * with a large message in flight is not taken for a dead page.
 * @const UPDATES_LIMITS
 * @category Shared
 */
export const UPDATES_LIMITS = {
  topics: 256,
  messageBytes: 1024 * 1024,
  helloMs: 5_000,
  heartbeatMs: 15_000,
  behindBytes: 1024 * 1024,
  retryMinMs: 1_000,
  retryMaxMs: 10_000,
  hiddenMs: 250,
  stalledMs: 10_000,
  sendingGraceMs: 120_000,
} as const;

/** Close codes of the updates WebSocket. */
export const UPDATES_CODE = {
  stopping: 1001,
  badMessage: 1008,
  token: 4401,
  session: 4402,
} as const;

/**
 * @description One kind of item a page may listen to, registered in the server
 * @summary `id` is the text the page gave to the item, as its screen wrote it.
 * @interface UpdateSource
 * @category Shared
 */
export interface UpdateSource {
  /** Name of what is listened to; letters, digits and `_`. */
  readonly name: string;
  /**
   * Refuses an item the caller may not listen to.
   * @param {string} id - the item.
   * @returns {Promise<void>} resolves when accepted, rejects when refused.
   */
  check(id: string): Promise<void>;
  /**
   * Starts telling the changes of one item. Called once for all the pages that listen to it.
   * @param {string} id - the item.
   * @param {function(unknown=): Promise<void>} changed - to call when the item changed; with a
   * piece of data each page receives, or with none to say "read the present state". The promise
   * ends when the pages took it, or were dropped; by SSE it ends at once.
   * @returns {Promise<function(): void>} how to stop.
   */
  open(id: string, changed: (data?: unknown) => Promise<void>): Promise<() => void>;
}

/** What a plugin sees of the `harness-update-sources` service. */
export interface UpdateSourceRegistry {
  /**
   * @param {UpdateSource} source - the source.
   * @returns {function(): void} takes the source back and ends every item of it.
   */
  register(source: UpdateSource): () => void;
}

/**
 * @description What an item asks of the updates entry when it is followed
 * @summary `hidden: true` keeps the item observed on the SSE connection while the page is
 * hidden, since it holds one of the six; every other item rests and comes back when the page
 * is seen. By WebSocket the page is followed the same way hidden or visible. `lost` is called
 * when the connection of the item falls, and when no first `changed()` came in
 * `UPDATES_LIMITS.helloMs`, which is also how a refused item and a Node that takes no WebSocket
 * are noticed; the item stays asked and follows again when the connection returns.
 * @interface UpdateOptions
 * @category Shared
 */
export interface UpdateOptions {
  readonly hidden?: boolean;
  readonly lost?: () => void;
}

/** What a screen can ask of the updates entry when it follows an item. */
export interface SourceUpdates {
  /**
   * @param {string} name - what is listened to.
   * @param {string} id - the item.
   * @param {function(unknown=): void} changed - called once when the item opened, again when its source left or restarted, and for each piece.
   * @param {UpdateOptions} [options] - the options of the item.
   * @returns {function(): void} stops following the item.
   */
  observe(name: string, id: string, changed: (data?: unknown) => void, options?: UpdateOptions): () => void;
}

/** What a screen does when the item of a source opens, restarts or carries a piece. */
export interface SourceItemHandlers {
  /** The first `changed()`: the source opened the item. */
  onOpen(): void;
  /** Another `changed()`: the source left or restarted; close and connect again. */
  onRestart(): void;
  /** A piece carried by an update. */
  onPiece(piece: unknown): void;
  /** The connection of the item was lost. */
  onLost?(): void;
}

/**
 * @description Follows one item and tells its first open from a source restart
 * @summary The first `changed()` means the item opened; a later `changed()` means its source left
 * or restarted, so the stream ends and connects again. A piece may arrive before the first
 * `changed()` and is still delivered. The terminal stream and the live-image feed both use it.
 * @param {SourceUpdates} updates - the updates entry of the plugin's injector.
 * @param {string} name - what is listened to.
 * @param {string} id - the item id.
 * @param {SourceItemHandlers} handlers - what to do for each event.
 * @returns {function(): void} stops following the item.
 * @function observeSourceItem
 * @category Shared
 */
export function observeSourceItem(
  updates: SourceUpdates,
  name: string,
  id: string,
  handlers: SourceItemHandlers
): () => void {
  let started = false;
  return updates.observe(
    name,
    id,
    (piece) => {
      if (piece === undefined) {
        if (started) {
          handlers.onRestart();
          return;
        }
        started = true;
        handlers.onOpen();
        return;
      }
      handlers.onPiece(piece);
    },
    handlers.onLost ? { lost: handlers.onLost } : undefined
  );
}

/** One item of a topic; `id` is still encoded. */
export interface UpdateItem {
  readonly name: string;
  readonly id: string;
}

/**
 * @description An item id as written in a topic
 * @summary A topic is split on `.` and reads `*` as any value, so neither may stay in the id.
 * @param {string} id - the item.
 * @return {string} the encoded id.
 */
export function encodeUpdateId(id: string): string {
  return encodeURIComponent(id).replace(/\./g, "%2E").replace(/\*/g, "%2A");
}

/**
 * @description The text a topic id stands for
 * @param {string} id - the encoded id.
 * @return {string} the item.
 * @throws {URIError} for text that {@link encodeUpdateId} did not write.
 */
export function decodeUpdateId(id: string): string {
  return decodeURIComponent(id);
}

/**
 * @description The topic of one item, before decaf's dispatcher adds its last `.*`
 * @param {string} name - what is listened to.
 * @param {string} id - the item.
 * @return {string} `<name>.*.<encoded id>`.
 */
export function updateTopic(name: string, id: string): string {
  return `${name}.*.${encodeUpdateId(id)}`;
}

const TOPIC = /^([A-Za-z]\w*)\.\*\.([^.*]+)(?:\.\*)?$/;

/**
 * @description Reads a topic
 * @param {unknown} topic - `<name>.*.<encoded id>`, with or without the last `.*`.
 * @return {UpdateItem|undefined} the item, or nothing for any other text.
 */
export function parseUpdateTopic(topic: unknown): UpdateItem | undefined {
  const match = typeof topic === "string" ? TOPIC.exec(topic) : null;
  return match ? { name: match[1], id: match[2] } : undefined;
}

/**
 * @description The piece of data an update carried, taken out of what decaf handed over
 * @summary On the wire a piece always travels inside `{ data }`, before decaf's context. For
 * `changed()` alone decaf puts its own context in the fourth place: by SSE that is written as
 * `{}`, and in the page it may be the context object itself. So a piece is only a plain object
 * with its own key `data`; anything else means the update carried none.
 * @param {unknown} value - the fourth argument decaf gave the observer.
 * @return {unknown} the piece, or `undefined` when the update carried none.
 */
export function updatePiece(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return undefined;
  if (!Object.prototype.hasOwnProperty.call(value, "data")) return undefined;
  return (value as { data?: unknown }).data;
}

/**
 * @description Items a page keeps in memory and reads without asking the server again
 * @summary Only the items below may be held; conversation, files, git, terminal and secrets are never held.
 * @const READ_ITEM
 * @category Shared
 */
export const READ_ITEM = {
  /** General settings (`GET /general-settings`). */
  GeneralSettings: "GeneralSettings",
  /** Workspace settings (`GET /workspace-settings`). */
  WorkspaceSettings: "WorkspaceSettings",
  /** Default provider and model (`GET /providers/default`). */
  ProviderDefault: "ProviderDefault",
  /** Installed plugin statuses (`GET /plugins`). */
  Plugins: "Plugins",
  /** CLIs of this computer and their status (`GET /cli`, `GET /cli/:id`). */
  Cli: "Cli",
  /** Applications discovered on this computer (`GET /open-in-app/apps`). */
  OpenInApp: "OpenInApp",
} as const;

/** One of the items of {@link READ_ITEM}. */
export type ReadItem = (typeof READ_ITEM)[keyof typeof READ_ITEM];

/**
 * @description The in-memory read contract of the page
 * @summary A held key answers with a copy and no request; reads in flight of one key share one
 * request; a failed or dropped read is not kept. `drop` forgets every key of an item, including a
 * read in flight, whose answer still reaches its callers but is not held.
 * @interface HarnessReads
 * @category Shared
 */
export interface HarnessReads {
  /**
   * @param {string} name - item name, one of {@link READ_ITEM}.
   * @param {string} key - the route or value read within the item.
   * @param {function(): Promise<T>} load - runs the request when nothing is held and none is in flight.
   * @return {Promise<T>} a copy of the value for each caller; rejects when the read fails.
   */
  read<T>(name: string, key: string, load: () => Promise<T>): Promise<T>;
  /**
   * Forgets every key held or in flight for one item.
   * @param {string} name - item name, one of {@link READ_ITEM}.
   * @return {void}
   */
  drop(name: string): void;
}
