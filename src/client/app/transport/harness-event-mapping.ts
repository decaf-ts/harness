import {
  GraphExecutionEventType,
  isGraphRunTerminalEventType,
} from "@decaf-ts/as-graph/shared";
import type { GraphRunEventEnvelope } from "@decaf-ts/as-graph/shared";
import type { HarnessSessionEvent, HarnessSseFrame } from "../services/harness-api.client";

/** Wire vocabulary of the harness runtime, kept out of the UI contract. */
export interface HarnessTurnState {
  text: string;
  reasoning: string;
  turnId?: string;
}

/** Envelopes produced by folding one harness event. */
export interface HarnessFoldResult {
  envelopes: GraphRunEventEnvelope[];
  terminal: GraphRunEventEnvelope | null;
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
  private state: HarnessTurnState = { text: "", reasoning: "" };

  constructor(
    private readonly runId: string,
    private readonly workflowId: string = "harness",
  ) {}

  /** Fold one live SSE frame. */
  foldFrame(frame: HarnessSseFrame): HarnessFoldResult {
    if (frame.channel === "session/event") {
      return { envelopes: [], terminal: null };
    }
    return this.foldEvent(frame.channel, frame.data);
  }

  /** Fold one durable session event (used for replay). */
  foldSessionEvent(event: HarnessSessionEvent): HarnessFoldResult {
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

  private foldEvent(type: string, data: Record<string, any>): HarnessFoldResult {
    switch (type) {
      case "turn/start":
        this.state = { text: "", reasoning: "", turnId: data["turnId"] };
        return this.single(
          GraphExecutionEventType.WORKFLOW_STARTED,
          {
            turnId: data["turnId"],
            model: data["model"],
            agentId: data["agentId"],
          },
          data,
        );

      case "step/start":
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

      case "llm/stream":
        return this.foldStreamChunk(data);

      case "assistant/message":
        return this.foldAssistantMessage(data);

      case "tool/call":
        return this.single(
          GraphExecutionEventType.GRAPH_RUN_LOG,
          {
            level: "info",
            message: `Tool call: ${String(data["call"]?.name ?? "tool")}`,
            tool: data["call"],
            arguments: data["arguments"],
          },
          data,
        );

      case "tool/result":
        return this.single(
          GraphExecutionEventType.GRAPH_RUN_LOG,
          {
            level: data["result"]?.isError ? "error" : "info",
            message: `Tool result: ${String(data["result"]?.name ?? "tool")}`,
            result: data["result"],
          },
          data,
        );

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
        const cancelled = data["status"] === "cancelled";
        const envelope = this.envelope(
          cancelled
            ? GraphExecutionEventType.WORKFLOW_CANCELLED
            : GraphExecutionEventType.WORKFLOW_COMPLETED,
          {
            status: data["status"],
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
    this.state = {
      ...this.state,
      text: text || this.state.text,
      reasoning: reasoning || this.state.reasoning,
    };
    return this.single(
      GraphExecutionEventType.NODE_OUTPUT,
      {
        messageId: this.messageId(),
        response: this.state.text,
        streaming: false,
        parts: this.parts(false, blocks),
      },
      data,
    );
  }

  private parts(
    streaming: boolean,
    blocks: Array<Record<string, any>> = [],
  ): Array<Record<string, any>> {
    const parts: Array<Record<string, any>> = [];
    if (this.state.reasoning) {
      parts.push({
        id: `${this.messageId()}:reasoning`,
        kind: "reasoning",
        content: this.state.reasoning,
        streaming,
      });
    }
    if (this.state.text) {
      parts.push({
        id: `${this.messageId()}:text`,
        kind: "text",
        text: this.state.text,
        streaming,
      });
    }
    blocks
      .filter((block) => block && block["type"] === "tool-call")
      .forEach((block, index) => {
        parts.push({
          id: String(block["id"] ?? `${this.messageId()}:tool-${index}`),
          kind: "tool",
          name: String(block["name"] ?? "tool"),
          status: "queued",
          input: block["arguments"],
        });
      });
    return parts;
  }

  private messageId(): string {
    return `${this.runId}:assistant`;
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
