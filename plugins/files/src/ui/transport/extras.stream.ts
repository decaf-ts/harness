/**
 * @module harness-files/ui/transport/extras.stream
 * @description The install job of the optional files extras, as a live stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import {
  DcfHarnessLiveService,
  DcfHarnessLiveStream,
  liveStreamError,
  type LiveSink,
} from "@decaf-ts/harness-core/ui/shell";
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { FilesExtraJob } from "../../shared/extras";

/**
 * @description The install job of the optional files extras (`files.extras`)
 * @summary The first item is the present state, then every change; the same events as
 * `GET /files/extras/events`.
 * @class DcfHarnessFilesExtrasStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessFilesExtrasStream extends DcfHarnessLiveStream<void, FilesExtraJob> {
  protected readonly name = "files.extras";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's extras event stream, with the bearer token. */
  protected openSse(_: void, sink: LiveSink<FilesExtraJob>, signal: AbortSignal): void {
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/files/extras/events`;
    const token = this.token?.();
    // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
    void readSseStream(url, {
      signal,
      headers: {
        Accept: "text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      onOpen: () => sink.opened?.(false),
      onFrame: (frame) => {
        if (frame.event === "extra") sink.item(frame.data as unknown as FilesExtraJob, { event: "extra" });
      },
      onError: (error) => sink.ended?.(liveStreamError(error)),
      onClose: () => {
        if (!signal.aborted) sink.ended?.();
      },
    });
  }
}
