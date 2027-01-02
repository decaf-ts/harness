import { DestroyRef, Injectable, Injector, inject } from "@angular/core";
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
import { HarnessError, UPDATES_LIMITS, eventTurnId } from "@decaf-ts/harness/shared";
import { DcfHarnessConversationService } from "@decaf-ts/harness-workspaces/ui/shell";
import { normalizeImageForUpload } from "@decaf-ts/harness-core/ui/common";
import { HarnessApiClient } from "../services/harness-api.client";
import type { HarnessSessionEvent } from "../services/harness-api.client";
import { HarnessTurnFolder, type HarnessFoldResult } from "./harness-event-mapping";
import {
  HarnessSessionFollower,
  type HarnessSessionFollowerHandle,
  type HarnessSessionPiece,
} from "./session.follower";

interface ActiveHarnessRun {
  runId: string;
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
  /** The follower reading this run; closed with the run. */
  follower?: HarnessSessionFollowerHandle;
}

/** Longest wait for one answer of the server to a stop. */
const STOP_ANSWER_MS = 10_000;
/** Pause between two looks at a turn that is still ending. */
const STOP_LOOK_MS = 250;

/**
 * Harness implementation of for-angular's `AgentChatTransport`.
 *
 * `send` uploads the staged attachments whose bytes are still in the browser
 * first, ensures the session, follows the conversation through the updates entry from the last
 * durable order the page has, and enqueues the user message over REST with the uploaded attachment
 * ids at once, with no wait for the connection: what is missed is in the log. The durable events
 * and text pieces are folded by `HarnessTurnFolder`; only the frames of the turn that answers the
 * sent message are delivered, which the durable `turn/start` whose `inputId` is that message tells.
 * The durable id of the sent user message comes from its durable `user/message` event. After each
 * read but the first, `send` asks the session once; nothing running or waiting twice in a row,
 * judged only against a read of the log that started after that answer, ends the turn as
 * interrupted.
 * `replay` reads the durable session log, re-streams it and, while the turn has no end, goes on
 * following the conversation from the last durable order; its turns behind and the calls of other
 * turns stay out. `detach` closes every follower and cancels nothing; the transport is detached when its
 * injector is destroyed, and a message sent after that still goes with nobody following it. `cancel` posts the
 * server turn-cancel route, naming the sent message, before aborting the follower and settling the
 * roundtrip locally; a failed server call is logged and the local terminal
 * still settles. `stop` is what the Stop button uses: it posts the same route and goes on reading until the
 * server says that the turn ended.
 */
@Injectable({ providedIn: "root" })
export class HarnessAgentChatTransport implements AgentChatTransport {
  private readonly api = inject(HarnessApiClient);
  private readonly injector = inject(Injector);
  private readonly follower = inject(HarnessSessionFollower);
  private readonly log = Logging.for("HarnessAgentChatTransport");
  private readonly destroyRef = inject(DestroyRef);
  private workspaceService?: DcfHarnessConversationService | null;
  private readonly runs = new Map<string, ActiveHarnessRun>();
  private sequence = 0;
  private destroyed = false;

