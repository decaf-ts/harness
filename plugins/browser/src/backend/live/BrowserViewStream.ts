import { Service } from "@decaf-ts/core";
import { LiveStream, requiredText, type LiveLink } from "@decaf-ts/harness-plugin-sdk/backend";
import type { BrowserServerEvent, IBrowserCloseEvent } from "../../shared/protocol.js";
import type { IBrowserViewSink, IBrowserViewSource } from "../../shared/view-source.js";
import { BrowserError } from "../../shared/errors.js";

/** Event carried by the view stream: a view event or the close that ends it. */
export type BrowserViewEvent = BrowserServerEvent | IBrowserCloseEvent;

/** Longest view id, which is a path segment chosen by the panel. */
const MAX_VIEW_ID = 128;

/**
 * @description The live events of one browser view (`browser.view`)
 * @summary The same events as `GET /browser/view/:viewId/stream`. The panel opens the view by HTTP
 * as today; the first events are its present state, then every frame and tab change.
 * @class BrowserViewStream
 * @category Plugins
 * @memberOf module:harness-browser
 */
export class BrowserViewStream extends LiveStream<
  { viewId: string; sessionId?: string },
  BrowserViewEvent
> {
  readonly name = "browser.view";
  override readonly description = "Live view of the browser page shown in the panel.";

  params(raw: unknown): { viewId: string; sessionId?: string } {
    const viewId = requiredText(raw, "viewId");
    if (viewId.length > MAX_VIEW_ID) {
      throw new BrowserError("The browser view does not exist", "BrowserNotFoundError", 410);
    }
    const sessionId = (raw as { sessionId?: unknown } | undefined)?.sessionId;
    return {
      viewId,
      ...(typeof sessionId === "string" && sessionId.length > 0 ? { sessionId } : {}),
    };
  }

  connect(
    { viewId, sessionId }: { viewId: string; sessionId?: string },
    link: LiveLink<BrowserViewEvent>,
    ...args: unknown[]
  ): () => void {
    const views = Service.get("harness-browser-views") as unknown as IBrowserViewSource;
    const sink: IBrowserViewSink = {
      send: (event) => link.send(event, { event: event.t }),
      close: (event) => {
        link.send(event, { event: event.t });
        link.end();
      },
      onDrain: (listener) => link.onDrain(listener),
    };
    views.attach(
      viewId,
      sink,
      {
        ...(sessionId ? { sessionId } : {}),
        ...(link.localPort === undefined ? {} : { harnessPort: link.localPort }),
      },
      ...args
    );
    return () => views.detach(viewId, sink, ...args);
  }
}
