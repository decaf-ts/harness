import type { WorkflowBlockResult, WorkflowGateView, WorkflowRunEvent, WorkflowRunEventType, WorkflowRunStatus, WorkflowRunView } from '@decaf-ts/harness-core/ui/common';

/**
 * @description Per-block lifecycle state derived from a run's event stream.
 * @summary `output` accumulates streamed `workflow/chunk` text while a block is
 * running, and starts again when a chunk says `restart`; `logs` holds the block-scoped `workflow/log` and `workflow/notify`
 * lines.
 * @interface WorkflowLiveBlock
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export interface WorkflowLiveBlock {
  nodeId: string;
  kind?: string;
  status: string;
  output: string;
  logs: string[];
  error?: string;
  /** Tries the block has run; the last retry event carries its number. */
  attempts?: number;
  /** Cards the block made on the board, when it makes cards. */
  cards?: { id: string; title: string }[];
  startedAt?: number;
  endedAt?: number;
}

/**
 * @description One ordered run-log entry derived from a lifecycle event.
 * @interface WorkflowLiveLogEntry
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export interface WorkflowLiveLogEntry {
  seq: number;
  ts: number;
  type: WorkflowRunEventType;
  blockId?: string;
  text?: string;
  status?: string;
  error?: string;
}

/**
 * @description Live view of a workflow run assembled from streamed events.
 * @summary This is the UI-friendly projection of the backend `workflow/*`
 * stream: run status, pending gate, elapsed bounds, per-block progress, and an
 * ordered log. It is reconciled with the authoritative {@link WorkflowRunView}
 * for final costs and persisted results.
 * @interface WorkflowLiveRun
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export interface WorkflowLiveRun {
  runId: string;
  workflowId: string;
  status: WorkflowRunStatus;
  startedAt?: number;
  finishedAt?: number;
  pendingNodeId?: string;
  pendingOptions?: string[];
  /** Every gate that waits, in the order of the document. */
  pendingNodeIds?: string[];
  /** Options of each gate that waits, by block id. */
  pendingOptionsByNode?: Record<string, string[]>;
  /** Waiting gates with their time and approvals, as the run view gave them. */
  gates?: WorkflowGateView[];
  error?: string;
  totalCost?: number;
  totalTokens?: number;
  currency?: string;
  /** A call had no known price while a cap of the block or of the run was set. */
  capUnknown?: boolean;
  blocks: WorkflowLiveBlock[];
  logs: WorkflowLiveLogEntry[];
  lastSeq: number;
}

