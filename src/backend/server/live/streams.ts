import { Service } from "@decaf-ts/core";
import {
  LiveStream,
  requiredText,
  type LiveLink,
  type LiveMessage,
  type LiveSource,
} from "@decaf-ts/harness-plugin-sdk/backend";
import type { HarnessNotice } from "../../../shared/notices";
import type { AgenticRunEventFrame } from "../../core/agentic/types";
import { AgenticRunService } from "../../core/agentic/AgenticRunService";
import type { WorkflowRunEventView } from "../../core/workflow/types";
import { WorkflowService } from "../../core/workflow/WorkflowService";
import type { SseBridgeService } from "../events/sse";

/** What the base class reads: any Observable of values. */
interface ObservableLike<T> {
  subscribe(observer: {
    next: (value: T) => void;
    error: (error: unknown) => void;
    complete: () => void;
  }): { unsubscribe(): void };
}

/** Turns an Observable of values into the message shape the base class follows. */
function messagesOf<T>(source: ObservableLike<T>, typeOf?: (value: T) => string | undefined): LiveSource<T> {
  return {
    subscribe(observer) {
      return source.subscribe({
        next: (value) => {
          const type = typeOf?.(value);
          observer.next({ data: value, ...(type ? { type } : {}) });
        },
        error: (error) => observer.error(error),
        complete: () => observer.complete(),
      });
    },
  };
}

/**
 * @description The short notices of the application (`notices`)
 * @summary The same source as `GET /notices/stream`.
 * @class NoticesStream
 * @category Server
 */
export class NoticesStream extends LiveStream<void, HarnessNotice> {
  readonly name = "notices";
  override readonly description = "Live notices of sessions, plugins and workspace state.";

  constructor(private readonly bridge: SseBridgeService) {
    super();
  }

  params(): void {
    return undefined;
  }

  connect(_: void, link: LiveLink<HarnessNotice>, ...args: unknown[]): () => void {
    return this.follow(this.bridge.noticeStream(...(args as any[])) as unknown as LiveSource<HarnessNotice>, link);
  }
}

/**
 * @description The events of one workflow run (`workflow.run`)
 * @summary The same events as `GET /workflows/runs/:id/stream`: history after `after` is replayed
 * first, then live frames follow, each order once.
 * @class WorkflowRunStream
 * @category Server
 */
export class WorkflowRunStream extends LiveStream<{ runId: string }, WorkflowRunEventView> {
  readonly name = "workflow.run";
  override readonly description = "Live events of a workflow run as its blocks advance.";

  async params(raw: unknown): Promise<{ runId: string }> {
    const runId = requiredText(raw, "runId");
    const service = Service.get<WorkflowService>("harness-workflows");
    await service.getRun(runId);
    return { runId };
  }

  connect(
    { runId }: { runId: string },
    link: LiveLink<WorkflowRunEventView>,
    ...args: unknown[]
  ): () => void {
    const service = Service.get<WorkflowService>("harness-workflows");
    const source = service.streamRun(runId, link.after, ...(args as any[]));
    return this.follow(messagesOf(source, (event) => event.type), link);
  }

  protected override seqOf(message: LiveMessage<WorkflowRunEventView>): number | undefined {
    return message.data.seq;
  }
}

/**
 * @description The transcript of one agentic run (`agentic.run`)
 * @summary The same frames as `GET /agents/runs/:id/stream`. A page that returns with `after` gets
 * the frames after that order again, each once; the present run state comes first.
 * @class AgenticRunStream
 * @category Server
 */
export class AgenticRunStream extends LiveStream<{ runId: string }, AgenticRunEventFrame> {
  readonly name = "agentic.run";
  override readonly description = "Live transcript and status of an agentic team run.";

  async params(raw: unknown): Promise<{ runId: string }> {
    const runId = requiredText(raw, "runId");
    const service = Service.get<AgenticRunService>("harness-agentic-runs");
    await service.get(runId);
    return { runId };
  }

  connect({ runId }: { runId: string }, link: LiveLink<AgenticRunEventFrame>, ...args: unknown[]): () => void {
    const service = Service.get<AgenticRunService>("harness-agentic-runs");
    const source = service.streamFrom(runId, link.after, ...(args as any[]));
    return this.follow(messagesOf(source, (frame) => frame.type), link);
  }

  protected override seqOf(message: LiveMessage<AgenticRunEventFrame>): number | undefined {
    return message.data.seq;
  }
}
