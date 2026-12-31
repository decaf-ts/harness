import {
  GraphExecutionEventType,
  isGraphRunTerminalEventType,
} from "@decaf-ts/as-graph/shared";
import type { GraphRunEventEnvelope } from "@decaf-ts/as-graph/shared";
import type { HarnessSessionEvent, HarnessSseFrame } from "../services/harness-api.client";

/** One tool call tracked while a step streams. */
export interface HarnessToolState {
  id: string;
  name: string;
  input?: unknown;
  status: "queued" | "running" | "succeeded" | "failed";
  output?: unknown;
  error?: string;
}

/**
 * Wire vocabulary of the harness runtime, kept out of the UI contract.
 *
 * `text` and `reasoning` are per-step buffers: they reset on `step/start` so
 * each step's assistant parts get distinct ids and never duplicate a previous
 * step's content. `step` is the current numeric step index within the turn.
 */
export interface HarnessTurnState {
  text: string;
  reasoning: string;
  step: number;
  turnId?: string;
}

/** Envelopes produced by folding one harness event. */
export interface HarnessFoldResult {
  envelopes: GraphRunEventEnvelope[];
  terminal: GraphRunEventEnvelope | null;
}

/** Extracts the provider failure message from a failed `turn/end` payload. */
function failureMessageOf(data: Record<string, any>): string {
  const error = data["error"];
  if (typeof error === "string" && error.length > 0) return error;
  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>)["message"];
    if (typeof message === "string" && message.length > 0) return message;
  }
  const message = data["message"];
  if (typeof message === "string" && message.length > 0) return message;
  return "Agent turn failed";
}

/**
 * Folds harness SSE frames and durable session events into the
 * `GraphRunEventEnvelope` vocabulary the for-angular agent chat already
 * understands.
 *
 * This is the AI-SDK-compatible boundary: the server keeps its own harness
 * frame shape, while the UI only ever sees the standard run envelope stream.
 */
export class HarnessTurnFolder {
  private sequence = 0;
  private state: HarnessTurnState = { text: "", reasoning: "", step: 0 };
  private tools = new Map<string, HarnessToolState>();
  /** Durable id of the `assistant/message` event whose content is folded next. */
  private durableMessageId?: string;

  constructor(
    private readonly runId: string,
    private readonly workflowId: string = "harness",
  ) {}

  /**
   * Fold one live SSE frame.
   * @summary The durable `session/event` frame of an assistant message comes before its live
   * `assistant/message` frame; it produces no envelope and only gives the live one its durable id.
   */
  foldFrame(frame: HarnessSseFrame): HarnessFoldResult {
    if (frame.channel === "session/event") {
      this.rememberDurableId(frame.data as Partial<HarnessSessionEvent>);
      return { envelopes: [], terminal: null };
    }
    return this.foldEvent(frame.channel, frame.data);
  }

  /** Fold one durable session event (used for replay). */
  foldSessionEvent(event: HarnessSessionEvent): HarnessFoldResult {
    this.rememberDurableId(event);
    return this.foldEvent(event.type, {
      ...(event.payload ?? {}),
      ts: event.ts,
    });
  }

  /** Build the terminal envelope for a stream failure. */
  failureEnvelope(message: string): GraphRunEventEnvelope {
    return {
      ...this.envelope(GraphExecutionEventType.WORKFLOW_FAILED, { message }, {}),
      error: { message, name: "EventStreamError" },
    } as GraphRunEventEnvelope;
  }

  /** Build the terminal envelope for a client-requested cancellation. */
  cancelEnvelope(): GraphRunEventEnvelope {
    return this.envelope(
      GraphExecutionEventType.WORKFLOW_CANCELLED,
      { status: "cancelled", reason: "client" },
      {},
    );
  }

  private rememberDurableId(event: Partial<HarnessSessionEvent> | undefined): void {
    if (event?.type === "assistant/message" && typeof event.id === "string") {
      this.durableMessageId = event.id;
    }
  }

