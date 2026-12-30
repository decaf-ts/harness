/**
 * @module harness-workspaces/ui/helpers/workspace-conversation-state
 * @description The states of the open conversation, and what moves it between them.
 * @summary {@link WorkspaceService} holds one {@link ConversationState}. A read that answers after the state
 * it was made for is gone changes nothing, and what is learned while a read is on its way is never dropped:
 * every read of the log ends in a look (`loading`, `shown`) that begins after it.
 *
 * | From | Event | To |
 * |:--|:--|:--|
 * | any | a session is opened | `loading` |
 * | `loading` | the log arrives; a turn runs | `following` that turn |
 * | `loading` | the log arrives; a message waits for its turn | `following`, waiting |
 * | `loading` | the log arrives; nothing runs | `loading`, `shown`: one look at what happened meanwhile |
 * | `loading`, `shown` | the look finds a turn to show ({@link nextStep}) | `following`, or `loading` again |
 * | `loading`, `shown` | the look finds nothing | `idle`; the queue goes on |
 * | `idle` | a message of this page is sent | `answering` |
 * | `answering`, `following` | the chat stops | `loading`, `shown` |
 * | `following` | the server says that nothing runs or waits | `loading` |
 * | `idle`; `loading`, `shown` | something may have begun a turn (a GenUI action, the notice that the session runs) | `loading`, `shown` |
 *
 * A message the user sends in `loading` or `following` goes to the queue. A state belongs to its session:
 * leaving the session is `idle`, whatever is on its way.
 */
import { eventTurnId } from '@decaf-ts/harness/shared';
import { openTurnStart, openTurns } from './harness-session-transcript';
import type { HarnessSessionEvent } from '@decaf-ts/harness-core/ui/common';

/** The turn of the open session that this page did not start and shows live. */
export interface FollowedTurn {
  readonly kind: 'following';
  readonly sessionId: string;
  /** Id of the message that shows the turn. */
  readonly messageId: string;
  /** Connections opened for it. */
  opens: number;
  /** Sequence of its `turn/start`; absent while an accepted message waits for its turn. */
  startSeq?: number;
  /** Its id, once it began. */
  turnId?: string;
  /** Starts of the other turns without an end when it was drawn: the screen shows them as interrupted. */
  readonly behind: readonly number[];
  /** Its `turn/end` arrived. */
  ended: boolean;
}

/** What the open conversation does; the module documentation has what moves it. */
export type ConversationState =
  | { readonly kind: 'idle' }
  /** Its log is read; with `shown` it is on screen, and the server is asked what happened meanwhile. */
  | { readonly kind: 'loading'; readonly sessionId: string | null; readonly shown: boolean }
  /** The chat runs a turn this page sent. */
  | { readonly kind: 'answering'; readonly sessionId: string | null }
  | FollowedTurn;

/** What the server says that a session does now. */
export interface SessionActivity {
  running: boolean;
  /** Ids of the accepted messages whose turn has not settled. */
  pendingMessages: string[];
}

/** The state of a conversation where nothing happens. */
export const IDLE: ConversationState = { kind: 'idle' };

const startsOf = (events: readonly HarnessSessionEvent[]): HarnessSessionEvent[] =>
  events.filter((event) => event.type === 'turn/start');

/**
 * @description The accepted message that has no turn in these events
 * @summary Its turn comes next.
 * @param {string[]} accepted - ids of the accepted messages.
 * @param {HarnessSessionEvent[]} events - durable events.
 * @return {string | undefined} the first one that still waits.
 */
export function waitingMessage(accepted: readonly string[], events: readonly HarnessSessionEvent[]): string | undefined {
  const known = new Set(startsOf(events).map((event) => event.payload['inputId']));
  return accepted.find((messageId) => !known.has(messageId));
}

/**
 * @description Joins a log read from the server with the events that are already known
 * @summary The read can be older than what arrived meanwhile, so it never takes an event away. Ends added for
 * the screen (a sequence between two of the log) are left out: the log decides again.
 * @param {HarnessSessionEvent[]} log - the log as read.
 * @param {HarnessSessionEvent[]} known - events known before the read answered.
 * @return {HarnessSessionEvent[]} all of them, in order, each once.
 */