/**
 * @description Whether a run status is terminal (no further live frames).
 * @summary `paused` is not terminal: the run goes on from there.
 * @param {WorkflowRunStatus|string} status - the run status.
 * @return {boolean}
 * @function isWorkflowRunTerminal
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function isWorkflowRunTerminal(status: WorkflowRunStatus | string): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'blocked' || status === 'cancelled';
}

const RUN_STATUSES: ReadonlySet<string> = new Set([
  'pending',
  'running',
  'awaiting_human',
  'paused',
  'succeeded',
  'failed',
  'blocked',
  'cancelled',
]);

function asRunStatus(value: unknown, fallback: WorkflowRunStatus): WorkflowRunStatus {
  return typeof value === 'string' && RUN_STATUSES.has(value) ? (value as WorkflowRunStatus) : fallback;
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionsOf(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((option): option is string => typeof option === 'string') : undefined;
}

function gateApprovalsOf(value: unknown): { name: string; at: number }[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .map((entry) => (entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : undefined))
    .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry['name'] === 'string')
    .map((entry) => ({
      name: String(entry['name']),
      at: typeof entry['at'] === 'number' ? entry['at'] : 0,
    }));
}

function withLiveGate(
  existing: WorkflowGateView[] | undefined,
  nodeId: string,
  since: number,
  approvals?: { name: string; at: number }[],
  needed?: number,
  late?: boolean
): WorkflowGateView[] {
  const list = existing ?? [];
  const match = list.find((entry) => entry.nodeId === nodeId);
  const next: WorkflowGateView = match
    ? { ...match }
    : { nodeId, since, approvals: [], needed: needed ?? 1, mine: false };
  if (approvals) next.approvals = approvals;
  if (needed !== undefined) next.needed = needed;
  if (late) next.late = true;
  return match ? list.map((entry) => (entry.nodeId === nodeId ? next : entry)) : [...list, next];
}

function pendingIdsOf(state: { pendingNodeIds?: string[]; pendingNodeId?: string }): string[] {
  if (state.pendingNodeIds?.length) return state.pendingNodeIds;
  return state.pendingNodeId ? [state.pendingNodeId] : [];
}

function blocksFromResults(results: WorkflowBlockResult[]): WorkflowLiveBlock[] {
  return results.map((result) => ({
    nodeId: result.nodeId,
    kind: result.kind,
    status: result.status,
    output: result.output ?? '',
    logs: [],
    ...(result.error ? { error: result.error } : {}),
    ...(result.attempts !== undefined ? { attempts: result.attempts } : {}),
    ...(result.cards?.length ? { cards: result.cards } : {}),
    ...(result.startedAt ? { startedAt: result.startedAt } : {}),
    ...(result.endedAt ? { endedAt: result.endedAt } : {}),
  }));
}

/**
 * @description Seed a live run from an authoritative run view.
 * @summary Used the moment a `wait: false` run is created (status `running`) and
 * when opening a past run before its event history is loaded. The sequence
 * cursor starts at `-1`, so the first run event (sequence `0`) is applied.
 * @param {WorkflowRunView} view - the run view.
 * @return {WorkflowLiveRun}
 * @function liveRunFromView
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function liveRunFromView(view: WorkflowRunView): WorkflowLiveRun {
  const pendingNodeIds = view.pendingNodeIds?.length
    ? [...view.pendingNodeIds]
    : view.pendingNodeId
      ? [view.pendingNodeId]
      : [];
  const pendingNodeId = view.pendingNodeId ?? pendingNodeIds[0];
  const pendingOptions = view.pendingOptions;
  return {
    runId: view.id,
    workflowId: view.workflowId,
    status: view.status,
    ...(view.startedAt ? { startedAt: view.startedAt } : {}),
    ...(view.finishedAt ? { finishedAt: view.finishedAt } : {}),
    ...(pendingNodeId ? { pendingNodeId } : {}),
    ...(pendingOptions ? { pendingOptions } : {}),
    ...(pendingNodeIds.length ? { pendingNodeIds } : {}),
    ...(pendingNodeId && pendingOptions
      ? { pendingOptionsByNode: { [pendingNodeId]: [...pendingOptions] } }
      : {}),
    ...(view.gates?.length
      ? {
          gates: view.gates.map((gate) => ({
            ...gate,
            approvals: gate.approvals.map((entry) => ({ ...entry })),
          })),
        }
      : {}),
    ...(view.error ? { error: view.error } : {}),
    totalCost: view.totalCost,
    totalTokens: view.totalTokens,
    currency: view.currency,
    ...(view.capUnknown ? { capUnknown: true } : {}),
    blocks: blocksFromResults(view.results ?? []),
    logs: [],
    lastSeq: -1,
  };
}

function withBlock(
  state: WorkflowLiveRun,
  nodeId: string,
  update: (block: WorkflowLiveBlock) => WorkflowLiveBlock
): WorkflowLiveBlock[] {
  const existing = state.blocks.find((block) => block.nodeId === nodeId);
  const base: WorkflowLiveBlock = existing ?? {
    nodeId,
    status: 'pending',
    output: '',
    logs: [],
  };
  const next = update(base);
  return existing ? state.blocks.map((block) => (block.nodeId === nodeId ? next : block)) : [...state.blocks, next];
}

/**
 * @description Reduce one streamed event into the live run view.
 * @summary Pure and idempotent by `seq`: an event at or below `lastSeq` is
 * ignored, so a replayed history and a live buffer cannot duplicate a frame.
 * @param {WorkflowLiveRun} state - the current live run.
 * @param {WorkflowRunEvent} event - the next event.
 * @return {WorkflowLiveRun} the next live run.
 * @function applyWorkflowRunEvent
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function applyWorkflowRunEvent(state: WorkflowLiveRun, event: WorkflowRunEvent): WorkflowLiveRun {
  if (event.seq <= state.lastSeq) return state;
  const payload = event.payload ?? {};
  const blockId = event.blockId ?? textOf(payload['nodeId']);
  const log: WorkflowLiveLogEntry = {
    seq: event.seq,
    ts: event.ts,
    type: event.type,
    ...(blockId ? { blockId } : {}),
  };

  switch (event.type) {
    case 'workflow/run-start': {
      const status = asRunStatus(payload['status'], 'running');
      return {
        ...state,
        status,
        startedAt: state.startedAt ?? event.ts,
        lastSeq: event.seq,
        ...(status === 'awaiting_human'
          ? {}
          : {
              pendingNodeId: undefined,
              pendingOptions: undefined,
              pendingNodeIds: undefined,
              pendingOptionsByNode: undefined,
              gates: undefined,
            }),
        logs: [...state.logs, { ...log, status }],
      };
    }
    case 'workflow/block-start': {
      if (!blockId) {
        return { ...state, lastSeq: event.seq, logs: [...state.logs, log] };
      }
      const kind = textOf(payload['kind']);
      return {
        ...state,
        status: state.status === 'awaiting_human' ? 'running' : state.status,
        blocks: withBlock(state, blockId, (block) => ({
          ...block,
          status: 'running',
          startedAt: event.ts,
          ...(kind ? { kind } : {}),
        })),
        lastSeq: event.seq,
        logs: [...state.logs, log],
      };
    }
    case 'workflow/chunk': {
      const text = textOf(payload['text']) ?? '';
      const restart = payload['restart'] === true;
      if (!blockId || (!text && !restart)) {
        return { ...state, lastSeq: event.seq };
      }
      return {
        ...state,
        blocks: withBlock(state, blockId, (block) => ({
          ...block,
          status: block.status === 'running' ? 'running' : block.status,
          output: restart ? text : block.output + text,
        })),
        lastSeq: event.seq,
      };
    }
    case 'workflow/log': {
      const text = textOf(payload['message']) ?? textOf(payload['line']) ?? textOf(payload['text']);
      const next: WorkflowLiveRun = {
        ...state,
        lastSeq: event.seq,
        logs: [...state.logs, { ...log, ...(text ? { text } : {}) }],
      };
      if (!blockId || !text) return next;
      return {
        ...next,
        blocks: withBlock(next, blockId, (block) => ({
          ...block,
          logs: [...block.logs, text],
        })),
      };
    }
    case 'workflow/block-retry': {
      const attempt = typeof payload['attempt'] === 'number' ? payload['attempt'] : undefined;
      const error = textOf(payload['error']);
      const next: WorkflowLiveRun = {
        ...state,
        lastSeq: event.seq,
        logs: [...state.logs, { ...log, ...(error ? { error } : {}) }],
      };
      if (!blockId) return next;
      return {
        ...next,
        blocks: withBlock(next, blockId, (block) => ({
          ...block,
          status: block.status === 'pending' ? 'running' : block.status,
          ...(attempt !== undefined ? { attempts: attempt } : {}),
        })),
      };
    }
    case 'workflow/block-end': {
      const status = asRunStatus(payload['status'], 'succeeded');
      const error = textOf(payload['error']);
      const output = textOf(payload['output']);
      const blocks = blockId
        ? withBlock(state, blockId, (block) => ({
            ...block,
            status,
            endedAt: event.ts,
            ...(error ? { error } : {}),
            ...(output ? { output } : {}),
          }))
        : state.blocks;
      const waiting = blockId ? pendingIdsOf(state).filter((id) => id !== blockId) : pendingIdsOf(state);
      const optionsByNode = { ...(state.pendingOptionsByNode ?? {}) };
      if (blockId) delete optionsByNode[blockId];
      const gates = state.gates?.filter((gate) => gate.nodeId !== blockId);
      const stillRunning = blocks.some((block) => block.nodeId !== blockId && block.status === 'running');
      const first = waiting[0];
      const next: WorkflowLiveRun = {
        ...state,
        status: waiting.length && !stillRunning ? 'awaiting_human' : state.status,
        lastSeq: event.seq,
        blocks,
        pendingNodeIds: waiting.length ? waiting : undefined,
        pendingNodeId: first,
        pendingOptions: first
          ? optionsByNode[first] ?? (first === state.pendingNodeId ? state.pendingOptions : undefined)
          : undefined,
        pendingOptionsByNode: Object.keys(optionsByNode).length ? optionsByNode : undefined,
        ...(gates?.length ? { gates } : { gates: undefined }),
        logs: [...state.logs, { ...log, status, ...(error ? { error } : {}) }],
      };
      return next;
    }
    case 'workflow/gate': {
      const options = optionsOf(payload['options']);
      const pendingNodeIds = blockId ? [...new Set([...pendingIdsOf(state), blockId])] : pendingIdsOf(state);
      const optionsByNode = { ...(state.pendingOptionsByNode ?? {}) };
      if (blockId && options) optionsByNode[blockId] = options;
      const first = pendingNodeIds[0];
      const firstOptions = first
        ? optionsByNode[first] ?? (first === blockId ? options : state.pendingOptions)
        : undefined;
      const blocks = blockId
        ? withBlock(state, blockId, (block) => ({
            ...block,
            status: 'awaiting_human',
          }))
        : state.blocks;
      const approvals = gateApprovalsOf(payload['approvals']);
      const needed = typeof payload['needed'] === 'number' ? payload['needed'] : undefined;
      const gates = blockId ? withLiveGate(state.gates, blockId, event.ts, approvals, needed) : state.gates;
      const othersRunning = blocks.some((block) => block.nodeId !== blockId && block.status === 'running');
      return {
        ...state,
        status: othersRunning ? state.status : 'awaiting_human',
        lastSeq: event.seq,
        blocks,
        pendingNodeIds: pendingNodeIds.length ? pendingNodeIds : undefined,
        pendingNodeId: first,
        pendingOptions: firstOptions,
        pendingOptionsByNode: Object.keys(optionsByNode).length ? optionsByNode : undefined,
        ...(gates?.length ? { gates } : {}),
        logs: [...state.logs, log],
      };
    }
    case 'workflow/gate-late': {
      const since = typeof payload['since'] === 'number' ? payload['since'] : event.ts;
      const gates = blockId ? withLiveGate(state.gates, blockId, since, undefined, undefined, true) : state.gates;
      return {
        ...state,
        lastSeq: event.seq,
        ...(gates?.length ? { gates } : {}),
        logs: [...state.logs, log],
      };
    }
    case 'workflow/notify': {
      const text = textOf(payload['message']);
      const next: WorkflowLiveRun = {
        ...state,
        lastSeq: event.seq,
        logs: [...state.logs, { ...log, ...(text ? { text } : {}) }],
      };
      if (!blockId || !text) return next;
      return {
        ...next,
        blocks: withBlock(next, blockId, (block) => ({
          ...block,
          logs: [...block.logs, text],
        })),
      };
    }
    case 'workflow/cancel': {
      const error = textOf(payload['reason']);
      return {
        ...state,
        status: 'cancelled',
        finishedAt: state.finishedAt ?? event.ts,
        lastSeq: event.seq,
        pendingNodeId: undefined,
        pendingOptions: undefined,
        pendingNodeIds: undefined,
        pendingOptionsByNode: undefined,
        gates: undefined,
        ...(error ? { error } : {}),
        logs: [...state.logs, { ...log, ...(error ? { error } : {}) }],
      };
    }
    case 'workflow/run-end': {
      const status = asRunStatus(payload['status'], 'succeeded');
      const error = textOf(payload['error']);
      const totalCost = typeof payload['totalCost'] === 'number' ? payload['totalCost'] : undefined;
      const terminal = isWorkflowRunTerminal(status);
      return {
        ...state,
        status,
        lastSeq: event.seq,
        ...(terminal
          ? {
              finishedAt: state.finishedAt ?? event.ts,
              pendingNodeId: undefined,
              pendingOptions: undefined,
              pendingNodeIds: undefined,
              pendingOptionsByNode: undefined,
              gates: undefined,
            }
          : {}),
        ...(error ? { error } : {}),
        ...(totalCost !== undefined ? { totalCost } : {}),
        logs: [...state.logs, { ...log, status, ...(error ? { error } : {}) }],
      };
    }
    default:
      return { ...state, lastSeq: event.seq, logs: [...state.logs, log] };
  }
}

/**
 * @description Replay a full event history into a live run view.
 * @param {WorkflowLiveRun} seed - the starting view (often from `liveRunFromView`).
 * @param {WorkflowRunEvent[]} events - ordered events.
 * @return {WorkflowLiveRun}
 * @function replayWorkflowRunEvents
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function replayWorkflowRunEvents(seed: WorkflowLiveRun, events: WorkflowRunEvent[]): WorkflowLiveRun {
  return events.reduce(applyWorkflowRunEvent, seed);
}

/**
 * @description Fold the authoritative run results into a live view.
 * @summary Persisted results win over event-derived block state so a finished
 * or reopened run shows the exact status/output/cost the backend recorded, while
 * streamed log lines and accumulated chunk text are preserved.
 * @param {WorkflowLiveRun} live - the event-derived live view.
 * @param {WorkflowRunView} view - the authoritative run view.
 * @return {WorkflowLiveRun}
 * @function mergeWorkflowRunView
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function mergeWorkflowRunView(live: WorkflowLiveRun, view: WorkflowRunView): WorkflowLiveRun {
  const authoritative = blocksFromResults(view.results ?? []);
  const blocks = live.blocks.map((block) => {
    const match = authoritative.find((entry) => entry.nodeId === block.nodeId);
    if (!match) return block;
    return {
      ...block,
      kind: match.kind ?? block.kind,
      status: match.status,
      output: match.output || block.output,
      ...(match.error ? { error: match.error } : {}),
      ...(match.attempts !== undefined ? { attempts: match.attempts } : {}),
      ...(match.cards?.length ? { cards: match.cards } : {}),
      ...(match.startedAt ? { startedAt: match.startedAt } : {}),
      ...(match.endedAt ? { endedAt: match.endedAt } : {}),
    };
  });
  for (const entry of authoritative) {
    if (!blocks.some((block) => block.nodeId === entry.nodeId)) {
      blocks.push(entry);
    }
  }
  const status = isWorkflowRunTerminal(view.status) ? view.status : live.status;
  const terminal = isWorkflowRunTerminal(status);
  const pendingNodeIds = terminal
    ? []
    : (view.pendingNodeIds?.length
        ? view.pendingNodeIds
        : live.pendingNodeIds?.length
          ? live.pendingNodeIds
          : pendingIdsOf({
              ...(view.pendingNodeId ? { pendingNodeId: view.pendingNodeId } : {}),
              ...(live.pendingNodeId ? { pendingNodeId: live.pendingNodeId } : {}),
            }));
  const pendingNodeId = terminal ? undefined : pendingNodeIds[0] ?? view.pendingNodeId ?? live.pendingNodeId;
  const optionsByNode = { ...(live.pendingOptionsByNode ?? {}) };
  if (view.pendingNodeId && view.pendingOptions) {
    optionsByNode[view.pendingNodeId] = [...view.pendingOptions];
  }
  const keptOptions = Object.fromEntries(
    Object.entries(optionsByNode).filter(([id]) => pendingNodeIds.includes(id))
  );
  const pendingOptions = terminal
    ? undefined
    : pendingNodeId
      ? optionsByNode[pendingNodeId] ??
        (pendingNodeId === view.pendingNodeId ? view.pendingOptions : undefined) ??
        (pendingNodeId === live.pendingNodeId ? live.pendingOptions : undefined)
      : undefined;
  return {
    ...live,
    status,
    ...(view.startedAt ? { startedAt: view.startedAt } : {}),
    ...(view.finishedAt ? { finishedAt: view.finishedAt } : {}),
    pendingNodeId,
    pendingOptions,
    pendingNodeIds: pendingNodeIds.length ? pendingNodeIds : undefined,
    pendingOptionsByNode: Object.keys(keptOptions).length ? keptOptions : undefined,
    ...(terminal
      ? { gates: undefined }
      : view.gates !== undefined
        ? {
            gates: view.gates.map((gate) => ({
              ...gate,
              approvals: gate.approvals.map((entry) => ({ ...entry })),
            })),
          }
        : { gates: live.gates }),
    ...(view.error ? { error: view.error } : {}),
    totalCost: view.totalCost,
    totalTokens: view.totalTokens,
    currency: view.currency,
    ...(view.capUnknown || live.capUnknown ? { capUnknown: true } : {}),
    blocks,
  };
}
