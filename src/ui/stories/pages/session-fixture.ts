/**
 * @module stories/pages/session-fixture
 * @description One mock session written as plain data: its turns and the durable events they produce.
 * @summary The fixtures are loaded by jest too, so this module imports only types and has no Angular.
 */
import type { GenuiSpec } from '../../../../plugins/gen-ui/src/shared/genui/spec';
import type { HarnessSessionEvent } from '../../harness/workspaces/workspace-api';

/**
 * @description One question and its answer.
 * @summary `words`: a typed message with one of them gets this answer live.
 * @interface MockTurn
 * @memberOf module:stories/pages/session-fixture
 */
export interface MockTurn {
  ask: string;
  words: string[];
  answer: string;
}

/**
 * @description One mock session: identity, title, date and its turns in order.
 * @interface MockSession
 * @memberOf module:stories/pages/session-fixture
 */
export interface MockSession {
  id: string;
  title: string;
  at: string;
  turns: MockTurn[];
}

/**
 * @description A Gen UI block, as the agent writes it.
 * @param {GenuiSpec} spec - the spec drawn inside the fence.
 * @return {string} the fenced block, padded with blank lines.
 * @function ui
 * @memberOf module:stories/pages/session-fixture
 */
export const ui = (spec: GenuiSpec): string => '\n\n```decaf-ui\n' + JSON.stringify(spec) + '\n```\n\n';

/** Token estimate of one text: characters divided by four, rounded up. */
function tokensOf(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * @description The six durable events of one turn, in the order and shape the agent loop writes them.
 * @param {string} sessionId - session whose log receives the events.
 * @param {number} seq - sequence of the first event; each following event adds one.
 * @param {string} inputId - id of the user message; the turn names it as `inputId`.
 * @param {Pick<MockTurn, 'ask' | 'answer'>} turn - the question and its answer.
 * @param {number} ts - timestamp of the first event, in milliseconds.
 * @return {HarnessSessionEvent[]} start, step start, user message, assistant message, step end, turn end.
 * @function turnEvents
 * @memberOf module:stories/pages/session-fixture
 */
export function turnEvents(
  sessionId: string,
  seq: number,
  inputId: string,
  turn: Pick<MockTurn, 'ask' | 'answer'>,
  ts: number
): HarnessSessionEvent[] {
  const turnId = `${sessionId}:turn:${seq}`;
  const stepId = `${turnId}:0`;
  const inputTokens = tokensOf(turn.ask);
  const outputTokens = tokensOf(turn.answer);
  const usage = { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
  const model = { provider: 'demo', model: 'demo-large' };
  const events: Array<{ type: string; payload: Record<string, unknown> }> = [
    { type: 'turn/start', payload: { turnId, agentId: 'harness', sessionId, model, inputId } },
    { type: 'step/start', payload: { turnId, step: 0, stepId, sessionId } },
    { type: 'user/message', payload: { id: inputId, role: 'user', content: turn.ask } },
    {
      type: 'assistant/message',
      payload: {
        message: { role: 'assistant', content: [{ type: 'text', text: turn.answer }] },
        usage,
        finishReason: 'stop',
        stepId,
        provider: 'demo',
        model: 'demo-large',
        sessionId,
      },
    },
    { type: 'step/end', payload: { turnId, step: 0, stepId, finishReason: 'stop', usage } },
    { type: 'turn/end', payload: { turnId, sessionId, status: 'done', steps: 1, finishReason: 'stop', usage } },
  ];
  return events.map((event, index) => ({
    id: `${sessionId}:${seq + index}`,
    sessionId,
    seq: seq + index,
    type: event.type,
    payload: event.payload,
    ts: ts + index * 1000,
  }));
}

/**
 * @description Every durable event of one session, one turn after another.
 * @param {MockSession} session - the session to expand.
 * @return {HarnessSessionEvent[]} the events in ascending sequence order.
 * @function sessionEvents
 * @memberOf module:stories/pages/session-fixture
 */
export function sessionEvents(session: MockSession): HarnessSessionEvent[] {
  const start = Date.parse(session.at);
  const events: HarnessSessionEvent[] = [];
  session.turns.forEach((turn, index) => {
    events.push(...turnEvents(session.id, events.length, `${session.id}:user:${index}`, turn, start + index * 10000));
  });
  return events;
}