export function joinLog(
  log: readonly HarnessSessionEvent[],
  known: readonly HarnessSessionEvent[]
): HarnessSessionEvent[] {
  const read = new Set(log.map((event) => event.seq));
  return [...log, ...known.filter((event) => Number.isInteger(event.seq) && !read.has(event.seq))].sort(
    (left, right) => left.seq - right.seq
  );
}

/**
 * @description Finds the open turn of a log that the server does not run
 * @summary Without an answer of the server, only an open turn behind a later one counts as cut.
 * @param {HarnessSessionEvent[]} log - durable events in ascending `seq`.
 * @param {SessionActivity | null} session - what the session does, `null` when the server did not tell.
 * @return {HarnessSessionEvent | undefined} its `turn/start`.
 */
export function cutTurn(
  log: HarnessSessionEvent[],
  session: SessionActivity | null
): HarnessSessionEvent | undefined {
  const open = openTurnStart(log);
  if (!open) return undefined;
  if (!session) return isBehind(open, log) ? open : undefined;
  return session.running || session.pendingMessages.includes(open.payload['inputId']) ? undefined : open;
}

/** Whether another turn began after this one. */
export function isBehind(start: HarnessSessionEvent, log: readonly HarnessSessionEvent[]): boolean {
  return startsOf(log).some((event) => event.seq > start.seq);
}

/**
 * @description Decides what a conversation does after a look at the server
 * @summary `load` when the screen misses a turn that is not after everything it shows, or shows as interrupted
 * one that ended since, `follow` when a turn comes after it or a message waits for one, `idle` otherwise.
 * @param {HarnessSessionEvent[]} log - the log as read now, after `session`.
 * @param {HarnessSessionEvent[]} known - events the screen was drawn from.
 * @param {SessionActivity | null} session - what the session does, `null` when the server did not tell.
 * @param {number} [left] - start of the turn that just left the screen; by default the latest one known.
 * @param {number[]} [behind] - starts of the turns the screen shows as interrupted.
 * @return {'load' | 'follow' | 'idle'} the next step.
 */
export function nextStep(
  log: HarnessSessionEvent[],
  known: readonly HarnessSessionEvent[],
  session: SessionActivity | null,
  left?: number,
  behind: readonly number[] = []
): 'load' | 'follow' | 'idle' {
  const last = known.at(-1)?.seq ?? -1;
  const drawn = new Set(startsOf(known).map((event) => event.seq));
  const gone = left ?? Math.max(-1, ...drawn);
  const running = session?.running ? openTurnStart(log)?.seq : undefined;
  const starts = startsOf(log).map((event) => event.seq);
  const missed = starts.some(
    (seq) => seq !== gone && seq <= last && (!drawn.has(seq) || seq > gone || seq === running)
  );
  const open = new Set(openTurns(log).map((event) => event.seq));
  if (missed || behind.some((seq) => starts.includes(seq) && !open.has(seq))) return 'load';
  return starts.some((seq) => seq > last) || waitingMessage(session?.pendingMessages ?? [], known) ? 'follow' : 'idle';
}

/**
 * @description The events of the log to draw beside a turn that the chat draws itself
 * @param {HarnessSessionEvent[]} log - durable events in ascending `seq`.
 * @param {HarnessSessionEvent} [start] - `turn/start` of the followed turn.
 * @return {HarnessSessionEvent[]} the log without the answers of that turn.
 */
export function withoutAnswerOf(log: HarnessSessionEvent[], start?: HarnessSessionEvent): HarnessSessionEvent[] {
  if (!start) return log;
  const turnId = eventTurnId(start);
  return log.filter((event) => {
    if (event.seq < start.seq || event.type !== 'assistant/message') return true;
    const named = eventTurnId(event);
    return named !== undefined && named !== turnId;
  });
}
