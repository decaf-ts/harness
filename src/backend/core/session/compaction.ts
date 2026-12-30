import { sessionEventTypes, type LlmMessage, type LlmRole } from "../../../shared/session/models";

export const COMPACTION_EVENT_TYPE = "session/compacted";

export type CompactionReason = "threshold" | "overflow" | "manual";

export interface CompactionEventPayload {
  compactionId: string;
  sessionId: string;
  reason: CompactionReason;
  strategy: string;
  summary: string;
  summaryMessage: LlmMessage;
  coveredFromSeq: number;
  coveredToSeq: number;
  coveredMessageCount: number;
  retainedMessageCount: number;
  tokensBefore: number;
  tokensAfter: number;
  thresholdTokens?: number;
  contextWindow?: number;
  model?: string;
  createdAt: number;
}

export interface CompactionRecord extends CompactionEventPayload {
  eventId: string;
  eventSeq: number;
}

export interface CompactionBuildContext {
  sessionId: string;
  coveredFromSeq: number;
  coveredToSeq: number;
  model?: string;
  summaryRole: LlmRole;
  summaryMaxChars: number;
}

const OVERFLOW_PATTERNS: RegExp[] = [
  /context[_\s-]?length[_\s-]?exceeded/i,
  /maximum\s+context\s+length/i,
  /context\s+window/i,
  /context\s+length/i,
  /too\s+many\s+tokens/i,
  /token\s+limit/i,
  /prompt\s+is\s+too\s+long/i,
  /input\s+(?:is\s+)?too\s+(?:long|large)/i,
  /request\s+too\s+large/i,
  /reduce\s+(?:the\s+)?(?:length|size|tokens)/i,
  /exceeds?\s+(?:the\s+)?(?:model'?s?\s+)?(?:maximum\s+)?context/i,
];

function overflowText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (value instanceof Error) {
    const parts = [value.name, value.message];
    const code = (value as { code?: unknown }).code;
    if (typeof code === "string" || typeof code === "number") {
      parts.push(String(code));
    }
    return parts.filter(Boolean).join(" ");
  }
  return undefined;
}

export function isContextOverflowError(error: unknown, depth = 0): boolean {
  if (error === undefined || error === null || depth > 4) return false;
  const text = overflowText(error);
  if (text && OVERFLOW_PATTERNS.some((pattern) => pattern.test(text))) {
    return true;
  }
  if (typeof error === "object") {
    const record = error as Record<string, unknown>;
    return (
      isContextOverflowError(record.cause, depth + 1) ||
      isContextOverflowError(record.error, depth + 1) ||
      isContextOverflowError(record.details, depth + 1)
    );
  }
  return false;
}

export function registerCompactionEventType(
  registry: typeof sessionEventTypes = sessionEventTypes
): () => void {
  return registry.register({
    type: COMPACTION_EVENT_TYPE,
    description:
      "Earlier transcript messages were condensed into a durable compaction summary",
  });
}

function asSummaryMessage(value: unknown): LlmMessage | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return undefined;
  if (typeof record.role !== "string" || record.role.length === 0) {
    return undefined;
  }
  if (record.content === undefined) return undefined;
  return { ...record, role: record.role as LlmRole } as LlmMessage;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

export function asCompactionEventPayload(
  value: unknown
): CompactionEventPayload | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const summaryMessage = asSummaryMessage(record.summaryMessage);
  if (!summaryMessage) return undefined;
  const coveredFromSeq = asNumber(record.coveredFromSeq);
  const coveredToSeq = asNumber(record.coveredToSeq);
  if (coveredFromSeq === undefined || coveredToSeq === undefined) {
    return undefined;
  }
  if (typeof record.sessionId !== "string" || record.sessionId.length === 0) {
    return undefined;
  }
  if (typeof record.reason !== "string" || record.reason.length === 0) {
    return undefined;
  }
  if (typeof record.summary !== "string") return undefined;
  const payload: CompactionEventPayload = {
    compactionId:
      typeof record.compactionId === "string"
        ? record.compactionId
        : `${record.sessionId}:compaction:${coveredToSeq}`,
    sessionId: record.sessionId,
    reason: record.reason as CompactionReason,
    strategy: typeof record.strategy === "string" ? record.strategy : "basic",
    summary: record.summary,
    summaryMessage,
    coveredFromSeq,
    coveredToSeq,
    coveredMessageCount: asNumber(record.coveredMessageCount) ?? 0,
    retainedMessageCount: asNumber(record.retainedMessageCount) ?? 0,
    tokensBefore: asNumber(record.tokensBefore) ?? 0,
    tokensAfter: asNumber(record.tokensAfter) ?? 0,
    createdAt: asNumber(record.createdAt) ?? 0,
  };
  const thresholdTokens = asNumber(record.thresholdTokens);
  if (thresholdTokens !== undefined) payload.thresholdTokens = thresholdTokens;
  const contextWindow = asNumber(record.contextWindow);
  if (contextWindow !== undefined) payload.contextWindow = contextWindow;
  if (typeof record.model === "string" && record.model.length > 0) {
    payload.model = record.model;
  }
  return payload;
}

export function isCompactionEvent(event: {
  type?: string;
} | undefined | null): boolean {
  return event?.type === COMPACTION_EVENT_TYPE;
}