  private foldEvent(type: string, data: Record<string, any>): HarnessFoldResult {
    switch (type) {
      case "turn/start":
        this.state = { text: "", reasoning: "", step: 0, turnId: data["turnId"] };
        this.tools.clear();
        return this.single(
          GraphExecutionEventType.WORKFLOW_STARTED,
          {
            turnId: data["turnId"],
            inputId: data["inputId"],
            model: data["model"],
            agentId: data["agentId"],
          },
          data,
        );

      case "step/start":
        this.state = {
          ...this.state,
          text: "",
          reasoning: "",
          step:
            typeof data["step"] === "number"
              ? (data["step"] as number)
              : this.state.step + 1,
        };
        this.tools.clear();
        return this.single(
          GraphExecutionEventType.NODE_QUEUED,
          {
            stepId: data["stepId"],
            step: data["step"],
          },
          data,
        );

      case "step/end":
        return this.single(
          GraphExecutionEventType.NODE_COMPLETED,
          {
            stepId: data["stepId"],
            step: data["step"],
            finishReason: data["finishReason"],
            cancelled: data["cancelled"],
          },
          data,
        );

      case "request/header": {
        if (!this.state.text && !this.state.reasoning) {
          return { envelopes: [], terminal: null };
        }
        this.state = { ...this.state, text: "", reasoning: "" };
        return this.single(
          GraphExecutionEventType.NODE_OUTPUT,
          {
            messageId: this.messageId(),
            response: "",
            restart: true,
            streaming: true,
            parts: [],
          },
          data,
        );
      }

      case "llm/stream":
        return this.foldStreamChunk(data);

      case "assistant/message":
        return this.foldAssistantMessage(data);

      case "tool/call": {
        const call = (data["call"] ?? {}) as Record<string, any>;
        const id = String(call["id"] ?? "");
        if (id) {
          this.upsertTool(id, String(call["name"] ?? "tool"), {
            input: data["arguments"] ?? call["args"],
            status: "running",
          });
        }
        const event = this.single(
          GraphExecutionEventType.GRAPH_RUN_LOG,
          {
            level: "info",
            message: `Tool call: ${String(call["name"] ?? "tool")}`,
            tool: data["call"],
            arguments: data["arguments"],
          },
          data,
        );
        return this.withToolParts(event, data);
      }

      case "tool/result": {
        const result = (data["result"] ?? {}) as Record<string, any>;
        const call = (data["call"] ?? {}) as Record<string, any>;
        const id = String(result["callId"] ?? call["id"] ?? "");
        if (id) {
          const failed = result["isError"] === true;
          const errorMessage = result["error"]?.message ?? result["content"];
          this.upsertTool(id, String(result["name"] ?? call["name"] ?? "tool"), {
            input: call["args"],
            status: failed ? "failed" : "succeeded",
            ...(failed
              ? { error: String(errorMessage ?? "Tool failed") }
              : { output: result["content"] }),
          });
        }
        const event = this.single(
          GraphExecutionEventType.GRAPH_RUN_LOG,
          {
            level: result["isError"] ? "error" : "info",
            message: `Tool result: ${String(result["name"] ?? "tool")}`,
            result: data["result"],
          },
          data,
        );
        return this.withToolParts(event, data);
      }

      case "skills/catalog-update":
        return this.single(
          GraphExecutionEventType.GRAPH_RUN_LOG,
          {
            level: "debug",
            message: "Skill catalog updated",
            skills: data["catalog"],
            digest: data["digest"],
          },
          data,
        );

      case "turn/end": {
        const status = data["status"];
        const cancelled = status === "cancelled";
        const failed = status === "error" || status === "failed";
        if (failed) {
          const message = failureMessageOf(data);
          const envelope = {
            ...this.envelope(
              GraphExecutionEventType.WORKFLOW_FAILED,
              {
                status,
                steps: data["steps"],
                finishReason: data["finishReason"],
                usage: data["usage"],
                message,
              },
              data,
            ),
            error: { message, name: "AgentTurnError" },
          } as GraphRunEventEnvelope;
          return { envelopes: [envelope], terminal: envelope };
        }
        const envelope = this.envelope(
          cancelled
            ? GraphExecutionEventType.WORKFLOW_CANCELLED
            : GraphExecutionEventType.WORKFLOW_COMPLETED,
          {
            status,
            steps: data["steps"],
            finishReason: data["finishReason"],
            usage: data["usage"],
          },
          data,
        );
        return { envelopes: [envelope], terminal: envelope };
      }

      case "agent/turn-stopping":
        return this.single(
          GraphExecutionEventType.GRAPH_RUN_LOG,
          {
            level: "debug",
            message: "Agent turn stopping",
            steps: data["steps"],
            finishReason: data["finishReason"],
          },
          data,
        );

      default:
        return { envelopes: [], terminal: null };
    }
  }

