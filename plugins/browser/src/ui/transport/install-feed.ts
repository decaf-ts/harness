/**
 * @module harness-browser/ui/transport/install-feed
 * @description Transport of the in-app browser install: injection token and HTTP/SSE client.
 */
import { InjectionToken } from "@angular/core";
import { BROWSER_CHROME_INSTALL_PATH, BROWSER_RECONNECT_DELAYS_MS } from "../../shared/constants.js";
import type { IBrowserInstallEvent, IBrowserInstallFeed, IBrowserInstallFeedHandlers } from "../../shared/protocol.js";
import { authorization, readEventStream } from "../helpers/event-stream.js";

/** Options of {@link createHttpBrowserInstallFeed}. */
export interface IBrowserInstallFeedOptions {
  /** Base URL of the harness server (empty string for the current origin). */
  readonly baseUrl?: string;
  /** Optional bearer token of the requests and of the stream, sent as a header. */
  readonly token?: string;
}

/** Creates the feed of one install component. */
export type BrowserInstallFeedFactory = (options: IBrowserInstallFeedOptions) => IBrowserInstallFeed;

/**
 * @description Create the HTTP/SSE feed of the browser install.
 * @summary `start` sends one `POST /browser/chrome/install` and then follows the job through
 * `GET /browser/chrome/install`. The stream sends the current state first, so a connection that
 * drops and comes back misses nothing. It connects again with the delays of the panel, and reports
 * an error when the server refuses the stream or does not come back. The caller closes it once the
 * job has ended.
 * @param {IBrowserInstallFeedOptions} [options] - server address and token.
 * @returns {IBrowserInstallFeed} feed instance.
 * @function createHttpBrowserInstallFeed
 */
export function createHttpBrowserInstallFeed(options: IBrowserInstallFeedOptions = {}): IBrowserInstallFeed {
  const url = `${(options.baseUrl ?? "").replace(/\/$/u, "")}${BROWSER_CHROME_INSTALL_PATH}`;
  const headers = authorization(options.token);
  /** Leaves the stream being read. */
  let reading: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  /** Changes with every start and close: what an older one still receives is ignored. */
  let run = 0;
  let current: IBrowserInstallFeedHandlers | undefined;

  const close = (): void => {
    run += 1;
    clearTimeout(retry);
    reading?.abort();
    reading = undefined;
  };

  const follow = (handlers: IBrowserInstallFeedHandlers, attempt = 0): void => {
    const { signal } = (reading = new AbortController());
    let tries = attempt;
        // PERSISTENT-CONNECTION: one, for the install progress, until the dialog closes or the install ends.
    void readEventStream(url, {
      token: options.token,
      signal,
      onEvent: (name, data) => {
        tries = 0;
        if (name === "install") handlers.onEvent(data as IBrowserInstallEvent);
      },
    }).then(({ status }) => {
      if (signal.aborted) return;
      const delay = BROWSER_RECONNECT_DELAYS_MS[tries];
      if (status !== undefined || delay === undefined) handlers.onError?.("The connection was lost");
      else retry = setTimeout(() => follow(handlers, tries + 1), delay);
    });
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
