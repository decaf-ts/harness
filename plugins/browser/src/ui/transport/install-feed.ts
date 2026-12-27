/**
 * @module harness-browser/ui/transport/install-feed
 * @description Transport of the in-app browser install: injection token and HTTP/updates client.
 */
import { InjectionToken } from "@angular/core";
import type { HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import {
  BROWSER_CHROME_INSTALL_PATH,
  BROWSER_INSTALL_UPDATES,
  BROWSER_RECONNECT_DELAYS_MS,
} from "../../shared/constants.js";
import type { IBrowserInstallEvent, IBrowserInstallFeed, IBrowserInstallFeedHandlers } from "../../shared/protocol.js";
import { authorization } from "./feed.js";

/** Options of {@link createHttpBrowserInstallFeed}. */
export interface IBrowserInstallFeedOptions {
  /** Base URL of the harness server (empty string for the current origin). */
  readonly baseUrl?: string;
  /** Optional bearer token of the requests, sent as a header. */
  readonly token?: string;
  /** The updates entry of the plugin's injector, carrying the `BrowserInstall` item. */
  readonly updates: HarnessUpdates;
}

/** Creates the feed of one install component. */
export type BrowserInstallFeedFactory = (options: IBrowserInstallFeedOptions) => IBrowserInstallFeed;

/**
 * @description Create the feed of the browser install
 * @summary `start` sends one `POST /browser/chrome/install` and then follows the `BrowserInstall`
 * item `all`. Each `changed()` reads the present state by `GET /browser/chrome/install`, and a
 * piece that arrives meanwhile wins over a read on its way, as the jobs of the screens of step 2.
 * A read that fails is ignored when a newer piece came after it; otherwise it is tried again with
 * the reconnect delays until one succeeds or they run out, while a 4xx refusal ends at once. The
 * first piece is the present state, so a connection that drops and comes back misses nothing.
 * It connects again with the delays of the panel on `lost`, and reports an error when the server
 * refuses the route or the read, or does not come back. The caller closes it once the job has
 * ended.
 * @param {IBrowserInstallFeedOptions} options - server address, token and updates entry.
 * @returns {IBrowserInstallFeed} feed instance.
 * @function createHttpBrowserInstallFeed
 */
export function createHttpBrowserInstallFeed(options: IBrowserInstallFeedOptions): IBrowserInstallFeed {
  const url = `${(options.baseUrl ?? "").replace(/\/$/u, "")}${BROWSER_CHROME_INSTALL_PATH}`;
  const headers = authorization(options.token);
  /** Stops following the item. */
  let stop: (() => void) | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let readRetry: ReturnType<typeof setTimeout> | undefined;
  /** Changes with every start and close: what an older one still receives is ignored. */
  let run = 0;
  let current: IBrowserInstallFeedHandlers | undefined;

  const close = (): void => {
    run += 1;
    clearTimeout(retry);
    clearTimeout(readRetry);
    readRetry = undefined;
    stop?.();
    stop = undefined;
  };

  const follow = (handlers: IBrowserInstallFeedHandlers, attempt = 0): void => {
    let tries = attempt;
    // A piece wins over a read on its way.
    let version = 0;
    stop?.();
    clearTimeout(readRetry);
    readRetry = undefined;
    const expectedRun = run;
    const read = (handlers: IBrowserInstallFeedHandlers, failures = 0): void => {
      const current = ++version;
      const again = (message: string): void => {
        if (expectedRun !== run || version !== current) return;
        const delay = BROWSER_RECONNECT_DELAYS_MS[failures];
        if (delay === undefined) {
          handlers.onError?.(message);
          return;
        }
        readRetry = setTimeout(() => {
          readRetry = undefined;
          if (expectedRun !== run || version !== current) return;
          read(handlers, failures + 1);
        }, delay);
      };
      void fetch(url, { headers })
        .then(async (response) => {
          if (expectedRun !== run || version !== current) return;
          if (!response.ok) {
            // A refused route or token ends the screen; a server that cannot answer now is asked again.
            if (response.status >= 400 && response.status <= 499) {
              handlers.onError?.(`The server answered ${response.status}`);
              return;
            }
            again(`The server answered ${response.status}`);
            return;
          }
          const event = (await response.json()) as IBrowserInstallEvent;
          if (expectedRun !== run || version !== current) return;
          handlers.onEvent(event);
        })
        .catch(() => again("The server did not answer"));
    };
    stop = options.updates.observe(
      BROWSER_INSTALL_UPDATES,
      "all",
      (piece) => {
        if (piece !== undefined) {
          tries = 0;
          version += 1;
          clearTimeout(readRetry);
          readRetry = undefined;
          handlers.onEvent(piece as IBrowserInstallEvent);
          return;
        }
        // No piece: read the present state by the route; a piece that arrives meanwhile is kept.
        read(handlers);
      },
      {
        lost: () => {
          stop?.();
          stop = undefined;
          clearTimeout(readRetry);
          readRetry = undefined;
          const delay = BROWSER_RECONNECT_DELAYS_MS[tries];
          if (delay === undefined) handlers.onError?.("The connection was lost");
          else retry = setTimeout(() => follow(handlers, tries + 1), delay);
        },
      }
    );
  };

  return {
    start(handlers): void {
      close();
      current = handlers;
      const started = run;
      fetch(url, { method: "POST", headers })
        .then(async (response) => {
          const event = (await response.json()) as Partial<IBrowserInstallEvent>;
          if (started !== run) return;
          if (response.ok) follow(handlers);
          else if (event.code === undefined) handlers.onError?.(`The server answered ${response.status}`);
          else handlers.onEvent({ ...event, t: "install", state: "failed" });
        })
        .catch(() => {
          if (started === run) handlers.onError?.("The server did not answer");
        });
    },
    cancel(): void {
      const started = run;
      fetch(url, { method: "DELETE", headers })
        .then((response) => {
          if (!response.ok && started === run) current?.onError?.(`The server answered ${response.status}`);
        })
        .catch(() => {
          if (started === run) current?.onError?.("The server did not answer");
        });
    },
    close,
  };
}

/**
 * @description Factory of the install feed; an application or a spec provides another transport.
 * @const BROWSER_INSTALL_FEED
 */
export const BROWSER_INSTALL_FEED = new InjectionToken<BrowserInstallFeedFactory>("BROWSER_INSTALL_FEED", {
  providedIn: "root",
  factory: () => createHttpBrowserInstallFeed,
});