  private foldStreamChunk(data: Record<string, any>): HarnessFoldResult {
    const chunk = data["chunk"] as Record<string, any> | undefined;
    if (!chunk || typeof chunk !== "object") {
      return { envelopes: [], terminal: null };
    }
    if (chunk["type"] === "text-delta" && typeof chunk["text"] === "string") {
      this.state.text += chunk["text"];
      return this.single(
        GraphExecutionEventType.NODE_OUTPUT,
        {
          messageId: this.messageId(),
          response: this.state.text,
          streaming: true,
          parts: this.parts(true),
        },
        data,
      );
    }
    if (chunk["type"] === "reasoning-delta" && typeof chunk["text"] === "string") {
      this.state.reasoning += chunk["text"];
      return this.single(
        GraphExecutionEventType.NODE_OUTPUT,
        {
          messageId: this.messageId(),
          response: this.state.text,
          streaming: true,
          parts: this.parts(true),
        },
        data,
      );
    }
    return { envelopes: [], terminal: null };
  }

  private foldAssistantMessage(data: Record<string, any>): HarnessFoldResult {
    const message = (data["message"] ?? {}) as Record<string, any>;
    const content = message["content"];
    const blocks = Array.isArray(content) ? content : [];
    const text = blocks.length
      ? blocks
          .filter((block) => block && block["type"] === "text")
          .map((block) => String(block["text"] ?? ""))
          .join("")
      : typeof content === "string"
        ? content
        : "";
    const reasoning = blocks
      .filter((block) => block && block["type"] === "reasoning")
      .map((block) => String(block["text"] ?? ""))
      .join("");
    blocks
      .filter((block) => block && block["type"] === "tool-call")
      .forEach((block, index) => {
        const id = String(block["id"] ?? `${this.messageId()}:tool-${index}`);
        this.upsertTool(id, String(block["name"] ?? "tool"), {
          input: block["arguments"],
          status: "queued",
        });
      });
    this.state = {
      ...this.state,
      text: text || this.state.text,
      reasoning: reasoning || this.state.reasoning,
    };
    const durableMessageId = this.durableMessageId;
    this.durableMessageId = undefined;
    const author = this.authorOf(data);
    return this.single(
      GraphExecutionEventType.NODE_OUTPUT,
      {
        messageId: this.messageId(),
        ...(durableMessageId ? { durableMessageId } : {}),
        ...(author ? { author } : {}),
        ...(data["interrupted"] === true ? { interrupted: true } : {}),
        response: this.state.text,
        streaming: false,
        parts: this.parts(false, blocks),
      },
      data,
    );
  }

  /** Agent that wrote the message, when the event names one: its `source.kind` is `agent`. */
  private authorOf(data: Record<string, unknown>): { id: string; name: string; taskId?: string } | undefined {
    const source = data["source"];
    if (!source || typeof source !== "object" || Array.isArray(source)) return undefined;
    const record = source as Record<string, unknown>;
    if (record["kind"] !== "agent") return undefined;
    const id = record["agentProfileId"];
    const name = record["name"];
    if (typeof id !== "string" || !id.length || typeof name !== "string" || !name.length) return undefined;
    const taskId = record["taskId"];
    return { id, name, ...(typeof taskId === "string" && taskId.length ? { taskId } : {}) };
  }

