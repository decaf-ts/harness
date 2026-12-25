/**
 * @module harness-browser/ui/transport/view.stream
 * @description The live events of a browser view, as a stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import { DcfHarnessLiveService, DcfHarnessLiveStream, type LiveSink } from "@decaf-ts/harness-core/ui/shell";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { BrowserServerEvent, IBrowserCloseEvent } from "../../shared/protocol.js";
import { readEventStream } from "../helpers/event-stream.js";

/** Event carried by the view stream: a view event or the close that ends it. */
export type BrowserViewEvent = BrowserServerEvent | IBrowserCloseEvent;

/**
 * @description Events of one browser view (`browser.view`)
 * @summary The same events as `GET /browser/view/:viewId/stream`; the panel opens the page by HTTP
 * and the first events are its present state, then every frame and tab change.
 * @class DcfHarnessBrowserViewStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessBrowserViewStream extends DcfHarnessLiveStream<
  { viewId: string; sessionId?: string },
  BrowserViewEvent
> {
  protected readonly name = "browser.view";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's view event reader, with the bearer token. */
  protected openSse(
    { viewId, sessionId }: { viewId: string; sessionId?: string },
    sink: LiveSink<BrowserViewEvent>,
    signal: AbortSignal
  ): void {
    const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/browser/view/${encodeURIComponent(viewId)}/stream${query}`;
    // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
    void readEventStream(url, {
      token: this.token?.(),
      signal,
      onOpen: () => sink.opened?.(false),
      onEvent: (name, data) => {
        if (data === null || typeof data !== "object") return;
        sink.item(data as unknown as BrowserViewEvent, { event: name });
      },
    }).then(({ status }) => {
      if (signal.aborted) return;
      if (status === undefined) sink.ended?.();
      else
        sink.ended?.(
          new HarnessError(`The browser view was refused with status ${status}`, "BrowserViewStreamError", status)
        );
    });
  }
}