  constructor() {
    // A run left open when its injector goes stops following and asking the session.
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.detach();
    });
  }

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
    // The pane may close before the file is up; the message still goes to its conversation.
    this.workspace();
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

  /**
   * Start a harness turn: follow the conversation and enqueue the message at once.
   * @param {AgentChatSendRequest} request - message, staged attachments and conversation.
   * @param {AgentChatTransportHandlers} handlers - envelope callbacks.
   * @return {Promise<AgentChatRunDescriptor>} the run id in its descriptor; no events URL is opened.
   * @throws {HarnessError} when an attachment upload or the message POST fails; the follower ends.
   */
  async send(
    request: AgentChatSendRequest,
    handlers: AgentChatTransportHandlers,
  ): Promise<AgentChatRunDescriptor> {
    const sessionId = request.sessionId;
    const runId = `harness:${sessionId}:${Date.now()}:${++this.sequence}`;
    const folder = new HarnessTurnFolder(runId);
    const active: ActiveHarnessRun = {
      runId,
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
    try {
      await this.api.ensureSession(
        sessionId,
        titleOf(request.message),
        workspaceId,
      );
    } catch (error) {
      this.finish(runId, active);
      throw error;
    }
    const descriptor: AgentChatRunDescriptor = { runId };
    if (active.stopping) return descriptor;
    if (this.destroyed) {
      // Left while the message was on its way: it still goes, and nobody follows it here.
      try {
        await this.api.sendMessage(
          sessionId,
          request.message,
          request.modelSelection,
          uploaded.map((attachment) => ({ id: attachment.attachmentId ?? "" })),
        );
      } finally {
        this.finish(runId, active);
      }
      return descriptor;
    }

    // Durable events and pieces wait until the POST answers with the message id that tells which turn is this one.
    let held: (() => void)[] | null = [];
    let messageId = "";
    let stored = false;
    let ownTurn = false;
    let reads = 0;
    let idleReads = 0;
    let checking = false;
    let readMore: () => Promise<boolean> = () => Promise.resolve(false);
    let lookTimer: ReturnType<typeof setTimeout> | undefined;
    let wakeLook: (() => void) | undefined;
    const waitLook = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        wakeLook = resolve;
        lookTimer = setTimeout(() => {
          lookTimer = undefined;
          wakeLook = undefined;
          resolve();
        }, ms);
      });
    const stopLook = (): void => {
      if (lookTimer !== undefined) {
        clearTimeout(lookTimer);
        lookTimer = undefined;
      }
      const wake = wakeLook;
      wakeLook = undefined;
      wake?.();
    };
    const guarded = (fn: () => void): void => {
      if (held) held.push(fn);
      else fn();
    };
    const consumeEnvelope = (envelope: GraphRunEventEnvelope): void => {
      if (active.terminal || !ownTurn) return;
      handlers.onEvent(envelope);
      if (isGraphRunTerminalEventType(envelope.type)) {
        active.terminal = true;
        handlers.onTerminal(envelope);
        active.controller.abort();
        this.runs.delete(active.runId);
      }
    };
    const consumeFolded = (folded: HarnessFoldResult): void => {
      for (const envelope of folded.envelopes) {
        consumeEnvelope(envelope);
        if (active.terminal) break;
      }
    };
    const receive = (event: HarnessSessionEvent): void => {
      if (active.terminal) return;
      if (!stored && isStoredUserMessage(event, messageId)) {
        stored = true;
        handlers.onUserMessageStored?.(messageId);
      }
      ownTurn ||= startsTurnOf(event, messageId);
      if (ownTurn) consumeFolded(folder.foldSessionEvent(event));
    };
    /**
     * Asks the session after a read. Nothing running or waiting twice in a row ends the turn as
     * interrupted; the second time is judged only after a read of the log that started after the
     * first answer, and no check runs without a read. A look that failed is still owed and is tried
     * again (1 s, doubled up to 10 s) until the session answers or the run ends.
     */
    const askSoon = (): void => {
      if (checking || active.terminal || !active.messageId) return;
      checking = true;
      void (async () => {
        let retryDelay: number = UPDATES_LIMITS.retryMinMs;
        try {
          for (;;) {
            if (active.terminal) return;
            let idle = false;
            try {
              const { running, pendingMessages = [] } = (await this.api.getSession(sessionId)) as {
                running?: boolean;
                pendingMessages?: string[];
              };
              if (active.terminal) return;
              idle = !running && pendingMessages.length === 0;
              retryDelay = UPDATES_LIMITS.retryMinMs;
            } catch {
              if (active.terminal) return;
              await waitLook(retryDelay);
              if (active.terminal) return;
              retryDelay = Math.min(UPDATES_LIMITS.retryMaxMs, retryDelay * 2);
              continue;
            }
            if (!idle) {
              idleReads = 0;
              return;
            }
            idleReads += 1;
            if (idleReads > 1) {
              const envelope = folder.failureEnvelope("harness.workspace.chat.error.interrupted");
              this.consume(active, { envelopes: [envelope], terminal: envelope });
              return;
            }
            if (!(await readMore()) || active.terminal) return;
          }
        } finally {
          checking = false;
        }
      })();
    };
    const follower = this.follower.follow(
      sessionId,
      {
        onDurable: (event) => {
          this.workspace()?.recordLiveFrame({
            kind: "session",
            channel: "session/event",
            sessionId,
            data: event,
          } as never);
          guarded(() => receive(event));
        },
        onPiece: (piece: HarnessSessionPiece) => {
          guarded(() => {
            if (active.terminal || !ownTurn) return;
            consumeFolded(folder.foldFrame(piece));
          });
        },
        onRead: () => {
          reads += 1;
          if (reads <= 1) return;
          askSoon();
        },
        onError: (error) => {
          if (active.terminal) return;
          const message = error instanceof Error ? error.message : String(error);
          const envelope = folder.failureEnvelope(message);
          this.consume(active, { envelopes: [envelope], terminal: envelope });
        },
      },
      { after: this.workspace()?.lastSeqOf?.(sessionId) ?? -1 },
    );
    active.follower = follower;
    readMore = () => follower.read();
    active.controller.signal.addEventListener(
      "abort",
      () => {
        stopLook();
        follower.close();
      },
      { once: true },
    );
    // Left before the follower existed: the message still leaves, and nobody reads the answer.
    if (active.controller.signal.aborted) follower.close();

    try {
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
      active.messageId = messageId;
      if (active.terminal) active.controller.abort();
      const waiting = held;
      held = null;
      if (waiting) waiting.forEach((run) => run());
    } catch (error) {
      follower.close();
      this.finish(runId, active);
      active.controller.abort();
      throw error;
    }

    return descriptor;
  }

  /**
   * Re-stream a session's durable events as run envelopes, and follow the turn that has not ended.
   * @summary The descriptor names the session and, with `after`, the event before the turn. When the log
   * has the end of the turn no follower is started. Otherwise the conversation is followed from the last event
   * read, and again after a drop, by `HarnessSessionFollower`. Resolves once the log was read.
   *
   * Every durable event is folded once; the text pieces are not durable, so they are folded only for the
   * live step the follower hands on, and never for a step that already has its message.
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
      runId,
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

    const follower = this.follower.follow(
      sessionId,
      {
        onDurable: (event) => {
          if (active.terminal) return;
          this.workspace()?.recordLiveFrame({ kind: "session", channel: "session/event", sessionId, data: event });
          foldDurable(event);
        },
        onPiece: (piece: HarnessSessionPiece) => {
          if (active.terminal) return;
          if (turnId === undefined) return;
          const data = piece.data as Record<string, any>;
          if (typeof data["turnId"] === "string" && data["turnId"] !== turnId) return;
          this.consume(active, active.folder.foldFrame(piece));
        },
        onRead: () => {
          this.workspace()?.followedStreamOpens(sessionId);
        },
        onError: (error) => {
          // A drop is retried by the follower; a refusal of the server is not going to change.
          const code = typeof (error as { code?: unknown } | null)?.code === "number" ? (error as HarnessError).code : 0;
          if (code < 400 || code >= 500 || active.terminal) return;
          const message = error instanceof Error ? error.message : String(error);
          const envelope = active.folder.failureEnvelope(message);
          this.consume(active, { envelopes: [envelope], terminal: envelope });
        },
      },
      { after: last < 0 ? -1 : last },
    );
    active.follower = follower;
    active.controller.signal.addEventListener(
      "abort",
      () => {
        follower.close();
      },
      { once: true },
    );
  }

  /** Close the follower of every run; the turns go on in the server and their handlers are not called again. */
  detach(): void {
    for (const [runId, active] of [...this.runs]) {
      this.finish(runId, active);
      active.controller.abort();
    }
  }

  /**
   * Stop the turn of the run in flight and wait for its end.
   * @summary Names the message of the turn, so another turn of the session is not stopped by mistake. The end
   * comes by the follower that is still reading; the session is also asked, for a message that never got a turn
   * and for a connection that dropped, and the log is read once more before a cancelled terminal is shown,
   * waiting at most {@link STOP_ANSWER_MS} for that read. A
   * message that has not left yet is not sent. When the conversation is left meanwhile, the server is still asked.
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
        if (over > 1) {
          // The log read after that answer tells whether the turn ended well meanwhile.
          await answered(active.follower?.read() ?? Promise.resolve(false)).catch(() => false);
          if (active.terminal) return;
          return this.settleStopped(runId, active);
        }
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
   * aborting the follower and settling the local `workflow.cancelled`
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

  /** The conversation of this pane, asked late so it resolves from the pane's own injector. */
  private workspace(): DcfHarnessConversationService | null {
    if (this.workspaceService === undefined) {
      try {
        this.workspaceService = this.injector.get(DcfHarnessConversationService, null);
      } catch {
        // The pane is already gone: the message still goes, with no live frames recorded.
        this.workspaceService = null;
      }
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
        this.runs.delete(active.runId);
      }
    }
  }

  private finish(runId: string, active: ActiveHarnessRun): void {
    active.terminal = true;
    if (this.runs.get(runId) === active) this.runs.delete(runId);
  }
}

/**
 * Whether the durable event is the `user/message` of the sent message.
 * @summary Another client's message must never lend its id to this one, because a rewind would
 * then cut at the wrong message.
 * @param {HarnessSessionEvent} event - durable session event.
 * @param {string} messageId - id the server gave the sent message.
 * @return {boolean} `true` only for that event.
 */
function isStoredUserMessage(event: HarnessSessionEvent, messageId: string): boolean {
  return event.type === "user/message" && event.payload?.["id"] === messageId;
}

/**
 * Whether the durable event starts the turn that answers the sent message.
 * @param {HarnessSessionEvent} event - durable session event.
 * @param {string} messageId - id the server gave the sent message.
 * @return {boolean} `true` only for that `turn/start`.
 */
function startsTurnOf(event: HarnessSessionEvent, messageId: string): boolean {
  return event.type === "turn/start" && event.payload?.["inputId"] === messageId;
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
  const params = new URL(descriptor.eventsUrl ?? "", "http://harness.local").searchParams;
  return { sessionId: params.get("sessionId"), after: Number(params.get("after") ?? -1), waits: params.get("waits") };
}
