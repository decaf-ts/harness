import {
  sessionEventTypes,
  type SessionEvent,
  type SessionEventTypeRegistry,
} from "../../../../shared/session/models";

export const COMPACT_TOOL_NAME = "compact";

export const COMPACT_REQUEST_EVENT_TYPE = "compact/request";

export type CompactRequestReason = "manual";

export interface CompactRequestEventPayload {
  sessionId: string;
  reason: CompactRequestReason;
  force: boolean;
  requestedAt: number;
}

export function registerCompactRequestEventType(
  registry: SessionEventTypeRegistry = sessionEventTypes
): () => void {
  return registry.register({
    type: COMPACT_REQUEST_EVENT_TYPE,
    description:
      "A manual compaction was requested for the session; the request is durable before the attempt",
  });
}

export function isCompactRequestEvent(
  event: Pick<SessionEvent, "type"> | undefined | null
): boolean {
  return event?.type === COMPACT_REQUEST_EVENT_TYPE;
}

export function asCompactRequestEventPayload(
  value: unknown
): CompactRequestEventPayload | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.sessionId !== "string" || record.sessionId.length === 0) {
    return undefined;
  }
  if (record.reason !== "manual") return undefined;
  return {
    sessionId: record.sessionId,
    reason: "manual",
    force: record.force === true,
    requestedAt:
      typeof record.requestedAt === "number" && Number.isFinite(record.requestedAt)
        ? record.requestedAt
        : 0,
  };
}
