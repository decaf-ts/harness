import { Injectable, Injector, inject } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { isGraphRunTerminalEventType } from "@decaf-ts/as-graph/shared";
import type { GraphRunEventEnvelope } from "@decaf-ts/as-graph/shared";
import type {
  AgentChatRunDescriptor,
  AgentChatSendRequest,
  AgentChatStagedAttachment,
  AgentChatTransport,
  AgentChatTransportHandlers,
} from "@decaf-ts/harness-chat/shared";
import { HarnessError, eventTurnId } from "@decaf-ts/harness/shared";
import { WorkspaceService } from "@harness/ui";
import { normalizeImageForUpload } from "@harness/ui";
import { ReconnectingSseStream } from "../runtime/connection";
import { HarnessApiClient } from "../services/harness-api.client";
import type { HarnessSessionEvent, HarnessSseFrame } from "../services/harness-api.client";
import { HarnessTurnFolder } from "./harness-event-mapping";

interface ActiveHarnessRun {
  sessionId: string;
  controller: AbortController;
  handlers: AgentChatTransportHandlers;
  folder: HarnessTurnFolder;
  terminal: boolean;
  /** Server id of the sent message, known once its POST answered. */
  messageId?: string;
  /** Set when its POST leaves; settles with the answer. A followed run was accepted long ago. */
  accepted?: Promise<unknown>;
  /** Stop was asked: a message that has not left never does. */
  stopping?: boolean;
}

/** Longest wait for one answer of the server to a stop. */
const STOP_ANSWER_MS = 10_000;
/** Pause between two looks at a turn that is still ending. */
const STOP_LOOK_MS = 250;

/**
 * Harness implementation of for-angular's `AgentChatTransport`.
 *
 * `send` uploads the staged attachments whose bytes are still in the browser
 * first, starts the session SSE stream, enqueues the user message over REST
 * with the uploaded attachment ids, and maps harness frames to the
 * run-envelope vocabulary the agent chat folds.
 * The stream carries every turn of the session, so only the frames from the
 * `turn/start` of the sent message on are folded.
 * The durable ids of the sent user message and of the assistant message come from
 * the `session/event` frames of the same stream.
 * `replay` reads the durable session log, re-streams it and, while the turn has no end, goes on with
 * the live session stream. `detach` closes every stream and cancels nothing. `cancel` posts the
 * server turn-cancel route, naming the sent message, before aborting the live stream and settling the
 * roundtrip locally; a failed server call is logged and the local terminal
 * still settles. `stop` is what the Stop button uses: it posts the same route and goes on reading until the
 * server says that the turn ended.
 */
@Injectable({ providedIn: "root" })
export class HarnessAgentChatTransport implements AgentChatTransport {
  private readonly api = inject(HarnessApiClient);
  private readonly injector = inject(Injector);
  private readonly log = Logging.for("HarnessAgentChatTransport");
  private workspaceService?: WorkspaceService | null;
  private readonly runs = new Map<string, ActiveHarnessRun>();
  private sequence = 0;

