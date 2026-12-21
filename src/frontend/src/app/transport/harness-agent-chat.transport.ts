import { Injectable, Injector, inject } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { isGraphRunTerminalEventType } from "@decaf-ts/as-graph/shared";
import type { GraphRunEventEnvelope } from "@decaf-ts/as-graph/shared";
import type {
  AgentChatRunDescriptor,
  AgentChatSendRequest,
  AgentChatTransport,
  AgentChatTransportHandlers,
} from "@harness/agent";
import { HarnessError } from "@decaf-ts/harness/shared";
import { WorkspaceService } from "@harness/ui";
import { HarnessApiClient } from "../services/harness-api.client";
import { HarnessTurnFolder } from "./harness-event-mapping";

interface ActiveHarnessRun {
  sessionId: string;
  controller: AbortController;
  handlers: AgentChatTransportHandlers;
  folder: HarnessTurnFolder;
  terminal: boolean;
}

/**
 * Harness implementation of for-angular's `AgentChatTransport`.
 *
 * `send` starts the session SSE stream, enqueues the user message over REST,
 * and maps harness frames to the run-envelope vocabulary the agent chat folds.
 * `replay` reads the durable session log and re-streams it. `cancel` posts the
 * server turn-cancel route before aborting the live stream and settling the
 * roundtrip locally; a failed server call is logged and the local terminal
 * still settles.
 */
@Injectable({ providedIn: "root" })
export class HarnessAgentChatTransport implements AgentChatTransport {
  private readonly api = inject(HarnessApiClient);
  private readonly injector = inject(Injector);
  private readonly log = Logging.for("HarnessAgentChatTransport");
  private workspaceService?: WorkspaceService | null;
  private readonly runs = new Map<string, ActiveHarnessRun>();
  private sequence = 0;

  /** Start a harness turn and stream its frames. */
  async send(
    request: AgentChatSendRequest,
    handlers: AgentChatTransportHandlers,
  ): Promise<AgentChatRunDescriptor> {
    const sessionId = request.sessionId;
    const runId = `harness:${sessionId}:${Date.now()}:${++this.sequence}`;
    const folder = new HarnessTurnFolder(runId);
    const active: ActiveHarnessRun = {
      sessionId,
      controller: new AbortController(),
      handlers,
      folder,
      terminal: false,
    };
    this.runs.set(runId, active);

    const workspaceId = this.workspace()?.activeWorkspaceId() ?? undefined;
    await this.api.ensureSession(
      sessionId,
      titleOf(request.message),
      workspaceId,
    );

    const stream = this.api.startEventStream(sessionId, {
      onFrame: (frame) => {
        this.workspace()?.recordLiveFrame(frame as never);
        this.consume(active, folder.foldFrame(frame));
      },
      onError: (error) => handlers.onError(error),
      onClose: () => this.streamClosed(runId, active),
    });
    active.controller = stream.controller;

    try {
      await stream.ready;
      await this.api.sendMessage(
        sessionId,
        request.message,
        request.modelSelection,
        request.attachments,
      );
    } catch (error) {
      this.finish(runId, active);
      active.controller.abort();
      throw error;
    }

    return {
      runId,
      eventsUrl: `/events/stream?sessionId=${encodeURIComponent(sessionId)}`,
    };
  }

  /** Re-stream a session's durable events as run envelopes. */
  async replay(
    descriptor: AgentChatRunDescriptor,
    handlers: AgentChatTransportHandlers,
  ): Promise<void> {
    const sessionId = sessionIdOfDescriptor(descriptor);
    if (!sessionId) {
      handlers.onError(
        new HarnessError(
          "Cannot replay a harness run without a session id",
          "HarnessReplayError",
          400,
        ),
      );
      return;
    }
    const events = await this.api.history(sessionId);
    const folder = new HarnessTurnFolder(descriptor.runId);
    let terminal: GraphRunEventEnvelope | null = null;
    for (const event of events) {
      const folded = folder.foldSessionEvent(event);
      for (const envelope of folded.envelopes) {
        handlers.onEvent(envelope);
        if (isGraphRunTerminalEventType(envelope.type)) terminal = envelope;
      }
    }
    if (terminal) handlers.onTerminal(terminal);
  }

  /**
   * Cancel a live harness run.
   * @summary Posts the server turn-cancel route for the active session before
   * aborting the SSE controller and settling the local `workflow.cancelled`
   * terminal. A rejected server call is logged as a warning and the local run
   * still stops.
   * @param {string} runId - the live run identifier.
   * @return {Promise<void>} resolves once the local terminal has been settled.
   */
  async cancel(runId: string): Promise<void> {
    const active = this.runs.get(runId);
    if (!active || active.terminal) return;
    this.log.info(`Cancelling harness run "${runId}"`);
    try {
      await this.api.cancelTurn(active.sessionId);
    } catch (error) {
      this.log.warn(
        `Failed to cancel session "${active.sessionId}" on the server`,
        { error },
      );
    }
    active.controller.abort();
    const envelope = active.folder.cancelEnvelope();
    this.consume(active, { envelopes: [envelope], terminal: envelope });
  }

  private workspace(): WorkspaceService | null {
    if (this.workspaceService === undefined) {
      this.workspaceService = this.injector.get(WorkspaceService, null);
    }
    return this.workspaceService;
  }

  private consume(
    active: ActiveHarnessRun,
    folded: { envelopes: GraphRunEventEnvelope[]; terminal: GraphRunEventEnvelope | null },
  ): void {
    for (const envelope of folded.envelopes) {
      if (active.terminal) break;
      active.handlers.onEvent(envelope);
      if (isGraphRunTerminalEventType(envelope.type)) {
        active.terminal = true;
        active.handlers.onTerminal(envelope);
        active.controller.abort();
      }
    }
  }

  private streamClosed(runId: string, active: ActiveHarnessRun): void {
    if (active.terminal || active.controller.signal.aborted) {
      this.finish(runId, active);
      return;
    }
    const error = new HarnessError(
      "The harness event stream closed before the turn completed",
      "EventStreamClosedError",
      502,
    );
    this.consume(active, {
      envelopes: [active.folder.failureEnvelope(error.message)],
      terminal: null,
    });
    active.handlers.onError(error);
    this.finish(runId, active);
  }

  private finish(runId: string, active: ActiveHarnessRun): void {
    active.terminal = true;
    if (this.runs.get(runId) === active) this.runs.delete(runId);
  }
}

/** Short session title derived from the first user message. */
function titleOf(message: string): string {
  const trimmed = message.trim().replace(/\s+/g, " ");
  if (!trimmed) return "New conversation";
  return trimmed.length > 48 ? `${trimmed.slice(0, 47)}…` : trimmed;
}

/** Extract the session id from a descriptor produced by this transport. */
function sessionIdOfDescriptor(descriptor: AgentChatRunDescriptor): string | null {
  try {
    const url = new URL(descriptor.eventsUrl, "http://harness.local");
    return url.searchParams.get("sessionId");
  } catch {
    const match = /sessionId=([^&]+)/.exec(descriptor.eventsUrl);
    return match ? decodeURIComponent(match[1]) : null;
  }
}
