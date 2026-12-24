/**
 * @module harness-ui/workspaces/workspace-turn-state
 * @description Pure helpers that keep live and reopened workspace turns aligned.
 * @summary Live SSE frames arrive as durable `session/event` frames (carrying the full
 * {@link HarnessSessionEvent}) plus non-durable agent frames; only the durable frames are folded into
 * the turn log so injected-context rows match a reopened session. Turn telemetry is attached to the
 * user message that opened the turn (by durable `inputId` or live content/timestamp match), never by
 * user-message ordinal.
 */
import type { SessionTurnProjection } from '@decaf-ts/harness/shared';
import type { HarnessSessionEvent } from './workspace-api';

/** Live SSE frame handed to {@link WorkspaceService.recordLiveFrame}. */
export interface WorkspaceLiveFrame {
  kind?: string;
  channel?: string;
  sessionId?: string;
  data?: unknown;
  id?: string;
}

/** The subset of a transcript message needed to attach turn telemetry. */
export interface TurnMessageCandidate {
  id: string;
  /** Server id of a message sent from this page, once known. */
  durableId?: string;
  role: string;
  content?: string;
  createdAt?: string | null;
}

/** Presentational turn view consumed by `ngx-decaf-harness-chat-telemetry`. */
export interface TurnTelemetryView {
  status: 'live' | 'completed' | 'stopped' | 'failed';
  startedAt: number;
  durationMs?: number;
  entries: SessionTurnProjection['entries'];
  error?: string;
}

/**
 * @description Extract the durable session event from one SSE frame
 * @summary Only durable `session/event` frames (or typed frames with `kind: "session"`) carry the
 * canonical event payload, including durable-only events such as `context/latest-reminder` and
 * `skills/catalog-update`. Non-durable agent frames return `null` so they never duplicate rows.
 * @param {WorkspaceLiveFrame} frame - SSE frame (`channel`, optional `kind`/`sessionId`, `data`).
 * @return {HarnessSessionEvent | null} the durable event, or `null` when the frame is not durable.
 */
export function durableEventFromFrame(frame: WorkspaceLiveFrame): HarnessSessionEvent | null {
  if (!frame || typeof frame !== 'object') return null;
  if (frame.kind !== 'session' && frame.channel !== 'session/event') return null;
  const raw = frame.data && typeof frame.data === 'object' ? (frame.data as Record<string, any>) : null;
  if (!raw) return null;
  const sessionId =
    typeof raw['sessionId'] === 'string'
      ? raw['sessionId']
      : typeof frame.sessionId === 'string'
        ? frame.sessionId
        : '';
  const seq = raw['seq'];
  const type = raw['type'];
  if (
    sessionId.length === 0 ||
    typeof seq !== 'number' ||
    !Number.isFinite(seq) ||
    typeof type !== 'string' ||
    type.length === 0
  ) {
    return null;
  }
  const payload =
    raw['payload'] && typeof raw['payload'] === 'object' ? (raw['payload'] as Record<string, any>) : {};
  const ts = typeof raw['ts'] === 'number' && Number.isFinite(raw['ts']) ? raw['ts'] : Date.now();
  const id =
    typeof raw['id'] === 'string' && raw['id'].length > 0 ? raw['id'] : `${sessionId}:${seq}`;
  return { id, sessionId, seq, type, payload, ts };
}

/**
 * @description Insert one durable event into the folded turn log once
 * @summary Duplicate sequence ids (from history replay or reconnect) are ignored; new events keep
 * ascending `seq` order.
 * @param {readonly HarnessSessionEvent[]} events - current turn events.
 * @param {HarnessSessionEvent} event - incoming durable event.
 * @return {HarnessSessionEvent[]} the merged event list (same reference when duplicate).
 */
export function mergeTurnEvent(
  events: readonly HarnessSessionEvent[],
  event: HarnessSessionEvent
): HarnessSessionEvent[] {
  if (events.some((entry) => entry.seq === event.seq || entry.id === event.id)) {
    return events as HarnessSessionEvent[];
  }
  return [...events, event].sort((left, right) => left.seq - right.seq);
}

function normalizeTurnText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * @description Attach projected turns to their user messages
 * @summary Prefers the durable `turn/start.inputId` identity (durable user messages keep their
 * payload id, live ones carry it in `durableId`). While the server id of a live message is not known, falls back to the
 * turn's input text matched against the next unmatched user message with the nearest timestamp.
 * Messages without a matching turn (for example a pre-existing user/assistant pair with no
 * `turn/start`) receive no telemetry.
 * @param {readonly TurnMessageCandidate[]} messages - transcript messages in display order.
 * @param {readonly SessionTurnProjection[]} turns - projected turns in log order.
 * @return {Map<string, TurnTelemetryView>} telemetry keyed by the opening user message id.
 */
export function turnTelemetryByMessage(
  messages: readonly TurnMessageCandidate[],
  turns: readonly SessionTurnProjection[]
): Map<string, TurnTelemetryView> {
  const map = new Map<string, TurnTelemetryView>();
  if (messages.length === 0 || turns.length === 0) return map;
  const users: Array<{ index: number; id: string; durableId?: string; text: string; time?: number }> = [];
  messages.forEach((message, index) => {
    if (message.role !== 'user') return;
    let time: number | undefined;
    if (message.createdAt) {
      const parsed = Date.parse(message.createdAt);
      if (Number.isFinite(parsed)) time = parsed;
    }
    users.push({
      index,
      id: message.id,
      ...(message.durableId ? { durableId: message.durableId } : {}),
      text: normalizeTurnText(message.content ?? ''),
      ...(time !== undefined ? { time } : {}),
    });
  });
  const inputIds = new Set(turns.map((turn) => turn.inputId));
  const matched = new Set<number>();
  let cursor = -1;
  for (const turn of turns) {
    let match = turn.inputId
      ? users.find((candidate) => (candidate.durableId ?? candidate.id) === turn.inputId && !matched.has(candidate.index))
      : undefined;
    if (!match) {
      const input = turn.entries.find((entry) => entry.kind === 'input');
      const text = normalizeTurnText(input?.text ?? '');
      if (text.length > 0) {
        const candidates = users.filter(
          (candidate) =>
            !matched.has(candidate.index) &&
            candidate.index > cursor &&
            candidate.text === text &&
            // A message whose turn is known, or known to be another, is never given away by its text.
            !inputIds.has(candidate.durableId ?? candidate.id) &&
            !(turn.inputId && candidate.durableId)
        );
        if (candidates.length > 0) {
          match = candidates.reduce((best, current) => {
            const bestDelta =
              best.time !== undefined ? Math.abs(best.time - turn.startedAt) : Number.POSITIVE_INFINITY;
            const currentDelta =
              current.time !== undefined
                ? Math.abs(current.time - turn.startedAt)
                : Number.POSITIVE_INFINITY;
            return currentDelta < bestDelta ? current : best;
          });
        }
      }
    }
    if (!match) continue;
    matched.add(match.index);
    cursor = Math.max(cursor, match.index);
    map.set(match.id, {
      status: turn.status,
      startedAt: turn.startedAt,
      ...(turn.durationMs !== undefined ? { durationMs: turn.durationMs } : {}),
      entries: turn.entries,
      ...(turn.error?.message ? { error: turn.error.message } : {}),
    });
  }
  return map;
}