  /**
   * Upload every staged attachment whose bytes are still in the browser.
   * @summary Attachments already carrying a server `attachmentId` are returned
   * unchanged; one without a browser file and without an id is refused before
   * any request leaves.
   * @param {AgentChatStagedAttachment[]} attachments - staged attachments of one message.
   * @return {Promise<AgentChatStagedAttachment[]>} the same attachments with `attachmentId` set.
   * @throws {HarnessError} when an attachment has no bytes to upload or the upload fails.
   */
  async uploadAttachments(
    attachments: AgentChatStagedAttachment[],
  ): Promise<AgentChatStagedAttachment[]> {
    const uploaded: AgentChatStagedAttachment[] = [];
    for (const attachment of attachments) {
      if (attachment.attachmentId) {
        uploaded.push(attachment);
        continue;
      }
      const file = attachment.file as unknown;
      if (
        !file ||
        typeof file !== "object" ||
        typeof (file as Blob).arrayBuffer !== "function" ||
        typeof (file as Blob).size !== "number"
      ) {
        throw new HarnessError(
          `Attachment "${attachment.name}" has no file bytes to upload`,
          "AttachmentUploadError",
          400,
        );
      }
      let normalized: File;
      try {
        normalized = await normalizeImageForUpload(file as File);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new HarnessError(
          `Attachment "${attachment.name}" could not be decoded: ${detail}. Choose another image file.`,
          "AttachmentInvalidImageError",
          400,
        );
      }
      const stored = await this.api.uploadAttachment(normalized).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        const status = (error as { code?: unknown })?.code;
        if (
          status === 413 ||
          /413|entity too large|too large|exceeds/i.test(message)
        ) {
          throw new HarnessError(
            `Attachment "${attachment.name}" is too large; the maximum upload size is 20 MB`,
            "AttachmentTooLargeError",
            413,
          );
        }
        throw error;
      });
      uploaded.push({
        ...attachment,
        file: normalized,
        size: normalized.size,
        attachmentId: stored.id,
      });
    }
    return uploaded;
  }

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

    const page = this.workspace();
    const workspaceId = page?.workspaceOf(sessionId) ?? page?.activeWorkspaceId() ?? undefined;
    let uploaded: AgentChatStagedAttachment[];
    try {
      uploaded = await this.uploadAttachments(request.attachments ?? []);
    } catch (error) {
      this.finish(runId, active);
      throw error;
    }
    await this.api.ensureSession(
      sessionId,
      titleOf(request.message),
      workspaceId,
    );
    const descriptor = {
      runId,
      eventsUrl: `/events/stream?sessionId=${encodeURIComponent(sessionId)}`,
    };
    if (active.stopping) return descriptor;

    // Frames wait until the POST answers with the message id that tells which turn is this one.
    let held: HarnessSseFrame[] | null = [];
    let messageId = "";
    let stored = false;
    let ownTurn = false;
    const receive = (frame: HarnessSseFrame): void => {
      if (!stored && isStoredUserMessage(frame, messageId)) {
        stored = true;
        handlers.onUserMessageStored?.(messageId);
      }
      ownTurn ||= startsTurnOf(frame, messageId);
      if (ownTurn) this.consume(active, folder.foldFrame(frame));
    };
    // PERSISTENT-CONNECTION: one, for the session of this turn, only while its turn runs.
    const stream = this.api.startEventStream(sessionId, {
      onFrame: (frame) => {
        this.workspace()?.recordLiveFrame(frame as never);
        if (held) held.push(frame);
        else receive(frame);
      },
      onError: (error) => handlers.onError(error),
      onClose: () => this.streamClosed(runId, active),
    });
    active.controller = stream.controller;

    try {
      await stream.ready.catch((error: unknown) => {
        // Left while it connected: the message is still sent.
        if (!active.terminal) throw error;
      });
      if (active.stopping) {
        active.controller.abort();
        return descriptor;
      }
      const sent = this.api.sendMessage(
        sessionId,
        request.message,
        request.modelSelection,
        uploaded.map((attachment) => ({
          id: attachment.attachmentId ?? "",
        })),
      );
      active.accepted = sent.then(
        (id) => (active.messageId = id),
        () => undefined,
      );
      messageId = await sent;
      // Left while the message was on its way: it is sent, and nobody reads the answer here.
      if (active.terminal) active.controller.abort();
      active.messageId = messageId;
      held.forEach(receive);
      held = null;
    } catch (error) {
      this.finish(runId, active);
      active.controller.abort();
      throw error;
    }

    return descriptor;
  }

  /**
   * Re-stream a session's durable events as run envelopes, and follow the turn that has not ended.
   * @summary The descriptor names the session and, with `after`, the event before the turn. When the log
   * has the end of the turn no stream is opened. Otherwise the session stream goes on from the last event
   * read, and again from the last one received after a drop. Resolves once the log was read.
   *
   * Every durable event comes as `session/event`, once in a connection, and, live, once more in its own channel:
   * only the first is folded. The text deltas are not durable, so they are folded only for a step whose start
   * came live in the present connection; the text of any other step comes whole with its message.
   *
   * Another turn that began and ended behind the followed one overlaps it, and its events are left out. One
   * that began and is open means that the server stopped in the middle of the followed turn.
   * @param {AgentChatRunDescriptor} descriptor - run id, and the address with `sessionId` and `after`.
   * @param {AgentChatTransportHandlers} handlers - envelope callbacks.
   * @return {Promise<void>}
   */
  async replay(
    descriptor: AgentChatRunDescriptor,
    handlers: AgentChatTransportHandlers,
  ): Promise<void> {
    const { sessionId, after, waits } = targetOfDescriptor(descriptor);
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
    const { runId } = descriptor;
    const active: ActiveHarnessRun = {
      sessionId,
      controller: new AbortController(),
      handlers,
      folder: new HarnessTurnFolder(runId),
      terminal: false,
      accepted: Promise.resolve(),
      ...(waits ? { messageId: waits } : {}),
    };
    this.runs.set(runId, active);

    let last = after;
    let turnId: unknown;
    let liveStep: unknown;
    let answeredStep: unknown;
    /** Turns that the log ends, and the calls of the ones that are not the followed. */
    const closed = new Set<string | undefined>();
    const otherCalls = new Set<unknown>();
    const foldDurable = (event: HarnessSessionEvent): void => {
      if (active.terminal || event.seq <= after) return;
      last = Math.max(last, event.seq);
      const named = eventTurnId(event);
      if (typeof turnId === "string" && named !== undefined && named !== turnId) {
        if (event.type === "tool/call") otherCalls.add(event.payload["call"]?.id);
        if (event.type !== "turn/start" || closed.has(named)) return;
      }
      if (event.type === "tool/result" && otherCalls.has(event.payload["call"]?.id)) return;
      if (event.type === "turn/start") {
        if (turnId !== undefined && turnId !== event.payload["turnId"]) {
          // The server stopped in the middle of the turn and another one began.
          const envelope = active.folder.failureEnvelope("harness.workspace.chat.error.interrupted");
          this.consume(active, { envelopes: [envelope], terminal: envelope });
          return;
        }
        turnId = event.payload["turnId"] ?? null;
        active.messageId = event.payload["inputId"];
      }
      if (turnId === undefined) return;
      if (event.type === "assistant/message") answeredStep = event.payload["stepId"];
      this.consume(active, active.folder.foldSessionEvent(event));
    };

    try {
      const log = await this.api.history(sessionId);
      for (const event of log) if (event.type === "turn/end") closed.add(eventTurnId(event));
      for (const event of log) {
        if (active.terminal) break;
        if (event.seq > after) {
          this.workspace()?.recordLiveFrame({ kind: "session", channel: "session/event", sessionId, data: event });
        }
        foldDurable(event);
      }
    } catch (error) {
      this.finish(runId, active);
      throw error;
    }
    if (active.terminal) {
      this.finish(runId, active);
      return;
    }

    // PERSISTENT-CONNECTION: one, for the open session, only while its turn runs.
    const stream = new ReconnectingSseStream({
      initialCursor: last < 0 ? undefined : last,
      open: ({ cursor, signal }) => {
        // Before the first frame: what was live in the connection before says nothing about this one.
        liveStep = undefined;
        this.workspace()?.followedStreamOpens(sessionId);
        return this.api.openSessionStream(sessionId, cursor, signal);
      },
      onFrame: (frame) => {
        const data = frame.data;
        if (active.terminal || data["sessionId"] !== sessionId) return;
        this.workspace()?.recordLiveFrame({ channel: frame.channel, sessionId, data });
        if (frame.channel === "session/event") {
          foldDurable(data as HarnessSessionEvent);
        } else if (frame.channel === "step/start") {
          liveStep = data["stepId"];
        } else if (
          frame.channel === "llm/stream" &&
          turnId !== undefined &&
          data["stepId"] === liveStep &&
          data["stepId"] !== answeredStep
        ) {
          this.consume(active, active.folder.foldFrame(frame));
        }
      },
      onError: (error) => {
        // A drop is retried; a refusal of the server is not going to change.
        const code = error instanceof HarnessError ? error.code : 0;
        if (code < 400 || code >= 500 || active.terminal) return;
        const envelope = active.folder.failureEnvelope((error as HarnessError).message);
        this.consume(active, { envelopes: [envelope], terminal: envelope });
      },
    });
    active.controller.signal.addEventListener(
      "abort",
      () => {
        stream.stop();
        this.finish(runId, active);
      },
      { once: true },
    );
    stream.start();
  }

  /** Close the stream of every run; the turns go on in the server and their handlers are not called again. */
  detach(): void {
    for (const [runId, active] of [...this.runs]) {
      this.finish(runId, active);
      active.controller.abort();
    }
  }

  /**
   * Stop the turn of the run in flight and wait for its end.
   * @summary Names the message of the turn, so another turn of the session is not stopped by mistake. The end
   * comes by the stream that is still being read; the session is also asked, for a message that never got a turn
   * and for a stream that dropped. A message that has not left yet is not sent. When the conversation is left
   * meanwhile, the server is still asked.
   * @return {Promise<void>} resolves once the turn does not run any more.
   * @throws {HarnessError} when the server refuses or does not answer; the run goes on being read.
   */
  async stop(): Promise<void> {
    const [entry] = [...this.runs].filter(([, run]) => !run.terminal);
    if (!entry) return;
    const [runId, active] = entry;
    active.stopping = true;
    if (!active.accepted) return this.settleStopped(runId, active);
    try {
      await answered(active.accepted);
      if (active.terminal && !active.messageId) return;
      await answered(this.api.cancelTurn(active.sessionId, undefined, active.messageId));
      let over = 0;
      while (!active.terminal) {
        const { running, pendingMessages = [] } = (await answered(this.api.getSession(active.sessionId))) as {
          running?: boolean;
          pendingMessages?: string[];
        };
        const waiting = active.messageId ? pendingMessages.includes(active.messageId) : pendingMessages.length > 0;
        // Twice in a row: the end may still be on its way in the stream.
        over = running || waiting ? 0 : over + 1;
        if (over > 1) return this.settleStopped(runId, active);
        if (!active.terminal) await new Promise((resolve) => setTimeout(resolve, STOP_LOOK_MS));
      }
    } catch (error) {
      active.stopping = false;
      this.log.warn(`The server did not confirm the stop of session "${active.sessionId}"`, { error });
      throw error;
    }
  }

  /** Ends here a run that does not run in the server. */
  private settleStopped(runId: string, active: ActiveHarnessRun): void {
    if (active.terminal) return;
    const envelope = active.folder.cancelEnvelope();
    this.consume(active, { envelopes: [envelope], terminal: envelope });
    this.finish(runId, active);
  }

  /**
   * Cancel a live harness run.
   * @summary Posts the server turn-cancel route for the run's own message before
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
      await this.api.cancelTurn(active.sessionId, undefined, active.messageId);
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

/**
 * Whether the frame is the durable `user/message` of the sent message.
 * @summary Another client's message must never lend its id to this one, because a rewind would
 * then cut at the wrong message.
 * @param {HarnessSseFrame} frame - live SSE frame.
 * @param {string} messageId - id the server gave the sent message.
 * @return {boolean} `true` only for that event.
 */
