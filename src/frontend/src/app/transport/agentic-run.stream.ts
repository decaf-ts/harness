/**
 * @module harness-client/transport/agentic-run.stream
 * @description The transcript of an agentic run, as a live stream of the tab.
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
import type { AgenticRunEventFrame } from "@harness/ui";

/**
 * @description Transcript and status of one agentic run (`agentic.run`)
 * @summary The same frames as `GET /agents/runs/:id/stream`; twice the same order is delivered
 * once and a reopened stream asks from the last order it has. Both carriers send the bearer token,
 * so the run answers to the credential as the others.
 * @class DcfHarnessAgenticRunStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessAgenticRunStream extends DcfHarnessLiveStream<{ runId: string }, AgenticRunEventFrame> {
  protected readonly name = "agentic.run";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's agentic frame reader, with the bearer token. */
  protected openSse({ runId }: { runId: string }, sink: LiveSink<AgenticRunEventFrame>, signal: AbortSignal): void {
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/agents/runs/${encodeURIComponent(runId)}/stream`;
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
        sink.item(frame.data as unknown as AgenticRunEventFrame, { event: frame.event });
      },
      onError: (error) => sink.ended?.(liveStreamError(error)),
      onClose: () => {
        if (!signal.aborted) sink.ended?.();
      },
    });
  }
}
