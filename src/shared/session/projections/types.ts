import type { TokenUsageBuckets } from "./interfaces";

export type TokenMeasurementBaseline =
  | { kind: "none"; tokens: 0 }
  | { kind: "estimated"; tokens: number }
  | {
      kind: "usage";
      tokens: number;
      usage: Readonly<TokenUsageBuckets>;
    };

/**
 * @description One row of a projected turn panel
 * @summary Kind selects how the chat renders the row: `input` is the user
 * message, `system` the legacy system prompt fallback, `context` an injected
 * context section or reminder, `skills` a skill catalog update, `reasoning`
 * model reasoning, `tool` a tool call with its result, `usage` the turn's
 * token and model summary, and `request` the recorded `request/header`
 * snapshot (header plus bounded request).
 * @typedef TurnPanelEntry
 * @category Session
 */
export type TurnPanelEntry = {
  kind:
    | "input"
    | "system"
    | "context"
    | "skills"
    | "reasoning"
    | "tool"
    | "usage"
    | "request";
  /** Log sequence number of the event that produced the entry. */
  seq: number;
  /** Display title (producer name for context rows, tool name for tool rows). */
  title: string;
  /** Exact injected text, message content or reasoning text when applicable. */
  text?: string;
  /** Structured row data (tool call details, usage buckets, section metadata). */
  data?: unknown;
};

/**
 * @description Lifecycle status of a projected turn
 * @typedef SessionTurnStatus
 * @category Session
 */
export type SessionTurnStatus = "live" | "completed" | "stopped" | "failed";

/**
 * @description Settlement status of one projected command row
 * @typedef SessionCommandStatus
 * @category Session
 */
export type SessionCommandStatus = "running" | "success" | "error";
