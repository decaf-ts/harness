/**
 * @module stories/pages/session-fixture
 * @description One mock session written as plain data: its turns and the durable events they produce.
 * @summary The fixtures are loaded by the tests too, so this module imports only types and has no Angular.
 */
import type { GenuiSpec } from '../../../../plugins/gen-ui/src/shared/genui/spec';
import type {
  TerminalApprovalRequest,
  TerminalInteractionSnapshot,
  TerminalQuestionRequest,
} from '../../../../plugins/terminal/src/shared/interactions';
import type { TerminalInteractionKind } from '../../../../plugins/terminal/src/shared/models/TerminalInteraction';
import type { HarnessSessionEvent } from '../../harness/workspaces/workspace-api';

/**
 * @description One tool call the model ran during a turn.
 * @interface MockToolCall
 * @memberOf module:stories/pages/session-fixture
 */
export interface MockToolCall {
  /** Tool name, as the chat tool row renders it (for example `fs_read`). */
  name: string;
  /** Parsed arguments of the call. */
  args: Record<string, unknown>;
  /** Model-facing output of the call. */
  result: string;
  /** Whether the call failed. */
  isError?: boolean;
  /** Failure message shown when the call failed. */
  error?: string;
}

/**
 * @description One tool call waiting for an approval, with its output for each decision.
 * @interface MockApproval
 * @extends {TerminalApprovalRequest}
 * @memberOf module:stories/pages/session-fixture
 */
export interface MockApproval extends TerminalApprovalRequest {
  /** Output written as the tool result when the user allows the call. */
  allow: string;
  /** Failure text written as the tool result when the user denies the call. */
  deny: string;
}

/**
 * @description One question and its answer.
 * @summary `words`: a typed message with one of them gets this answer live.
 * `reasoning`, `tools`, `error`, `cancelled`, `approvals` and `question` describe the
 * turns the chat can draw besides plain text.
 * @interface MockTurn
 * @memberOf module:stories/pages/session-fixture
 */
export interface MockTurn {
  ask: string;
  words: string[];
  answer: string;
  /** Reasoning block written before the text of the assistant message. */
  reasoning?: string;
  /** Tool calls of the turn, run before the final answer. */
  tools?: MockToolCall[];
  /** Failure message of a turn that ended in error. */
  error?: string;
  /** Whether the turn stopped by cancellation before it answered. */
  cancelled?: boolean;
  /** Tool calls of an open turn waiting for approval; the turn has no end yet. */
  approvals?: MockApproval[];
  /** Question of an open turn waiting for the user; the turn has no end yet. */
  question?: TerminalQuestionRequest;
}

/**
 * @description The fields {@link turnEvents} and {@link closingTurnEvents} read from a turn.
 * @typedef MockTurnSpec
 * @memberOf module:stories/pages/session-fixture
 */
export type MockTurnSpec = Pick<MockTurn, 'ask' | 'answer'> & Partial<Omit<MockTurn, 'ask' | 'answer'>>;

/**
 * @description One mock session: identity, title, date and its turns in order.
 * @interface MockSession
 * @memberOf module:stories/pages/session-fixture
 */
export interface MockSession {
  id: string;
  title: string;
  at: string;
  /** When true, the turns start two minutes before now instead of at {@link at}, so an open turn looks live. */
  relativeToNow?: boolean;
  turns: MockTurn[];
}

/**
 * @description Outcome of one tool call of a pending turn, written as its `tool/result` event.
 * @interface MockCallOutcome
 * @memberOf module:stories/pages/session-fixture
 */
export interface MockCallOutcome {
  callId: string;
  name: string;
  args: Record<string, unknown>;
  content: string;
  isError?: boolean;
  error?: { name: string; code?: string; message: string };
  durationMs?: number;
}

interface RawEvent {
  type: string;
  payload: Record<string, unknown>;
}

/** One tool call of a turn in progress. */
interface PendingCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

/**
 * @description A Gen UI block, as the agent writes it.
 * @param {GenuiSpec} spec - the spec drawn inside the fence.
 * @return {string} the fenced block, padded with blank lines.
 * @function ui
 * @memberOf module:stories/pages/session-fixture
 */
