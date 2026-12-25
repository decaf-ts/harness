/**
 * @module harness-client/transport/recovery.stream
 * @description The recovery views of the session auto-resume plugin, as a live stream of the tab.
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
import type { SessionAutoResumeView } from "@harness/ui";

/**
 * @description Recovery views of this run (`recovery`)
 * @summary Every item is a whole view; the card reads the view when the stream opens and then
 * replaces it with each item. The same frames as `GET /session-auto-resume/stream`.
 * @class DcfHarnessRecoveryStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessRecoveryStream extends DcfHarnessLiveStream<void, SessionAutoResumeView> {
  protected readonly name = "recovery";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's recovery view reader, with the bearer token. */
  protected openSse(_: void, sink: LiveSink<SessionAutoResumeView>, signal: AbortSignal): void {
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/session-auto-resume/stream`;
    const token = this.token?.();
    // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
    void readSseStream(url, {
      signal,
      headers: {
        Accept: "text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      onOpen: () => sink.opened?.(false),
      onFrame: (frame) => sink.item(frame.data as unknown as SessionAutoResumeView, {}),
      onError: (error) => sink.ended?.(liveStreamError(error)),
      onClose: () => {
        if (!signal.aborted) sink.ended?.();
      },
    });
  }
}
