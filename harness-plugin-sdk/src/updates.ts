/**
 * @module harness-plugin-sdk/updates
 * @description What a plugin needs on the server beside its update sources
 * @summary Whether this Node can filter WebSocket upgrades, and a sender that paces an async
 * `changed(data)` by how much waits for the pages. Published as
 * `@decaf-ts/harness-plugin-sdk/backend`.
 */
import { createServer, type Server } from "node:http";

/** Node range that filters WebSocket upgrades (`shouldUpgradeCallback`). */
export const WEBSOCKET_NODE_RANGE = "^22.21.0 || >=24.9.0";

/** Bytes of pieces that may wait for the pages before a paced sender says it is full. */
export const PACED_SENDER_WAITING_BYTES = 256 * 1024;

/**
 * @description Whether this Node's HTTP server filters WebSocket upgrades
 * @summary Asked by the presence of `shouldUpgradeCallback` in `http.createServer()`, never by
 * reading the version. On a Node without it attaching a door would answer every upgrade (h2c) with
 * 404, so a WebSocket of the terminal or of the live image cannot work there.
 * @param {Server} [server] - the server to ask; a fresh `http.createServer()` by default.
 * @return {string|undefined} nothing when it takes a WebSocket, else a reason naming the present
 * Node version and {@link WEBSOCKET_NODE_RANGE}.
 */
export function websocketSupport(server: Server = createServer()): string | undefined {
  const carrier = server as Server & { shouldUpgradeCallback?: unknown };
  if (typeof carrier.shouldUpgradeCallback === "function") return undefined;
  return (
    `Node ${process.version} cannot filter WebSocket upgrades; ` +
    `the terminal and the live image need Node ${WEBSOCKET_NODE_RANGE}`
  );
}

/**
 * @description Sends pieces to the updates entry without keeping a queue of its own
 * @summary Built over `changed(data)`: each `send(event)` calls `changed(event)` and counts how many
 * bytes have a promise still waiting for the pages. It answers `false` while more than `limit` bytes
 * wait; once the waiting bytes fall back to the limit, each `onDrain` listener is told so the caller
 * may go on. The sender keeps nothing: the caller's own pending list is the only queue.
 * @interface PacedSender
 * @template E - what one piece carries.
 * @category Plugins
 * @memberOf module:harness-plugin-sdk/updates
 */
export interface PacedSender<E> {
  /**
   * @param {E} event - the piece to send.
   * @return {boolean} `false` while more than the limit waits for its promise.
   */
  send(event: E): boolean;
  /**
   * @param {function(): void} listener - called when the sender may go on; returns its disposer.
   * @return {function(): void} removes the listener.
   */
  onDrain(listener: () => void): () => void;
}

/**
 * @description A paced sender over the `changed(data)` of an update source
 * @param {function(unknown=): Promise<void>} changed - publishes one piece; its promise ends when the
 * pages took it or were dropped.
 * @param {number} [limit] - bytes that may wait before `send` answers `false`.
 * @return {PacedSender} the sender.
 * @function pacedSender
 * @memberOf module:harness-plugin-sdk/updates
 */
export function pacedSender<E>(
  changed: (data?: unknown) => Promise<void>,
  limit: number = PACED_SENDER_WAITING_BYTES
): PacedSender<E> {
  let waiting = 0;
  let blocked = false;
  const drains = new Set<() => void>();
  return {
    send(event: E): boolean {
      const bytes = Buffer.byteLength(JSON.stringify(event) ?? "", "utf8");
      waiting += bytes;
      if (waiting > limit) blocked = true;
      const settle = (): void => {
        waiting = Math.max(0, waiting - bytes);
        if (blocked && waiting <= limit) {
          blocked = false;
          for (const listener of [...drains]) listener();
        }
      };
      void Promise.resolve()
        .then(() => changed(event))
        .then(settle, settle);
      return !blocked;
    },
    onDrain(listener: () => void): () => void {
      drains.add(listener);
      return () => {
        drains.delete(listener);
      };
    },
  };
}
