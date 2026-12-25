/**
 * @module for-angular/harness-ui/live/live-streams
 * @description Narrow live-stream contract consumed by the workflow and agentic run readers.
 * @summary The application binds {@link HARNESS_LIVE_STREAMS} to the live streams of the tab, so
 * `src/ui` never imports the core plugin's live service directly; it receives a stream handle per
 * run and opens it the same way on either carrier.
 */
import { InjectionToken } from "@angular/core";
import type { HarnessError } from "@decaf-ts/harness/shared";
import type { AgenticRunEventFrame, WorkflowRunEvent } from "../api/types";

/** What a stream reader does with an item. */
export interface HarnessLiveSink<D> {
  /** The source is connected: before the first item, and again after a reconnection. */
  opened?(again: boolean, seq?: number): void;
  item(data: D, meta: { event?: string; seq?: number }): void;
  /** It ended and does not come back by itself. */
  ended?(error?: HarnessError): void;
}

/** An open stream, as its screen holds it. */
export interface HarnessLiveHandle {
  /** Ends when the source is connected for the first time; rejects when it is refused or closed before. */
  readonly ready: Promise<void>;
  close(): void;
}

/** One stream of the tab, opened by what it asks for. */
export interface HarnessLiveStreamLike<P, D> {
  open(params: P, sink: HarnessLiveSink<D>): HarnessLiveHandle;
}

/** The live streams of the runs a `src/ui` screen reads. */
export interface HarnessLiveStreams {
  readonly workflowRun: HarnessLiveStreamLike<{ runId: string }, WorkflowRunEvent>;
  readonly agenticRun: HarnessLiveStreamLike<{ runId: string }, AgenticRunEventFrame>;
}

/** Injection token of the run live streams of the application. */
export const HARNESS_LIVE_STREAMS = new InjectionToken<HarnessLiveStreams>("HARNESS_LIVE_STREAMS");
