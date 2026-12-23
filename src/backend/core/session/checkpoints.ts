import { randomUUID } from "node:crypto";
import type { Context, MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import type { EventBus, EventHandler } from "../events/EventBus";
import type { ToolPipelineContext } from "../tools/pipeline";
import { sessionEventTypes, type SessionEvent } from "../../../shared/session/models";
import type { SessionLogService } from "./SessionLogService";

export const SESSION_CHECKPOINT_EVENT = "session/checkpoint";

export const SESSION_CHECKPOINT_PHASES = [
  "model-request",
  "tool-dispatch",
  "step-boundary",
] as const;

export type SessionCheckpointPhase =
  (typeof SESSION_CHECKPOINT_PHASES)[number];

export interface SessionCheckpointDetails {
  turnId?: string;
  step?: number;
  stepId?: string;
  callId?: string;
  tool?: string;
  model?: string;
  messageCount?: number;
  [key: string]: unknown;
}

export interface SessionCheckpoint
  extends SessionCheckpointDetails {
  checkpointId: string;
  sessionId: string;
  phase: SessionCheckpointPhase;
  seq: number;
  previousSeq: number;
  createdAt: number;
}

export interface PendingToolCall {
  callId: string;
  name?: string;
  seq: number;
  turnId?: string;
  stepId?: string;
}

export interface SessionResumePlan {
  sessionId: string;
  checkpoint: SessionCheckpoint | null;
  durableSeq: number;
  nextSeq: number;
  eventCount: number;
  pendingModelRequest: boolean;
  pendingToolCalls: PendingToolCall[];
  committedToolCallIds: string[];
}

export interface SessionCheckpointServiceOptions {
  sessions: Pick<SessionLogService, "append" | "history" | "flush">;
  bus?: EventBus;
  now?: () => number;
}

interface StepPreStepPayload {
  sessionId?: string;
  turnId?: string;
  step?: number;
  stepId?: string;
  model?: unknown;
  request?: { messages?: Array<unknown> };
  [key: string]: unknown;
}

export function registerCheckpointEventType(
  registry: typeof sessionEventTypes = sessionEventTypes
): () => void {
  return registry.register({
    type: SESSION_CHECKPOINT_EVENT,
    description:
      "A durable checkpoint taken before a model request, tool dispatch, or step boundary",
  });
}

function isCheckpointPhase(value: unknown): value is SessionCheckpointPhase {
  return (
    typeof value === "string" &&
    (SESSION_CHECKPOINT_PHASES as readonly string[]).includes(value)
  );
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function asSessionCheckpoint(
  event: SessionEvent | null | undefined
): SessionCheckpoint | null {
  if (!event || event.type !== SESSION_CHECKPOINT_EVENT) return null;
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const phase = payload.phase;
  if (!isCheckpointPhase(phase)) return null;
  const checkpointId =
    typeof payload.checkpointId === "string" &&
    payload.checkpointId.length > 0
      ? payload.checkpointId
      : `checkpoint:${event.sessionId}:${event.seq}`;
  const sessionId =
    typeof payload.sessionId === "string" && payload.sessionId.length > 0
      ? payload.sessionId
      : event.sessionId;
  return {
    ...payload,
    checkpointId,
    sessionId,
    phase,
    seq: event.seq,
    previousSeq: asFiniteNumber(payload.previousSeq) ?? event.seq - 1,
    createdAt: asFiniteNumber(payload.createdAt) ?? event.ts ?? 0,
  } as SessionCheckpoint;
}

export function isCheckpointEvent(
  event: Pick<SessionEvent, "type"> | null | undefined
): boolean {
  return event?.type === SESSION_CHECKPOINT_EVENT;
}

function toolCallIdOf(event: SessionEvent): string | undefined {
  const payload = (event.payload ?? {}) as Record<string, any>;
  const call = payload.call as Record<string, any> | undefined;
  if (call && typeof call.id === "string" && call.id.length > 0) return call.id;
  if (typeof payload.callId === "string" && payload.callId.length > 0) {
    return payload.callId;
  }
  return undefined;
}

function toolNameOf(event: SessionEvent): string | undefined {
  const payload = (event.payload ?? {}) as Record<string, any>;
  const call = payload.call as Record<string, any> | undefined;
  if (call && typeof call.name === "string" && call.name.length > 0) {
    return call.name;
  }
  if (typeof payload.name === "string" && payload.name.length > 0) {
    return payload.name;
  }
  return undefined;
}

export class SessionCheckpointService {
  private readonly sessions: Pick<
    SessionLogService,
    "append" | "history" | "flush"
  >;
  private readonly bus?: EventBus;
  private readonly now: () => number;
  private disposers: Array<() => void> = [];
  private attached = false;

  constructor(options: SessionCheckpointServiceOptions) {
    if (!options?.sessions) {
      throw new HarnessError(
        "SessionCheckpointService requires a session log"
      );
    }
    this.sessions = options.sessions;
    this.bus = options.bus;
    this.now = options.now ?? Date.now;
  }

  get isAttached(): boolean {
    return this.attached;
  }

  attach(context?: Context<any>): () => void {
    if (!this.bus) {
      throw new HarnessError(
        "SessionCheckpointService cannot attach without an event bus"
      );
    }
    if (this.attached) return () => this.dispose();
    const bus = this.bus;
    const modelHandler: EventHandler<StepPreStepPayload> = async (
      payload,
      next
    ) => {
      if (!payload || !payload.sessionId) return next();
      await this.checkpoint(payload.sessionId, "model-request", {
        turnId: payload.turnId,
        step: payload.step,
        stepId: payload.stepId,
        model:
          typeof payload.model === "string"
            ? payload.model
            : (payload.model as { model?: string } | undefined)?.model,
        messageCount: payload.request?.messages?.length,
      });
      return next();
    };
    const toolHandler: EventHandler<ToolPipelineContext> = async (payload) => {
      const sessionId = payload?.sessionId;
      if (!sessionId) return;
      try {
        await this.checkpoint(sessionId, "tool-dispatch", {
          callId: payload.call?.id,
          tool: payload.call?.name ?? payload.tool?.name,
        });
      } catch (error) {
        return {
          ...payload,
          decision: {
            kind: "deny",
            reason:
              error instanceof Error
                ? `Session checkpoint failed before tool dispatch: ${error.message}`
                : "Session checkpoint failed before tool dispatch",
            code: "CHECKPOINT_FAILED",
          },
        };
      }
      return;
    };
    this.disposers.push(
      bus.register("agent/pre-step", "waterfall", modelHandler, context)
    );
    this.disposers.push(
      bus.register("tools/pre-execute", "bail", toolHandler, context)
    );
    this.attached = true;
    return () => this.dispose();
  }

  dispose(): void {
    while (this.disposers.length) {
      const dispose = this.disposers.pop();
      try {
        dispose?.();
      } catch {
        // Disposal is best-effort.
      }
    }
    this.attached = false;
  }

  async flush(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    return this.sessions.flush(sessionId, ...args);
  }

  async checkpoint(
    sessionId: string,
    phase: SessionCheckpointPhase,
    details: SessionCheckpointDetails = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionCheckpoint> {
    if (!sessionId) {
      throw new HarnessError("A session id is required for a checkpoint");
    }
    if (!isCheckpointPhase(phase)) {
      throw new HarnessError(
        `Unknown session checkpoint phase "${String(phase)}"`
      );
    }
    const previousSeq = await this.sessions.flush(sessionId, ...args);
    const createdAt = this.now();
    const payload: Record<string, unknown> = {
      checkpointId: randomUUID(),
      sessionId,
      phase,
      previousSeq,
      createdAt,
      ...details,
    };
    payload.sessionId = sessionId;
    payload.phase = phase;
    payload.previousSeq = previousSeq;
    payload.createdAt = createdAt;
    const event = await this.sessions.append(
      sessionId,
      SESSION_CHECKPOINT_EVENT,
      payload,
      ...args
    );
    const checkpoint = asSessionCheckpoint(event);
    if (!checkpoint) {
      throw new HarnessError(
        `Failed to persist the "${phase}" checkpoint for session "${sessionId}"`
      );
    }
    await this.sessions.flush(sessionId, ...args);
    return checkpoint;
  }

  async beginModelRequest(
    sessionId: string,
    details: SessionCheckpointDetails = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionCheckpoint> {
    return this.checkpoint(sessionId, "model-request", details, ...args);
  }

  async beginToolCall(
    sessionId: string,
    details: SessionCheckpointDetails = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionCheckpoint> {
    return this.checkpoint(sessionId, "tool-dispatch", details, ...args);
  }

  async stepBoundary(
    sessionId: string,
    details: SessionCheckpointDetails = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionCheckpoint> {
    return this.checkpoint(sessionId, "step-boundary", details, ...args);
  }

  async lastCheckpoint(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionCheckpoint | null> {
    const events = await this.sessions.history(sessionId, ...args);
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const checkpoint = asSessionCheckpoint(events[index]);
      if (checkpoint) return checkpoint;
    }
    return null;
  }

  async resume(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionResumePlan> {
    const events = await this.sessions.history(sessionId, ...args);
    const durableSeq = events.length
      ? events[events.length - 1].seq
      : -1;
    let checkpoint: SessionCheckpoint | null = null;
    for (let index = events.length - 1; index >= 0; index -= 1) {
      checkpoint = asSessionCheckpoint(events[index]);
      if (checkpoint) break;
    }

    const toolCalls = new Map<string, PendingToolCall>();
    const committed = new Set<string>();
    for (const event of events) {
      if (event.type === "tool/call") {
        const callId = toolCallIdOf(event);
        if (!callId) continue;
        const payload = (event.payload ?? {}) as Record<string, any>;
        toolCalls.set(callId, {
          callId,
          name: toolNameOf(event),
          seq: event.seq,
          turnId:
            typeof payload.turnId === "string" ? payload.turnId : undefined,
          stepId:
            typeof payload.stepId === "string" ? payload.stepId : undefined,
        });
      } else if (event.type === "tool/result") {
        const callId = toolCallIdOf(event);
        if (callId) committed.add(callId);
      }
    }

    const pendingToolCalls = [...toolCalls.values()].filter(
      (call) => !committed.has(call.callId)
    );

    let pendingModelRequest = checkpoint?.phase === "model-request";
    if (pendingModelRequest && checkpoint) {
      const settled = events.some(
        (event) =>
          event.seq > checkpoint!.seq &&
          (event.type === "assistant/message" ||
            event.type === "step/end" ||
            event.type === "turn/end")
      );
      pendingModelRequest = !settled;
    }

    return {
      sessionId,
      checkpoint,
      durableSeq,
      nextSeq: durableSeq + 1,
      eventCount: events.length,
      pendingModelRequest,
      pendingToolCalls,
      committedToolCallIds: [...committed],
    };
  }

  async recoverInterruptedToolCalls(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent[]> {
    const plan = await this.resume(sessionId, ...args);
    const recovered: SessionEvent[] = [];
    for (const call of plan.pendingToolCalls) {
      const message = {
        id: call.callId,
        role: "tool" as const,
        name: call.name,
        tool_call_id: call.callId,
        content: `Error: tool outcome unknown after restart for "${call.name ?? call.callId}"; not replayed`,
      };
      const event = await this.sessions.append(
        sessionId,
        "tool/result",
        {
          call: { id: call.callId, name: call.name, args: {} },
          result: {
            callId: call.callId,
            name: call.name,
            content: message.content,
            isError: true,
            error: {
              message: "tool outcome unknown after restart",
              info: { name: "ToolOutcomeUnknown" },
            },
            recovered: true,
          },
          message,
          recovered: true,
        },
        ...args
      );
      recovered.push(event);
    }
    if (recovered.length > 0) {
      await this.sessions.flush(sessionId, ...args);
    }
    return recovered;
  }
}