  private parts(
    streaming: boolean,
    blocks: Record<string, any>[] = [],
  ): Record<string, any>[] {
    const parts: Record<string, any>[] = [];
    if (this.state.reasoning) {
      parts.push({
        id: `${this.messageId()}:reasoning:${this.state.step}`,
        kind: "reasoning",
        content: this.state.reasoning,
        streaming,
      });
    }
    if (this.state.text) {
      parts.push({
        id: `${this.messageId()}:text:${this.state.step}`,
        kind: "text",
        text: this.state.text,
        streaming,
      });
    }
    blocks
      .filter((block) => block && block["type"] === "tool-call")
      .forEach((block, index) => {
        const id = String(block["id"] ?? `${this.messageId()}:tool-${index}`);
        const tracked = this.tools.get(id);
        parts.push(
          tracked
            ? this.toolPart(tracked)
            : {
                id,
                kind: "tool",
                name: String(block["name"] ?? "tool"),
                status: "queued",
                input: block["arguments"],
              },
        );
      });
    return parts;
  }

  private messageId(): string {
    return `${this.runId}:assistant`;
  }

  private upsertTool(
    id: string,
    name: string,
    patch: Partial<Omit<HarnessToolState, "id" | "name">>,
  ): void {
    const current = this.tools.get(id) ?? {
      id,
      name,
      status: "queued" as const,
    };
    const next: HarnessToolState = {
      ...current,
      name: current.name || name,
      status: patch.status ?? current.status,
    };
    if (patch.input !== undefined) next.input = patch.input;
    if (patch.output !== undefined) next.output = patch.output;
    if (patch.error !== undefined) next.error = patch.error;
    this.tools.set(id, next);
  }

  private toolPart(tool: HarnessToolState): Record<string, any> {
    return {
      id: tool.id,
      kind: "tool",
      name: tool.name,
      status: tool.status,
      ...(tool.input !== undefined ? { input: tool.input } : {}),
      ...(tool.output !== undefined ? { output: tool.output } : {}),
      ...(tool.error !== undefined ? { error: tool.error } : {}),
    };
  }

  private withToolParts(result: HarnessFoldResult, data: Record<string, any>): HarnessFoldResult {
    const parts = Array.from(this.tools.values()).map((tool) => this.toolPart(tool));
    if (!parts.length) return result;
    const call = this.single(
      GraphExecutionEventType.NODE_OUTPUT,
      {
        messageId: this.messageId(),
        streaming: true,
        parts,
      },
      data,
    );
    return {
      envelopes: [...result.envelopes, ...call.envelopes],
      terminal: result.terminal ?? call.terminal,
    };
  }

  private single(
    type: GraphExecutionEventType,
    payload: Record<string, any>,
    data: Record<string, any>,
  ): HarnessFoldResult {
    const envelope = this.envelope(type, payload, data);
    return {
      envelopes: [envelope],
      terminal: isGraphRunTerminalEventType(envelope.type) ? envelope : null,
    };
  }

  private envelope(
    type: GraphExecutionEventType,
    payload: Record<string, any>,
    data: Record<string, any>,
  ): GraphRunEventEnvelope {
    this.sequence += 1;
    const timestampOf = data["ts"];
    return {
      runId: this.runId,
      workflowId: this.workflowId,
      sequence: this.sequence,
      type,
      timestamp:
        typeof timestampOf === "number" && Number.isFinite(timestampOf)
          ? new Date(timestampOf).toISOString()
          : new Date().toISOString(),
      ...(this.state.turnId ? { nodeId: this.state.turnId } : {}),
      payload: payload as GraphRunEventEnvelope["payload"],
    };
  }
}