export const ui = (spec: GenuiSpec): string => '\n\n```decaf-ui\n' + JSON.stringify(spec) + '\n```\n\n';

/** Age of the open turn of a relative session when the mock builds its events: two minutes. */
const OPEN_TURN_START_OFFSET_MS = 2 * 60 * 1000;

/** Token estimate of one text: characters divided by four, rounded up. */
function tokensOf(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Usage record of one step from its input and output text. */
function usageOf(inputTokens: number, outputTokens: number): Record<string, number> {
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
}

/** Sum of the usage records of one turn. */
function totalUsage(usages: readonly Record<string, number>[]): Record<string, number> {
  return usages.reduce<Record<string, number>>(
    (total, entry) => ({
      inputTokens: total['inputTokens']! + (entry['inputTokens'] ?? 0),
      outputTokens: total['outputTokens']! + (entry['outputTokens'] ?? 0),
      totalTokens: total['totalTokens']! + (entry['totalTokens'] ?? 0),
    }),
    { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
  );
}

/** Durable assistant message payload of one step. */
function assistantPayload(
  sessionId: string,
  stepId: string,
  message: Record<string, unknown>,
  usage: Record<string, number>,
  finishReason: string
): Record<string, unknown> {
  return {
    message,
    usage,
    finishReason,
    stepId,
    provider: 'demo',
    model: 'demo-large',
    sessionId,
  };
}

/** Durable `tool/result` event of one call, in the shape ToolRegistry persists it. */
function toolResultEventOf(
  sessionId: string,
  seq: number,
  outcome: MockCallOutcome,
  ts: number
): HarnessSessionEvent {
  const call = { id: outcome.callId, name: outcome.name, args: outcome.args };
  const isError = outcome.isError === true;
  return {
    id: `${sessionId}:${seq}`,
    sessionId,
    seq,
    type: 'tool/result',
    payload: {
      call,
      result: {
        callId: outcome.callId,
        name: outcome.name,
        content: outcome.content,
        isError,
        ...(outcome.error ? { error: outcome.error } : {}),
        durationMs: outcome.durationMs ?? (isError ? 0 : 1200),
      },
      message: {
        id: outcome.callId,
        role: 'tool',
        name: outcome.name,
        tool_call_id: outcome.callId,
        content: outcome.content,
      },
    },
    ts,
  };
}

/** Converts the accumulated raw events into durable events with ascending ids and timestamps. */
function finalize(sessionId: string, seq: number, ts: number, events: readonly RawEvent[]): HarnessSessionEvent[] {
  return events.map((event, index) => ({
    id: `${sessionId}:${seq + index}`,
    sessionId,
    seq: seq + index,
    type: event.type,
    payload: event.payload,
    ts: ts + index * 1000,
  }));
}

/** Pending interactions snapshot written as the payload of a `terminal/*` event. */
function interactionSnapshot(
  id: string,
  sessionId: string,
  kind: TerminalInteractionKind,
  payload: Record<string, unknown>,
  ts: number
): TerminalInteractionSnapshot {
  return {
    id,
    sessionId,
    kind,
    status: 'pending',
    payload,
    createdAt: ts,
    updatedAt: ts,
    expiresAt: ts + 300_000,
  };
}

/**
 * @description The durable events of one turn, in the order and shape the agent loop writes them.
 * @summary A plain turn writes six events. `reasoning`, `tools`, `error`, `cancelled`,
 * `approvals` and `question` extend the turn: a tool turn adds one step per round of calls, an
 * error turn ends with a failed `turn/end`, a cancelled turn stops with a cancelled `step/end`
 * and `turn/end`, and a pending turn stops after its tool calls and `terminal/*` events without
 * ending, so the approval or question stays open.
 * @param {string} sessionId - session whose log receives the events.
 * @param {number} seq - sequence of the first event; each following event adds one.
 * @param {string} inputId - id of the user message; the turn names it as `inputId`.
 * @param {MockTurnSpec} turn - the question and its answer, plus optional parts.
 * @param {number} ts - timestamp of the first event, in milliseconds.
 * @return {HarnessSessionEvent[]} the durable events of the turn.
 * @function turnEvents
 * @memberOf module:stories/pages/session-fixture
 */
export function turnEvents(
  sessionId: string,
  seq: number,
  inputId: string,
  turn: MockTurnSpec,
  ts: number
): HarnessSessionEvent[] {
  const turnId = `${sessionId}:turn:${seq}`;
  const stepId = `${turnId}:0`;
  const model = { provider: 'demo', model: 'demo-large' };
  const raw: RawEvent[] = [];
  const stamp = (): number => ts + raw.length * 1000;
  const push = (type: string, payload: Record<string, unknown>): void => {
    raw.push({ type, payload });
  };
  const turnStart = (): void => {
    push('turn/start', { turnId, agentId: 'harness', sessionId, model, inputId });
    push('step/start', { turnId, step: 0, stepId, sessionId });
    push('user/message', { id: inputId, role: 'user', content: turn.ask });
  };

  if (turn.cancelled) {
    turnStart();
    push('step/end', { turnId, step: 0, stepId, cancelled: true, error: 'This operation was aborted' });
    push('turn/end', {
      turnId,
      agentId: 'harness',
      sessionId,
      status: 'cancelled',
      steps: 0,
      finishReason: 'aborted',
      usage: { inputTokens: 0, outputTokens: 0 },
    });
    return finalize(sessionId, seq, ts, raw);
  }

  if (turn.error) {
    turnStart();
    push('turn/end', {
      turnId,
      agentId: 'harness',
      sessionId,
      status: 'failed',
      steps: 0,
      finishReason: 'error',
      usage: { inputTokens: 0, outputTokens: 0 },
      error: { name: 'LlmServiceError', message: turn.error },
    });
    return finalize(sessionId, seq, ts, raw);
  }

  if (turn.approvals?.length || turn.question) {
    const approvals = turn.approvals ?? [];
    const calls: PendingCall[] = approvals.map((approval, index) => ({
      id: `${turnId}:approval:${index}`,
      name: approval.toolName,
      args: approval.arguments ?? {},
    }));
    if (turn.question) {
      calls.push({ id: `${turnId}:question`, name: 'ask_user_question', args: { questions: turn.question.questions } });
    }
    const toolCalls = calls.map((call) => ({
      id: call.id,
      name: call.name,
      arguments: JSON.stringify(call.args),
    }));
    const blocks: Array<Record<string, unknown>> = [];
    if (turn.reasoning) blocks.push({ type: 'reasoning', text: turn.reasoning });
    for (const call of toolCalls) blocks.push({ type: 'tool-call', ...call });
    const usage = usageOf(tokensOf(turn.ask), tokensOf(toolCalls.map((call) => call.arguments).join('')));
    turnStart();
    push(
      'assistant/message',
      assistantPayload(
        sessionId,
        stepId,
        {
          role: 'assistant',
          content: blocks,
          ...(turn.reasoning ? { reasoningContent: turn.reasoning } : {}),
          toolCalls,
        },
        usage,
        'tool-calls'
      )
    );
    for (const call of calls) {
      push('tool/call', {
        call,
        arguments: JSON.stringify(call.args),
        turnId,
        stepId,
        sessionId,
      });
    }
    approvals.forEach((approval, index) => {
      const at = stamp();
      const snapshot = interactionSnapshot(
        `${turnId}:approval:${index}`,
        sessionId,
        'approval',
        {
          toolName: approval.toolName,
          ...(approval.toolDescription ? { toolDescription: approval.toolDescription } : {}),
          ...(approval.arguments ? { arguments: approval.arguments } : {}),
          ...(approval.reason ? { reason: approval.reason } : {}),
        },
        at
      );
      push('terminal/approval', { interaction: snapshot });
    });
    if (turn.question) {
      const at = stamp();
      push('terminal/question', {
        interaction: interactionSnapshot(`${turnId}:question`, sessionId, 'question', { questions: turn.question.questions }, at),
      });
    }
    return finalize(sessionId, seq, ts, raw);
  }

  if (turn.tools?.length) {
    const calls: PendingCall[] = turn.tools.map((tool, index) => ({
      id: `${turnId}:tool:${index}`,
      name: tool.name,
      args: tool.args,
    }));
    const toolCalls = calls.map((call) => ({
      id: call.id,
      name: call.name,
      arguments: JSON.stringify(call.args),
    }));
    const blocks: Array<Record<string, unknown>> = [];
    if (turn.reasoning) blocks.push({ type: 'reasoning', text: turn.reasoning });
    for (const call of toolCalls) blocks.push({ type: 'tool-call', ...call });
    const step0Id = `${turnId}:0`;
    const step1Id = `${turnId}:1`;
    const usage0 = usageOf(tokensOf(turn.ask), tokensOf(toolCalls.map((call) => call.arguments).join('')));
    const usage1 = usageOf(tokensOf(turn.ask), tokensOf(turn.answer));
    turnStart();
    push(
      'assistant/message',
      assistantPayload(
        sessionId,
        step0Id,
        {
          role: 'assistant',
          content: blocks,
          ...(turn.reasoning ? { reasoningContent: turn.reasoning } : {}),
          toolCalls,
        },
        usage0,
        'tool-calls'
      )
    );
    for (const call of calls) {
      push('tool/call', {
        call,
        arguments: JSON.stringify(call.args),
        turnId,
        stepId: step0Id,
        sessionId,
      });
    }
    turn.tools.forEach((tool, index) => {
      const call = calls[index]!;
      push('tool/result', {
        call,
        result: {
          callId: call.id,
          name: call.name,
          content: tool.result,
          isError: tool.isError === true,
          ...(tool.isError ? { error: { name: 'ToolError', message: tool.error ?? tool.result } } : {}),
          durationMs: tool.isError ? 900 : 1200,
        },
        message: {
          id: call.id,
          role: 'tool',
          name: call.name,
          tool_call_id: call.id,
          content: tool.result,
        },
      });
    });
    push('step/end', {
      turnId,
      step: 0,
      stepId: step0Id,
      finishReason: 'tool-calls',
      usage: usage0,
      toolCalls: calls.map((call) => call.id),
      toolResults: turn.tools.map((tool, index) => ({
        callId: calls[index]!.id,
        name: tool.name,
        isError: tool.isError === true,
      })),
    });
    push('step/start', { turnId, step: 1, stepId: step1Id, sessionId });
    push(
      'assistant/message',
      assistantPayload(
        sessionId,
        step1Id,
        { role: 'assistant', content: [{ type: 'text', text: turn.answer }] },
        usage1,
        'stop'
      )
    );
    push('step/end', {
      turnId,
      step: 1,
      stepId: step1Id,
      finishReason: 'stop',
      usage: usage1,
      toolCalls: [],
      toolResults: [],
    });
    push('turn/end', {
      turnId,
      agentId: 'harness',
      sessionId,
      status: 'done',
      steps: 2,
      finishReason: 'stop',
      usage: totalUsage([usage0, usage1]),
    });
    return finalize(sessionId, seq, ts, raw);
  }

  if (turn.reasoning) {
    const usage = usageOf(tokensOf(turn.ask), tokensOf(turn.answer));
    turnStart();
    push(
      'assistant/message',
      assistantPayload(
        sessionId,
        stepId,
        {
          role: 'assistant',
          content: [
            { type: 'reasoning', text: turn.reasoning },
            { type: 'text', text: turn.answer },
          ],
          reasoningContent: turn.reasoning,
        },
        usage,
        'stop'
      )
    );
    push('step/end', { turnId, step: 0, stepId, finishReason: 'stop', usage });
    push('turn/end', { turnId, agentId: 'harness', sessionId, status: 'done', steps: 1, finishReason: 'stop', usage });
    return finalize(sessionId, seq, ts, raw);
  }

  const inputTokens = tokensOf(turn.ask);
  const outputTokens = tokensOf(turn.answer);
  const usage = { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
  push('turn/start', { turnId, agentId: 'harness', sessionId, model, inputId });
  push('step/start', { turnId, step: 0, stepId, sessionId });
  push('user/message', { id: inputId, role: 'user', content: turn.ask });
  push(
    'assistant/message',
    assistantPayload(
      sessionId,
      stepId,
      { role: 'assistant', content: [{ type: 'text', text: turn.answer }] },
      usage,
      'stop'
    )
  );
  push('step/end', { turnId, step: 0, stepId, finishReason: 'stop', usage });
  push('turn/end', { turnId, sessionId, status: 'done', steps: 1, finishReason: 'stop', usage });
  return finalize(sessionId, seq, ts, raw);
}
// The plain path above keeps the exact six events of the original fixture.

/**
 * @description One `tool/result` event of a pending call that the user just decided or answered.
 * @param {string} sessionId - session whose log receives the event.
 * @param {number} seq - sequence of the event.
 * @param {MockCallOutcome} outcome - the call and its result.
 * @param {number} ts - timestamp of the event, in milliseconds.
 * @return {HarnessSessionEvent} the `tool/result` event.
 * @function toolResultEvent
 * @memberOf module:stories/pages/session-fixture
 */
export function toolResultEvent(
  sessionId: string,
  seq: number,
  outcome: MockCallOutcome,
  ts: number
): HarnessSessionEvent {
  return toolResultEventOf(sessionId, seq, outcome, ts);
}

/**
 * @description The events that close a pending turn once its last call settled.
 * @summary Writes the closing `step/end` of step 0, step 1 with the final answer, and `turn/end`,
 * matching the order the agent loop writes after its tool batch finishes.
 * @param {string} sessionId - session whose log receives the events.
 * @param {number} seq - sequence of the first event.
 * @param {string} turnId - the open turn id.
 * @param {string} ask - the user message of the turn, for the usage estimate.
 * @param {readonly MockCallOutcome[]} outcomes - every call of the turn in call order.
 * @param {string} answer - the final answer of the turn.
 * @param {number} ts - timestamp of the first event, in milliseconds.
 * @return {HarnessSessionEvent[]} the closing events.
 * @function closingTurnEvents
 * @memberOf module:stories/pages/session-fixture
 */
export function closingTurnEvents(
  sessionId: string,
  seq: number,
  turnId: string,
  ask: string,
  outcomes: readonly MockCallOutcome[],
  answer: string,
  ts: number
): HarnessSessionEvent[] {
  const step0Id = `${turnId}:0`;
  const step1Id = `${turnId}:1`;
  const usage0 = usageOf(
    tokensOf(ask),
    tokensOf(outcomes.map((outcome) => JSON.stringify(outcome.args)).join(''))
  );
  const usage1 = usageOf(tokensOf(ask), tokensOf(answer));
  const raw: RawEvent[] = [
    {
      type: 'step/end',
      payload: {
        turnId,
        step: 0,
        stepId: step0Id,
        finishReason: 'tool-calls',
        usage: usage0,
        toolCalls: outcomes.map((outcome) => outcome.callId),
        toolResults: outcomes.map((outcome) => ({
          callId: outcome.callId,
          name: outcome.name,
          isError: outcome.isError === true,
        })),
      },
    },
    { type: 'step/start', payload: { turnId, step: 1, stepId: step1Id, sessionId } },
    {
      type: 'assistant/message',
      payload: assistantPayload(
        sessionId,
        step1Id,
        { role: 'assistant', content: [{ type: 'text', text: answer }] },
        usage1,
        'stop'
      ),
    },
    {
      type: 'step/end',
      payload: { turnId, step: 1, stepId: step1Id, finishReason: 'stop', usage: usage1, toolCalls: [], toolResults: [] },
    },
    {
      type: 'turn/end',
      payload: {
        turnId,
        agentId: 'harness',
        sessionId,
        status: 'done',
        steps: 2,
        finishReason: 'stop',
        usage: totalUsage([usage0, usage1]),
      },
    },
  ];
  return finalize(sessionId, seq, ts, raw);
}

/**
 * @description Every durable event of one session, one turn after another.
 * @param {MockSession} session - the session to expand.
 * @return {HarnessSessionEvent[]} the events in ascending sequence order.
 * @function sessionEvents
 * @memberOf module:stories/pages/session-fixture
 */
export function sessionEvents(session: MockSession): HarnessSessionEvent[] {
  const start = session.relativeToNow ? Date.now() - OPEN_TURN_START_OFFSET_MS : Date.parse(session.at);
  const events: HarnessSessionEvent[] = [];
  session.turns.forEach((turn, index) => {
    events.push(...turnEvents(session.id, events.length, `${session.id}:user:${index}`, turn, start + index * 10000));
  });
  return events;
}
