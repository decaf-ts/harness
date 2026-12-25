/**
 * @module harness-client/transport/live-streams.service
 * @description The live streams of the runs the `src/ui` readers open through their token.
 */
import { Injectable, inject } from "@angular/core";
import type { HarnessLiveStreams } from "@harness/ui";
import { DcfHarnessAgenticRunStream } from "./agentic-run.stream";
import { DcfHarnessWorkflowRunStream } from "./workflow-run.stream";

/**
 * @description The run live streams offered through {@link HARNESS_LIVE_STREAMS}
 * @summary `src/ui` cannot import the core plugin's live service; the application binds that token
 * to this class, whose streams do.
 * @class HarnessLiveStreamsService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class HarnessLiveStreamsService implements HarnessLiveStreams {
  readonly workflowRun = inject(DcfHarnessWorkflowRunStream);
  readonly agenticRun = inject(DcfHarnessAgenticRunStream);
}