function isStoredUserMessage(frame: HarnessSseFrame, messageId: string): boolean {
  if (frame.channel !== "session/event") return false;
  const event = frame.data as Partial<HarnessSessionEvent> | undefined;
  return event?.type === "user/message" && event.payload?.["id"] === messageId;
}

/**
 * Whether the frame starts the turn that answers the sent message.
 * @param {HarnessSseFrame} frame - live SSE frame.
 * @param {string} messageId - id the server gave the sent message.
 * @return {boolean} `true` only for that `turn/start`.
 */
function startsTurnOf(frame: HarnessSseFrame, messageId: string): boolean {
  return (
    frame.channel === "turn/start" &&
    (frame.data as { inputId?: unknown } | undefined)?.inputId === messageId
  );
}

/** Short session title derived from the first user message. */
function titleOf(message: string): string {
  const trimmed = message.trim().replace(/\s+/g, " ");
  if (!trimmed) return "New conversation";
  return trimmed.length > 48 ? `${trimmed.slice(0, 47)}…` : trimmed;
}

/** The answer of the server, or a rejection when it takes too long. */
function answered<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new HarnessError("The server did not answer in time", "HarnessTimeoutError", 504)),
      STOP_ANSWER_MS,
    );
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

/**
 * Session of a descriptor, the sequence its events come after (`-1` for all of them), and the accepted message
 * whose turn is awaited, when it has not begun.
 */
function targetOfDescriptor(
  descriptor: AgentChatRunDescriptor,
): { sessionId: string | null; after: number; waits: string | null } {
  const params = new URL(descriptor.eventsUrl, "http://harness.local").searchParams;
  return { sessionId: params.get("sessionId"), after: Number(params.get("after") ?? -1), waits: params.get("waits") };
}
