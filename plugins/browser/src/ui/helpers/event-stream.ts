/**
 * @module harness-browser/ui/helpers/event-stream
 * @description Reader of the server-sent events of the plugin.
 * @summary `EventSource` cannot send a header, so it cannot authenticate without putting the token
 * in the address. This reader is a plain request, like the ones of the commands.
 */

/** How to read a stream. */
export interface IEventStreamOptions {
  /** Bearer token; no header when it is absent or empty. */
  readonly token?: string;
  /** Aborting it leaves the stream. */
  readonly signal: AbortSignal;
  /** The server accepted the request. */
  onOpen?(): void;
  /** One event, with its data read as JSON. An event without valid JSON is skipped. */
  onEvent(name: string, data: unknown): void;
}

/** How a stream ended. */
export interface IEventStreamEnd {
  /** Status of a refused request; absent when the server did not answer or the stream dropped. */
  readonly status?: number;
}

/** The headers that authenticate a request. */
export function authorization(token: string | undefined): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {};
}

function dispatch(block: string, onEvent: IEventStreamOptions["onEvent"]): void {
  let name = "message";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) name = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    // A comment, such as the ping of the server, has no data.
    return;
  }
  onEvent(name, parsed);
}

/**
 * @description Read a stream of events until it ends.
 * @summary It never fails and never connects again by itself: the caller decides from the end.
 * @param {string} url - address of the stream.
 * @param {IEventStreamOptions} options - token, abort signal and handlers.
 * @returns {Promise<IEventStreamEnd>} how it ended, an abort included.
 * @function readEventStream
 */
export async function readEventStream(url: string, options: IEventStreamOptions): Promise<IEventStreamEnd> {
  const { signal, token } = options;
  try {
    const headers = { accept: "text/event-stream", ...authorization(token) };
    // PERSISTENT-CONNECTION: one, for a browser panel view or install feed, until its caller closes it.
    const response = await fetch(url, { headers, cache: "no-store", signal });
    if (!response.ok || response.body === null) return { status: response.status };
    options.onOpen?.();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let rest = "";
    for (let part = await reader.read(); !part.done && !signal.aborted; part = await reader.read()) {
      const blocks = (rest + decoder.decode(part.value, { stream: true })).replace(/\r\n/gu, "\n").split("\n\n");
      rest = blocks.pop() ?? "";
      for (const block of blocks) if (!signal.aborted) dispatch(block, options.onEvent);
    }
  } catch {
    // The server did not answer, the connection dropped, or the caller left.
  }
  return {};
}
