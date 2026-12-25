/**
 * @module harness-client/transport/workflow-run.stream
 * @description The events of a workflow run, as a live stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import {
  DcfHarnessLiveService,
  DcfHarnessLiveStream,
  liveStreamError,
  type LiveSink,
} from "@decaf-ts/harness-core/ui/shell";
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, asWorkflowRunEvent } from "@harness/ui";
import type { WorkflowRunEvent } from "@harness/ui";

/**
 * @description Events of one workflow run (`workflow.run`)
 * @summary Replays from the last order the page has (`after`), then follows live frames; each order
 * once. Both carriers send the bearer token, so the run answers to the credential as the others.
 * @class DcfHarnessWorkflowRunStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessWorkflowRunStream extends DcfHarnessLiveStream<{ runId: string }, WorkflowRunEvent> {
  protected readonly name = "workflow.run";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's run event reader, with the bearer token. */
  protected openSse({ runId }: { runId: string }, sink: LiveSink<WorkflowRunEvent>, signal: AbortSignal): void {
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/workflows/runs/${encodeURIComponent(runId)}/stream`;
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
        const event = asWorkflowRunEvent(frame.data);
        if (event) sink.item(event, { event: frame.event, seq: event.seq });
      },
      onError: (error) => sink.ended?.(liveStreamError(error)),
      onClose: () => {
        if (!signal.aborted) sink.ended?.();
      },
    });
  }
}
