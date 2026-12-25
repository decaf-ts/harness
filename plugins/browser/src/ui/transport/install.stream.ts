/**
 * @module harness-browser/ui/transport/install.stream
 * @description The progress of the browser installation, as a stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import { DcfHarnessLiveService, DcfHarnessLiveStream, type LiveSink } from "@decaf-ts/harness-core/ui/shell";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { IBrowserInstallEvent } from "../../shared/protocol.js";
import { readEventStream } from "../helpers/event-stream.js";

/**
 * @description Progress of the browser installation (`browser.install`)
 * @summary The first item is the present state, then every change; the same events as
 * `GET /browser/chrome/install`.
 * @class DcfHarnessBrowserInstallStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessBrowserInstallStream extends DcfHarnessLiveStream<void, IBrowserInstallEvent> {
  protected readonly name = "browser.install";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's install event reader, with the bearer token. */
  protected openSse(_: void, sink: LiveSink<IBrowserInstallEvent>, signal: AbortSignal): void {
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/browser/chrome/install`;
    // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
    void readEventStream(url, {
      token: this.token?.(),
      signal,
      onOpen: () => sink.opened?.(false),
      onEvent: (name, data) => {
        if (name === "install" && data !== null && typeof data === "object") {
          sink.item(data as unknown as IBrowserInstallEvent, { event: "install" });
        }
      },
    }).then(({ status }) => {
      if (signal.aborted) return;
      if (status === undefined) sink.ended?.();
      else
        sink.ended?.(
          new HarnessError(`The browser install was refused with status ${status}`, "BrowserInstallStreamError", status)
        );
    });
  }
}
