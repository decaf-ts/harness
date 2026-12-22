/**
 * @module harness-browser/ui/transport/browser-install-feed
 * @description Transport of the in-app browser install: injection token and HTTP/SSE client.
 */
import { InjectionToken } from "@angular/core";
import { BROWSER_CHROME_INSTALL_PATH } from "../../shared/constants.js";
import type { IBrowserInstallEvent, IBrowserInstallFeed, IBrowserInstallFeedHandlers } from "../../shared/protocol.js";

/** Options of {@link createHttpBrowserInstallFeed}. */
export interface IBrowserInstallFeedOptions {
  /** Base URL of the harness server (empty string for the current origin). */
  readonly baseUrl?: string;
  /** Optional bearer token of the REST requests. */
  readonly token?: string;
}

/** Creates the feed of one install component. */
export type BrowserInstallFeedFactory = (options: IBrowserInstallFeedOptions) => IBrowserInstallFeed;

/**
 * @description Create the HTTP/SSE feed of the browser install.
 * @summary `start` sends one `POST /browser/chrome/install` and then follows the job through
 * `GET /browser/chrome/install`. The stream sends the current state first, so a connection that
 * drops and comes back misses nothing. It is closed by the caller once the job has ended.
 * @param {IBrowserInstallFeedOptions} [options] - server address and token.
 * @returns {IBrowserInstallFeed} feed instance.
 * @function createHttpBrowserInstallFeed
 */
export function createHttpBrowserInstallFeed(options: IBrowserInstallFeedOptions = {}): IBrowserInstallFeed {
  const url = `${(options.baseUrl ?? "").replace(/\/$/u, "")}${BROWSER_CHROME_INSTALL_PATH}`;
  const headers: Record<string, string> = options.token ? { authorization: `Bearer ${options.token}` } : {};
  let source: EventSource | undefined;
  /** Changes with every start and close: what an older one still receives is ignored. */
  let run = 0;
  let current: IBrowserInstallFeedHandlers | undefined;

  const close = (): void => {
    run += 1;
    source?.close();
    source = undefined;
  };

  const follow = (handlers: IBrowserInstallFeedHandlers): void => {
    const stream = new EventSource(url);
    source = stream;
    stream.addEventListener("install", (message: MessageEvent) => {
      if (source === stream) handlers.onEvent(JSON.parse(String(message.data)) as IBrowserInstallEvent);
    });
    stream.onerror = (): void => {
      // While it is not closed the browser is already connecting again.
      if (source === stream && stream.readyState === EventSource.CLOSED) handlers.onError?.("The connection was lost");
    };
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
