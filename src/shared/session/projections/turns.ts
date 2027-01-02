import type { SessionEvent } from "../models";
import { asUsage, toFiniteNumber } from "./helpers";
import type {
  ProjectSessionOptions,
  SessionTurnError,
  SessionTurnProjection,
  TokenUsageBuckets,
} from "./interfaces";
import { eventTurnId } from "./tokens";
import type { SessionTurnStatus, TurnPanelEntry } from "./types";

interface MutableTurn {
  turnId: string;
  inputId?: string;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  status: SessionTurnStatus;
  error?: SessionTurnError;
  model?: string;
  provider?: string;
  usage: TokenUsageBuckets;
  steps: number;
  entries: TurnPanelEntry[];
  closed: boolean;
  toolEntries: Map<string, TurnPanelEntry>;
}

/**
 * @description Formats a turn duration for the timer header
 * @summary Floors to whole seconds with a one second minimum, then renders
 * `Ns`, `Nm Ns` or `Nh Nm` without leading zeros (`400` -> `1s`, `3400` ->
 * `3s`, `65000` -> `1m 5s`, `3720000` -> `1h 2m`).
 * @param {number} durationMs - Duration in milliseconds.
 * @return {string} the display duration.
 * @function formatTurnDuration
 * @category Session
 */
export function formatTurnDuration(durationMs: number): string {
  const ms = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const totalSeconds = Math.max(1, Math.floor(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (totalMinutes < 60) {
    return seconds > 0 ? `${totalMinutes}m ${seconds}s` : `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function emptyTurnUsage(): TokenUsageBuckets {
  return { inputTokens: 0, outputTokens: 0 };
}

function addUsageBuckets(
  base: TokenUsageBuckets,
  extra: TokenUsageBuckets
): TokenUsageBuckets {
  const next: TokenUsageBuckets = {
    inputTokens: base.inputTokens + extra.inputTokens,
    outputTokens: base.outputTokens + extra.outputTokens,
  };
  const totalTokens = toFiniteNumber(base.totalTokens) ?? 0;
  const extraTotal = toFiniteNumber(extra.totalTokens) ?? 0;
  if (base.totalTokens !== undefined || extra.totalTokens !== undefined) {
    next.totalTokens = totalTokens + extraTotal;
  }
  const cacheRead = base.cacheReadTokens ?? 0;
  const extraCacheRead = extra.cacheReadTokens ?? 0;
  if (base.cacheReadTokens !== undefined || extra.cacheReadTokens !== undefined) {
    next.cacheReadTokens = cacheRead + extraCacheRead;
  }
  const cacheWrite = base.cacheWriteTokens ?? 0;
  const extraCacheWrite = extra.cacheWriteTokens ?? 0;
  if (base.cacheWriteTokens !== undefined || extra.cacheWriteTokens !== undefined) {
    next.cacheWriteTokens = cacheWrite + extraCacheWrite;
  }
  const reasoning = base.reasoningTokens ?? 0;
  const extraReasoning = extra.reasoningTokens ?? 0;
  if (base.reasoningTokens !== undefined || extra.reasoningTokens !== undefined) {
    next.reasoningTokens = reasoning + extraReasoning;
  }
  return next;
}

function sectionProducer(name: string, text: string): string {
  if (name.startsWith("harness:context:instructions:")) {
    const match = /^Instructions from ([^\n]+)/.exec(text);
    if (match && match[1].trim().length > 0) return match[1].trim();
    const parts = name.split(":");
    return parts[parts.length - 1] || name;
  }
  if (name === "harness:context:time") return "time-context";
  if (name.startsWith("harness:")) return "runtime-context";
  if (name.includes(":") && !name.startsWith("plan:")) return "runtime-context";
  const parts = name.split(":");
  return parts[parts.length - 1] || name;
}

function textOfContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => block && block["type"] === "text")
    .map((block) => String(block["text"] ?? ""))
    .join("");
}

function turnEndError(payload: Record<string, any>): SessionTurnError | undefined {
  const error = payload["error"];
  if (typeof error === "string" && error.length > 0) return { message: error };
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const message = record["message"];
    if (typeof message === "string" && message.length > 0) {
      return {
        ...(typeof record["name"] === "string" && record["name"].length > 0
          ? { name: record["name"] }
          : {}),
        message,
      };
    }
  }
  return undefined;
}

/**
 * @description Project a session log into turn views
 * @summary One pure fold shared by the live chat and a reopened session. Each
 * `turn/start` opens a turn; `turn/end` maps `done` to `completed`, `cancelled`
 * to `stopped` and `failed`/`error` to `failed`. A later `turn/start` that
 * replaces an unclosed turn marks it `failed` with no error, until an event that
 * names the replaced turn shows that both overlap; `options.liveTurnId` is never
 * replaced. An unclosed tail stays `live`. Entries are appended in log order; a `request/header` appends
 * a `request` entry carrying the header and bounded request snapshot.
 * @param {readonly SessionEvent[]} events - durable log or normalized live events.
 * @param {ProjectSessionOptions} options - session identity, and the turn known to run.
 * @return {SessionTurnProjection[]} the projected turns in start order.
 * @function projectSessionTurns
 * @category Session
 */
export function projectSessionTurns(
  events: readonly SessionEvent[],
  options: ProjectSessionOptions
): SessionTurnProjection[] {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  const turns: MutableTurn[] = [];
  const byId = new Map<string, MutableTurn>();
  let latest: MutableTurn | undefined;

  const closeReplaced = (endedAt: number): void => {
    const current = latest;
    if (!current || current.closed || current.turnId === options.liveTurnId) return;
    current.status = "failed";
    current.endedAt = endedAt;
    current.durationMs = Math.max(1000, endedAt - current.startedAt);
    current.closed = true;
  };

  for (const event of ordered) {
    if (!event || typeof event.seq !== "number") continue;
    const payload = (event.payload ?? {}) as Record<string, any>;
    const ts = Number.isFinite(event.ts) ? event.ts : 0;

    if (event.type === "turn/start") {
      closeReplaced(ts);
      const selection = payload["model"];
      const model =
        typeof selection === "string"
          ? selection
          : selection && typeof selection === "object" && typeof selection["model"] === "string"
            ? selection["model"]
            : undefined;
      const provider =
        selection && typeof selection === "object" && typeof selection["provider"] === "string"
          ? selection["provider"]
          : undefined;
      const turn: MutableTurn = {
        turnId:
          typeof payload["turnId"] === "string" && payload["turnId"].length > 0
            ? payload["turnId"]
            : `turn-${event.seq}`,
        ...(typeof payload["inputId"] === "string" && payload["inputId"].length > 0
          ? { inputId: payload["inputId"] }
          : {}),
        startedAt: ts,
        status: "live",
        ...(model ? { model } : {}),
        ...(provider ? { provider } : {}),
        usage: emptyTurnUsage(),
        steps: 0,
        entries: [],
        closed: false,
        toolEntries: new Map<string, TurnPanelEntry>(),
      };
      turns.push(turn);
      byId.set(turn.turnId, turn);
      latest = turn;
      continue;
    }

    if (!latest) continue;
    const named = eventTurnId(event);
    const owner = named === undefined ? undefined : byId.get(named);
    // An event of a turn that is not in the log belongs to none.
    if (!owner && typeof payload["turnId"] === "string" && payload["turnId"].length > 0) continue;
    const current: MutableTurn = owner ?? latest;
    if (current !== latest && current.closed && current.status === "failed" && !current.error) {
      // Replaced, and still writing: the two turns overlap.
      current.closed = false;
      current.status = "live";
      current.endedAt = undefined;
      current.durationMs = undefined;
    }

    switch (event.type) {
      case "step/start":
        current.steps += 1;
        break;
      case "user/message": {
        const text = textOfContent(payload["content"] ?? payload["message"]?.["content"]);
        current.entries.push({
          kind: "input",
          seq: event.seq,
          title: "Input",
          ...(text.length > 0 ? { text } : {}),
        });
        break;
      }
      case "system/message": {
        const message = payload["message"] as Record<string, any> | undefined;
        const content = textOfContent(message?.["content"]);
        const sections = Array.isArray(payload["sections"])
          ? (payload["sections"] as Array<Record<string, any>>)
          : undefined;
        if (sections && sections.length > 0) {
          for (const raw of sections) {
            const name = typeof raw?.["name"] === "string" ? raw["name"] : "";
            const text = typeof raw?.["text"] === "string" ? raw["text"] : "";
            current.entries.push({
              kind: "context",
              seq: event.seq,
              title: sectionProducer(name, text),
              text,
              data: { name },
            });
          }
        } else {
          current.entries.push({
            kind: "system",
            seq: event.seq,
            title: "System prompt",
            text: content,
          });
        }
        break;
      }
      case "context/latest-reminder": {
        const text =
          typeof payload["message"] === "string" && payload["message"].length > 0
            ? payload["message"]
            : typeof payload["line"] === "string"
              ? payload["line"]
              : "";
        current.entries.push({
          kind: "context",
          seq: event.seq,
          title: "latest-reminder",
          text,
        });
        break;
      }
      case "skills/catalog-update": {
        const message = payload["message"] as Record<string, any> | undefined;
        current.entries.push({
          kind: "skills",
          seq: event.seq,
          title: "skill-catalog",
          text: textOfContent(message?.["content"] ?? payload["content"]),
        });
        break;
      }
      case "request/header": {
        const header = payload["header"];
        const request = payload["request"];
        current.entries.push({
          kind: "request",
          seq: event.seq,
          title: "Request",
          text: JSON.stringify({ header, request }, null, 2),
          data: { header, request },
        });
        break;
      }
      case "assistant/message": {
        const message = payload["message"] as Record<string, any> | undefined;
        const blocks = Array.isArray(message?.["content"])
          ? (message!["content"] as Array<Record<string, any>>)
          : [];
        for (const block of blocks) {
          if (
            block &&
            block["type"] === "reasoning" &&
            typeof block["text"] === "string" &&
            block["text"].length > 0
          ) {
            current.entries.push({
              kind: "reasoning",
              seq: event.seq,
              title: "Thinking",
              text: block["text"],
            });
          }
        }
        const usage = asUsage(payload["usage"]);
        if (usage) current.usage = addUsageBuckets(current.usage, usage);
        if (typeof payload["model"] === "string" && payload["model"].length > 0) {
          current.model = payload["model"];
        }
        if (typeof payload["provider"] === "string" && payload["provider"].length > 0) {
          current.provider = payload["provider"];
        }
        break;
      }
      case "tool/call": {
        const call = (payload["call"] ?? {}) as Record<string, any>;
        const callId =
          typeof call["id"] === "string" && call["id"].length > 0
            ? call["id"]
            : typeof payload["callId"] === "string"
              ? payload["callId"]
              : undefined;
        const name = typeof call["name"] === "string" ? call["name"] : "tool";
        const args = payload["arguments"] !== undefined ? payload["arguments"] : call["args"];
        const entry: TurnPanelEntry = {
          kind: "tool",
          seq: event.seq,
          title: name,
          data: {
            ...(callId ? { callId } : {}),
            name,
            ...(args !== undefined ? { arguments: args } : {}),
          },
        };
        current.entries.push(entry);
        if (callId) current.toolEntries.set(callId, entry);
        break;
      }
      case "tool/result": {
        const result = (payload["result"] ?? payload) as Record<string, any>;
        const call = (payload["call"] ?? {}) as Record<string, any>;
        const callId =
          typeof result["callId"] === "string" && result["callId"].length > 0
            ? result["callId"]
            : typeof call["id"] === "string" && call["id"].length > 0
              ? call["id"]
              : typeof payload["callId"] === "string"
                ? payload["callId"]
                : undefined;
        const content =
          typeof result["content"] === "string"
            ? result["content"]
            : typeof payload["content"] === "string"
              ? payload["content"]
              : "";
        const isError = result["isError"] === true || payload["isError"] === true;
        const errorMessage =
          typeof result["error"]?.message === "string"
            ? result["error"].message
            : isError && content.length > 0
              ? content
              : undefined;
        // A result names no turn: its call does, in the latest one or in one that overlaps it.
        const entry = callId
          ? (current.toolEntries.get(callId) ??
            turns.find((turn) => !turn.closed && turn.toolEntries.has(callId))?.toolEntries.get(callId))
          : undefined;
        if (entry) {
          const data = (entry.data ?? {}) as Record<string, unknown>;
          entry.data = {
            ...data,
            result: content,
            isError,
            ...(errorMessage ? { error: errorMessage } : {}),
          };
        } else {
          current.entries.push({
            kind: "tool",
            seq: event.seq,
            title: typeof result["name"] === "string" ? result["name"] : "tool",
            data: {
              ...(callId ? { callId } : {}),
              result: content,
              isError,
              ...(errorMessage ? { error: errorMessage } : {}),
            },
          });
        }
        break;
      }
      case "turn/end": {
        const status = payload["status"];
        current.status =
          status === "cancelled"
            ? "stopped"
            : status === "failed" || status === "error"
              ? "failed"
              : "completed";
        current.endedAt = ts;
        current.durationMs = Math.max(1000, ts - current.startedAt);
        if (typeof payload["steps"] === "number" && Number.isFinite(payload["steps"])) {
          current.steps = payload["steps"];
        }
        const endUsage = asUsage(payload["usage"]);
        if (endUsage) current.usage = { ...endUsage };
        if (current.status === "failed") {
          const error = turnEndError(payload);
          if (error) current.error = error;
        }
        current.entries.push({
          kind: "usage",
          seq: event.seq,
          title: "Usage",
          data: {
            inputTokens: current.usage.inputTokens,
            outputTokens: current.usage.outputTokens,
            ...(current.usage.cacheReadTokens !== undefined
              ? { cacheReadTokens: current.usage.cacheReadTokens }
              : {}),
            ...(current.usage.cacheWriteTokens !== undefined
              ? { cacheWriteTokens: current.usage.cacheWriteTokens }
              : {}),
            ...(current.model ? { model: current.model } : {}),
            ...(current.provider ? { provider: current.provider } : {}),
          },
        });
        current.closed = true;
        break;
      }
      default:
        break;
    }
  }

  return turns.map((turn) => ({
    turnId: turn.turnId,
    ...(turn.inputId ? { inputId: turn.inputId } : {}),
    startedAt: turn.startedAt,
    ...(turn.endedAt !== undefined ? { endedAt: turn.endedAt } : {}),
    ...(turn.durationMs !== undefined ? { durationMs: turn.durationMs } : {}),
    status: turn.status,
    ...(turn.error ? { error: turn.error } : {}),
    ...(turn.model ? { model: turn.model } : {}),
    ...(turn.provider ? { provider: turn.provider } : {}),
    usage: { ...turn.usage },
    steps: turn.steps,
    entries: turn.entries.map((entry) => ({ ...entry })),
  }));
}
