import type { IncomingMessage, ServerResponse } from "node:http";
import { constants } from "node:os";
import { endCommands } from "../core/tools/processTree";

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

/**
 * @description Time, in milliseconds, in which a repeated signal is the same one
 * @summary `npm start` gives the server one Ctrl-C several times: the terminal signals the whole
 * group, and each parent passes it on.
 * @const SIGNAL_REPEAT_MS
 * @category Server
 */
export const SIGNAL_REPEAT_MS = 500;

/**
 * @description Close the server on SIGINT, SIGTERM or SIGHUP, and end the process
 * @summary The first signal closes the server, which stops the running turns first, and ends every
 * command, also the ones left in the background. A later one ends the process at once; its `exit` event ends the
 * commands. Every host that starts a server uses it.
 * @param {Object} server - what has to be closed.
 * @param {function(string): void} [say] - told what happens, one line at a time.
 * @return {Promise<void>} resolves when the server closed, just before the process ends.
 * @function closeOnSignal
 * @category Server
 */
export function closeOnSignal(
  server: { close(): Promise<void> },
  say: (line: string) => void = () => undefined
): Promise<void> {
  return new Promise<void>((resolve) => {
    let first: number | undefined;
    const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
      if (first !== undefined) {
        if (Date.now() - first < SIGNAL_REPEAT_MS) return;
        process.exit(128 + constants.signals[signal]);
      }
      first = Date.now();
      say(`received ${signal}, shutting down`);
      let code = 0;
      // The close stops the turns first, so their tools answer that they were stopped.
      const closed = server.close();
      const ended = endCommands().catch(() => undefined);
      try {
        await closed;
        say("stopped");
      } catch (error: unknown) {
        code = 1;
        say(`could not close: ${error instanceof Error ? error.message : String(error)}`);
      }
      await ended;
      resolve();
      process.exit(code);
    };
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
      process.on(signal, () => void shutdown(signal));
    }
  });
}
