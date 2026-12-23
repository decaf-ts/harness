import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * @description Longest wait, in milliseconds, for connections still open after
 * the event streams ended, before `HarnessServer.close()` drops them
 * @const CLOSE_GRACE_MS
 * @category Server
 */
export const CLOSE_GRACE_MS = 5_000;

/**
 * @description Ends the open event streams so the server can close
 * @summary An event stream never finishes on its own, so `httpServer.close()`
 * would wait for it forever. `middleware` remembers the open responses;
 * `drain()` ends every `text/event-stream` one, whoever wrote it (core or
 * plugin), and answers later requests with `503` so a client that reconnects
 * during the shutdown does not open a new stream.
 * @return {Object} the express `middleware` and `drain()`.
 * @function createStreamDrain
 * @category Server
 */
export function createStreamDrain(): {
  middleware: (
    request: IncomingMessage,
    response: ServerResponse,
    next: (error?: unknown) => void
  ) => void;
  drain: () => void;
} {
  const open = new Set<ServerResponse>();
  let draining = false;
  return {
    middleware(_request, response, next) {
      if (draining) {
        response.writeHead(503, { Connection: "close", "Retry-After": "1" });
        response.end();
        return;
      }
      open.add(response);
      response.once("close", () => open.delete(response));
      next();
    },
    drain() {
      draining = true;
      for (const response of open) {
        // The header block as sent: `getHeader` misses what was given to `writeHead`.
        const sent = String((response as { _header?: unknown })._header ?? "");
        if (!/content-type:\s*text\/event-stream/i.test(sent)) continue;
        // The writer may still push a frame before it sees the request close.
        response.on("error", () => undefined);
        const socket = response.socket;
        response.end(() => socket?.destroy());
      }
    },
  };
}
