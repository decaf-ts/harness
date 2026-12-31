import type { LlmServiceLike } from "../agent/AgentLoopService";
import { MAX_TASK_PROMPT_CHARS } from "../agentic/AgenticRunService";
import type { LlmSelection } from "../ai/models";
import { agentOutputLimit, type AgentApprovalMode } from "../../../shared/agents";
import type {
  LlmChunkHandler,
  LlmRequest,
  LlmResponse,
  LlmUsage,
} from "../llm/LlmService";
import {
  type BlockKind,
  type BranchLabel,
  type WorkflowBlock,
  type WorkflowBlockCost,
  type WorkflowBlockResult,
  type WorkflowDocument,
  type WorkflowEdge,
  type WorkflowGateApproval,
  type WorkflowGateState,
  type WorkflowRetryState,
  type WorkflowRunState,
  type WorkflowRunStatus,
  edgeKey,
} from "./types";
import { validateWorkflowDocument } from "./validation";
import {
  atOnceOf,
  DEFAULT_COMMAND_MINUTES,
  DEFAULT_RETRY_SECONDS,
  gateOf,
  limitsOf,
} from "./limits";
import { pathsOf } from "./paths";
import {
  checkAnswer,
  hasAnswerForm,
  readForm,
  type AnswerForm,
} from "./answerForm";
import { WorkflowRunError, WorkflowValidationError } from "./errors";
import {
  WORKFLOW_BLOCK_END_EVENT,
  WORKFLOW_BLOCK_RETRY_EVENT,
  WORKFLOW_BLOCK_START_EVENT,
  WORKFLOW_CANCEL_EVENT,
  WORKFLOW_CHUNK_EVENT,
  WORKFLOW_GATE_EVENT,
  WORKFLOW_GATE_LATE_EVENT,
  WORKFLOW_NOTIFY_EVENT,
} from "./events";

/**
 * @description Shape of a recorded cost row consumed by the executor.
 * @summary A structural subset of the cost service row so the executor can
 * aggregate per-block cost without depending on the concrete model.
 * @interface WorkflowCostRowLike
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowCostRowLike {
  totalCost: number;
  inputCost: number;
  outputCost: number;
  currency: string;
  inputTokens: number;
  outputTokens: number;
  priceKnown: boolean;
}

/**
 * @description Sink that records LLM usage and returns the priced row.
 * @summary The cost service satisfies this interface; tests may supply an
 * in-memory implementation.
 * @interface WorkflowCostSink
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowCostSink {
  record(input: {
    projectId?: string;
    runId?: string;
    agentId?: string;
    blockId?: string;
    provider: string;
    model: string;
    usage: LlmUsage;
  }): WorkflowCostRowLike;
}

/**
 * @description Resolved agent selection used by `agent` blocks.
 * @summary Supplies the persona and model preferences for an agent profile so
 * the executor can pick provider/model per block.
 * @interface WorkflowAgentSelection
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowAgentSelection {
  id?: string;
  persona?: string;
  provider?: string;
  model?: string;
  cheapModel?: string;
  fallbackModel?: string;
  /** Whole system text of the agent when resolved by `runtimeOf`. */
  systemPrompt?: string;
  /** Reserves of the agent, tried in order through the routing chain. */
  reserves?: readonly { provider: string; model: string }[];
  /** Reasoning effort of each call. */
  effort?: string;
  /** Output limit of the agent, before the ceiling of the server. */
  maxTokens?: number;
  /** Approval mode of the agent, for the check of a start by a person. */
  approvalMode?: AgentApprovalMode;
  /** Version of the agent the run kept; absent is the present one. */
  revision?: number;
}

/**
 * @description Minimal selector surface used by an `llm` or `agent` block
 * @summary A workflow block asks the selector's `clientFor` for each selection
 * and never switches the active provider.
 * @interface WorkflowSelectorLike
 * @category Workflow
 */
export interface WorkflowSelectorLike extends LlmServiceLike {
  clientFor?(
    provider: string,
    model: string,
    ...args: any[]
  ): Promise<LlmServiceLike>;
  replacedSelection?<T extends { provider?: string; model?: string }>(
    selection: T
  ): T;
  models?(provider?: string): string[];
}

/**
 * @description Minimal routing surface used by an agent block
 * @summary The routing service runs the primary and reserve selections in
 * order and records fallback triggers.
 * @interface WorkflowRoutingLike
 * @category Workflow
 */
export interface WorkflowRoutingLike {
  executeWithFallback<T>(
    options: {
      requestedRole?: "primary";
      agentId?: string;
      blockId?: string;
      selection?: LlmSelection;
      reserves?: readonly { provider: string; model: string }[];
      execute: (selection: LlmSelection) => Promise<T>;
    },
    ...args: any[]
  ): Promise<{ result: T; selection: LlmSelection }>;
}

/**
 * @description Context passed to a command handler.
 * @summary Exposes the current input, interpolatable variables, and the block
 * being executed.
 * @interface WorkflowCommandContext
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowCommandContext {
  input: string;
  variables: Record<string, any>;
  block: WorkflowBlock;
}

/**
 * @description Handler invoked for a `command` block, keyed by command name.
 * @typedef {Function} WorkflowCommandHandler
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type WorkflowCommandHandler = (
  context: WorkflowCommandContext
) => unknown | Promise<unknown>;

/**
 * @description Context passed to the `runCommand` handler of a `command` block
 * @summary Gives the input of the run, the output of the previous block, the
 * variables of the run and the abort signal, so a value is given to the
 * command as data and never written in its text.
 * @interface WorkflowCommandRunContext
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowCommandRunContext {
  input: string;
  lastOutput?: string;
  /** The data that entered the command block, read by `{{last.<path>}}`. */
  lastData?: unknown;
  variables: Record<string, any>;
  signal?: AbortSignal;
}

/**
 * @description Options controlling a single {@link executeWorkflow} call.
 * @summary Provides the run input/variables, optional LLM and cost wiring, the
 * named command handlers, agent resolution, an event emitter, any prior state
 * to resume from, and human-gate approval decisions. Gate decisions are
 * fail-closed: an `approvals` value only advances a gate when it matches one of
 * the gate's configured `options` (or the default `approve`/`reject`) *and* is
 * an explicit approve token (`approve`, `approved`, `yes`, `y`, `true`, `ok`,
 * `okay`); anything else blocks the run.
 * @interface WorkflowExecutorOptions
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowExecutorOptions {
  input?: string;
  variables?: Record<string, any>;
  provider?: string;
  model?: string;
  projectId?: string;
  runId?: string;
  agentProfileId?: string;
  llm?: LlmServiceLike;
  routing?: WorkflowRoutingLike;
  cost?: WorkflowCostSink;
  commands?: Map<string, WorkflowCommandHandler>;
  resolveAgent?: (id: string) => WorkflowAgentSelection | undefined;
  /**
   * @description Runs a `command` block with a text in `command`
   * @summary Called for a block of kind `command` whose `command` has a text
   * when no named handler of `commands` matches; its `output` is the output of
   * the block. Without it, and for a block with no `command`, the block
   * answers `message` as before.
   */
  runCommand?: (
    block: WorkflowBlock,
    context: WorkflowCommandRunContext
  ) => Promise<{ output: string }>;
  /**
   * @description Runs an `agent` block as a full agent conversation with its tools.
   * @summary Used for a block of kind `agent` with a resolved agent and no model
   * of its own; every other block stays one model call.
   */
  runAgent?: (request: {
    agent: WorkflowAgentSelection;
    blockId: string;
    prompt: string;
    signal?: AbortSignal;
    onChunk: LlmChunkHandler;
    /** Output limit of the turn asked by the block, never above the agent's. */
    maxOutputTokens?: number;
  }) => Promise<{ output: string; usage: LlmUsage; costs: WorkflowCostRowLike[] }>;
  /**
   * @description Awaited right before each model call of an `llm` or `agent`
   * block the executor makes itself, for each reserve tried too.
   * @summary A failure stops the block with its message. An `agent` block that
   * runs through `runAgent` calls no model here.
   */
  beforeCall?: (call: {
    blockId: string;
    provider: string;
    model: string;
    agentId?: string;
  }) => Promise<void>;
  emit?: (type: string, payload: Record<string, any>) => void;
  /**
   * @description Decisions keyed by gate node id from a prior run.
   * @summary A decision must be one of the gate's configured options and an
   * explicit approve token; any other value leaves the gate unapproved so it
   * blocks instead of advancing.
   */
  approvals?: Record<string, string>;
  /**
   * @description Gates whose refusal is a late refusal from the deadline
   * @summary Used by `gateDue` for a run that is not live: the gate fails with
   * `Nobody answered in <n> hours`, takes the `failed` route when it has one,
   * else blocks the run.
   */
  lateGates?: string[];
  prior?: WorkflowRunState;
  /**
   * @description Abort signal for cooperative cancellation.
   * @summary Checked before every block and passed to LLM calls via
   * {@link LlmRequest.signal}, so an aborted run stops promptly and returns a
   * `cancelled` result instead of a failure.
   */
  signal?: AbortSignal;
  /**
   * @description Whether a pause was asked, asked before each block and in the
   * wait of a try
   * @summary `true` ends the loop with `status: "paused"` and the state as it
   * is; the block at work always finishes first, and a pause asked before the
   * end wins over a gate that still waits. A block paused in a retry
   * wait keeps a `pending` result with the tries and cost so far, ends its
   * live block as `pending`, and the resume accumulates onto that spend.
   */
  pauseAsked?: () => boolean;
  /**
   * @description Source of gate answers while the run goes on
   * @summary A listener receives `(nodeId, decision)` for each answer given
   * while the loop waits; an answer is taken when that gate is waiting and no
   * answer was taken for it before.
   */
  answers?: {
    onAnswer(
      listener: (
        nodeId: string,
        decision: string,
        meta?: WorkflowGateAnswerMeta
      ) => void
    ): () => void;
  };
  /**
   * @description Called when a gate begins to wait or is answered while the
   * loop goes on, with the state as it is
   * @summary Lets the service store the `pendingNodeIds` of a run that is
   * still `running`, together with its state at that moment.
   */
  onGates?: (snapshot: WorkflowGateSnapshot) => void | Promise<void>;
}

/**
 * @description Extra facts carried by an answer to a gate that waits
 * @summary `by` is the device that approved; `late` marks a late event from
 * `gateDue`: with decision `remind` the gate stays waiting and turns late, with
 * any other decision the refusal is a late refusal.
 * @interface WorkflowGateAnswerMeta
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowGateAnswerMeta {
  by?: { id: string; name: string };
  late?: boolean;
}

/**
 * @description State of a run at the moment a gate waits or is answered
 * @summary Carries the run state and its waiting gates in the order of the
 * document, so a service can store them while the run is still `running`.
 * @interface WorkflowGateSnapshot
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowGateSnapshot {
  state: WorkflowRunState;
  pendingNodeIds: string[];
  pendingNodeId?: string;
  pendingOptions?: string[];
}

/**
 * @description Outcome of an {@link executeWorkflow} call.
 * @summary Reports the terminal or paused `status`, the updated state, the
 * pending human-gate node when paused, per-block and aggregate cost, and the
 * final output.
 * @interface WorkflowExecutionResult
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowExecutionResult {
  status: WorkflowRunStatus;
  state: WorkflowRunState;
  pendingNodeId?: string;
  pendingOptions?: string[];
  /** Every gate that still waits, in the order of the document. */
  pendingNodeIds?: string[];
  error?: string;
  costByBlock: Record<string, WorkflowBlockCost>;
  totalCost: number;
  totalTokens: number;
  currency: string;
  output?: string;
  /** A call had no known price while a cap of the block or of the run was set. */
  capUnknown?: boolean;
}

const APPROVE = new Set([
  "approve",
  "approved",
  "yes",
  "y",
  "true",
  "ok",
  "okay",
]);

const FORBIDDEN_PATH_SEGMENTS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

const DEFAULT_GATE_OPTIONS = ["approve", "reject"] as const;

function nowOf(): number {
  return Date.now();
}

/**
 * @description Extract a human-readable cancellation reason from an abort signal.
 * @param {AbortSignal} [signal] - the run's abort signal.
 * @returns {string | undefined} the reason text when the signal carries one.
 * @function cancellationReason
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
function cancellationReason(signal?: AbortSignal): string | undefined {
  const reason = signal?.reason;
  if (typeof reason === "string" && reason.trim().length) return reason;
  if (reason instanceof Error && reason.message.trim().length) {
    return reason.message;
  }
  return undefined;
}

function gateOptions(node: WorkflowBlock): string[] {
  return Array.isArray(node.options) && node.options.length
    ? node.options
    : [...DEFAULT_GATE_OPTIONS];
}

function isApprovedGateDecision(node: WorkflowBlock, decision: string): boolean {
  const normalized = decision.trim().toLowerCase();
  const options = gateOptions(node).map((entry) =>
    String(entry).trim().toLowerCase()
  );
  if (!options.includes(normalized)) return false;
  return APPROVE.has(normalized);
}

function incomingEdges(document: WorkflowDocument): Map<string, WorkflowEdge[]> {
  const map = new Map<string, WorkflowEdge[]>();
  for (const edge of document.edges ?? []) {
    const list = map.get(edge.to) ?? [];
    list.push(edge);
    map.set(edge.to, list);
  }
  return map;
}

function outgoingEdges(document: WorkflowDocument): Map<string, WorkflowEdge[]> {
  const map = new Map<string, WorkflowEdge[]>();
  for (const edge of document.edges ?? []) {
    const list = map.get(edge.from) ?? [];
    list.push(edge);
    map.set(edge.from, list);
  }
  return map;
}

function readLastPath(lastData: unknown, path: string): unknown {
  if (lastData === undefined || lastData === null) return undefined;
  if (typeof lastData !== "object" && typeof lastData !== "function") {
    return undefined;
  }
  return readPath(lastData as Record<string, any>, path);
}

function interpolate(
  text: string | undefined,
  variables: Record<string, any>,
  input: string,
  lastOutput?: string,
  lastData?: unknown
): string {
  if (!text) return "";
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, path: string) => {
    if (path === "input") return input;
    if (path === "last" || path === "lastOutput") return lastOutput ?? "";
    let value: unknown;
    if (path.startsWith("last.")) {
      value = readLastPath(lastData, path.slice(5));
    } else if (path.startsWith("lastOutput.")) {
      value = undefined;
    } else {
      value = readPath(variables, path);
    }
    if (value === undefined || value === null) return "";
    return typeof value === "string" ? value : JSON.stringify(value);
  });
}

/**
 * @description Read a dotted path of a variables object, prototype-safely
 * @summary `__proto__`, `constructor` and `prototype` segments resolve to
 * `undefined`, so a crafted path cannot reach the object prototype.
 * @param {Record<string, any>} source - the variables object.
 * @param {string} path - the dotted path.
 * @return {unknown} the value, or `undefined` when absent or forbidden.
 * @function readPath
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function readPath(source: Record<string, any>, path: string): unknown {
  if (!path) return undefined;
  const parts = path.split(".");
  let current: any = source;
  for (const part of parts) {
    if (!part || FORBIDDEN_PATH_SEGMENTS.has(part)) return undefined;
    if (current === undefined || current === null) return undefined;
    if (typeof current !== "object" && typeof current !== "function") {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) return undefined;
    current = current[part];
  }
  return current;
}

/**
 * @description Evaluate a branch block's condition expression.
 * @summary Supports `||`/`&&` composition, `!` negation, and
 * `==`/`!=`/`>`/`<`/`>=`/`<=` comparisons over variables, `input`, and `last`;
 * an empty condition is treated as `true`. Bare operands fall back to
 * truthiness. Variable paths are resolved prototype-safely: `__proto__`,
 * `constructor`, and `prototype` segments resolve to `undefined`, so a crafted
 * condition cannot reach the object prototype.
 * @param {string|undefined} condition - the condition expression.
 * @param {Record<string, any>} variables - the current variables.
 * @param {string} input - the run input.
 * @param {string} [lastOutput] - the previous block output.
 * @param {unknown} [lastData] - the data that entered the block, read by `last.<path>`.
 * @returns {boolean} the evaluated result.
 * @function evaluateCondition
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function evaluateCondition(
  condition: string | undefined,
  variables: Record<string, any>,
  input: string,
  lastOutput?: string,
  lastData?: unknown
): boolean {
  const scoped = { ...variables, input, last: lastOutput };
  const expr = (condition ?? "").trim();
  if (!expr) return true;
  return expr
    .split("||")
    .some((clause) =>
      clause
        .split("&&")
        .every((part) => evalClause(part.trim(), scoped, lastData))
    );
}

function operandValue(
  token: string,
  scoped: Record<string, any>,
  lastData?: unknown
): unknown {
  const trimmed = token.trim();
  if (!trimmed) return undefined;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (trimmed.startsWith("last.")) {
    return readLastPath(lastData, trimmed.slice(5));
  }
  return readPath(scoped, trimmed);
}

function truthy(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim().length > 0 && value !== "false";
  return Boolean(value);
}

function evalClause(
  clause: string,
  scoped: Record<string, any>,
  lastData?: unknown
): boolean {
  if (!clause) return true;
  if (clause.startsWith("!")) {
    return !truthy(operandValue(clause.slice(1), scoped, lastData));
  }
  const match = clause.match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
  if (!match) return truthy(operandValue(clause, scoped, lastData));
  const left = operandValue(match[1], scoped, lastData);
  const right = operandValue(match[3], scoped, lastData);
  const op = match[2];
  switch (op) {
    case "==":
      return String(left) === String(right);
    case "!=":
      return String(left) !== String(right);
    case ">":
      return Number(left) > Number(right);
    case "<":
      return Number(left) < Number(right);
    case ">=":
      return Number(left) >= Number(right);
    case "<=":
      return Number(left) <= Number(right);
    default:
      return false;
  }
}

function emptyCost(): WorkflowBlockCost {
  return {
    totalCost: 0,
    inputCost: 0,
    outputCost: 0,
    currency: "USD",
    inputTokens: 0,
    outputTokens: 0,
    calls: 0,
    priceKnown: false,
  };
}

function addCost(target: WorkflowBlockCost, row: WorkflowCostRowLike): void {
  target.totalCost += row.totalCost;
  target.inputCost += row.inputCost;
  target.outputCost += row.outputCost;
  target.currency = row.currency;
  target.inputTokens += row.inputTokens;
  target.outputTokens += row.outputTokens;
  target.calls += 1;
  target.priceKnown = target.priceKnown || row.priceKnown;
}

function mergeBlockCost(
  carried: WorkflowBlockCost | undefined,
  current: WorkflowBlockCost
): WorkflowBlockCost {
  if (!carried) return { ...current };
  return {
    totalCost: carried.totalCost + current.totalCost,
    inputCost: carried.inputCost + current.inputCost,
    outputCost: carried.outputCost + current.outputCost,
    currency: current.currency || carried.currency,
    inputTokens: carried.inputTokens + current.inputTokens,
    outputTokens: carried.outputTokens + current.outputTokens,
    calls: carried.calls + current.calls,
    priceKnown: carried.priceKnown || current.priceKnown,
  };
}

interface ModelRef {
  provider: string;
  model: string;
}

function splitModelRef(
  text: unknown,
  fallbackProvider: string
): ModelRef | undefined {
  if (typeof text !== "string") return undefined;
  const trimmed = text.trim();
  if (!trimmed.length) return undefined;
  const slash = trimmed.indexOf("/");
  if (slash < 0) return { provider: fallbackProvider, model: trimmed };
  const provider = trimmed.slice(0, slash).trim();
  const model = trimmed.slice(slash + 1).trim();
  if (!provider.length || !model.length) return undefined;
  return { provider, model };
}

function appModelOf(options: WorkflowExecutorOptions): ModelRef | undefined {
  const llm = options.llm as
    | {
        provider?: string;
        modelName?: string;
        defaultSelectionSnapshot?: { provider?: string; model?: string };
      }
    | undefined;
  const snapshot = llm?.defaultSelectionSnapshot;
  if (snapshot?.provider && snapshot?.model) {
    return { provider: snapshot.provider, model: snapshot.model };
  }
  if (llm?.provider && llm?.modelName) {
    return { provider: llm.provider, model: llm.modelName };
  }
  return undefined;
}

function formNote(form: AnswerForm | undefined, refused?: string): string {
  if (!form) return "";
  const base = `Answer only with JSON of this form: ${JSON.stringify(form)}`;
  return refused !== undefined ? `${base}\nYour last answer was refused: ${refused}` : base;
}

function withNote(text: string, note: string): string {
  if (!note) return text;
  return text ? `${text}\n\n${note}` : note;
}

function answerValueOf(output: string | undefined): unknown {
  if (typeof output !== "string") return undefined;
  const trimmed = output.trim();
  if (!trimmed.length) return undefined;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed !== null && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block): block is { text?: string } => !!block && typeof block === "object")
    .map((block) => block.text ?? "")
    .join("");
}


function runCostOf(costByBlock: Record<string, WorkflowBlockCost>): number {
  let total = 0;
  for (const entry of Object.values(costByBlock)) total += entry.totalCost;
  return total;
}

const PAUSE_POLL_MS = 25;

function waitForRetry(
  seconds: number,
  signal?: AbortSignal,
  pauseAsked?: () => boolean
): Promise<"ok" | "aborted" | "paused"> {
  if (signal?.aborted) return Promise.resolve("aborted");
  if (pauseAsked?.()) return Promise.resolve("paused");
  if (!seconds || seconds <= 0) return Promise.resolve("ok");
  return new Promise((resolve) => {
    let poll: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: "ok" | "aborted" | "paused"): void => {
      clearTimeout(timer);
      if (poll !== undefined) clearTimeout(poll);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = (): void => finish("aborted");
    const deadline = Date.now() + seconds * 1000;
    const check = (): void => {
      if (signal?.aborted) return finish("aborted");
      if (pauseAsked?.()) return finish("paused");
      const remaining = deadline - Date.now();
      if (remaining <= 0) return finish("ok");
      poll = setTimeout(check, Math.min(PAUSE_POLL_MS, remaining));
    };
    const timer = setTimeout(() => finish("ok"), seconds * 1000);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (pauseAsked) poll = setTimeout(check, PAUSE_POLL_MS);
  });
}

/**
 * @description Internal error marking a block aborted because another path failed
 * @summary Never leaves the executor; it lets the block record the stop text
 * without taking its route `failed` and without a new try.
 * @class BlockStoppedError
 * @extends WorkflowRunError
 * @category Workflow
 */
class BlockStoppedError extends WorkflowRunError {}

/**
 * @description Execute a validated workflow document.
 * @summary Runs ready blocks in the order of `validation.order`, letting
 * blocks in different paths of one `parallel` work at the same time under its
 * `atOnce` limit and giving each block what the taken edges into it passed;
 * each block is run by kind, interpolating `{{...}}` templates, recording
 * per-block cost through the {@link WorkflowCostSink}, emitting `workflow/*`
 * events, and waiting at human gates while other paths go on. Supply `prior`
 * state (and `approvals`, or `answers` for a gate answered while it runs) to
 * resume a paused run. Throws {@link WorkflowValidationError} when the document
 * is invalid.
 *
 * Human gates are fail-closed: a decision must be one of the gate's configured
 * `options` (or the default `approve`/`reject`) and must be an explicit approve
 * token; any other decision marks the run `blocked` rather than advancing it.
 * Cancellation is cooperative: an aborted `options.signal` stops the loop before
 * the next block, is forwarded to in-flight LLM calls via `LlmRequest.signal`,
 * and yields a `cancelled` result (with the abort reason reported in `error`)
 * instead of a `failed` one.
 * Template interpolation and condition resolution are prototype-safe, so
 * `__proto__`, `constructor`, and `prototype` path segments never resolve.
 * @param {WorkflowDocument} document - the document to execute.
 * @param {WorkflowExecutorOptions} [options] - execution options.
 * @returns {Promise<WorkflowExecutionResult>} the run outcome and state.
 * @function executeWorkflow
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export async function executeWorkflow(
  document: WorkflowDocument,
  options: WorkflowExecutorOptions = {}
): Promise<WorkflowExecutionResult> {
  const validation = validateWorkflowDocument(document);
  if (!validation.valid) {
    throw new WorkflowValidationError(
      `Workflow is invalid: ${validation.issues
        .map((entry) => entry.message)
        .join("; ")}`,
      validation.issues
    );
  }
  const input = typeof options.input === "string" ? options.input : "";
  const byId = new Map<string, WorkflowBlock>();
  for (const node of document.nodes) byId.set(node.id, node);
  const incoming = incomingEdges(document);
  const outgoing = outgoingEdges(document);
  const paths = pathsOf(document);
  const prior = options.prior;
  const results: Record<string, WorkflowBlockResult> = Object.assign(
    Object.create(null),
    prior?.results ?? {}
  );
  const taken = new Set<string>(prior?.takenEdges ?? []);
  const variables: Record<string, any> = {
    ...(document.variables ?? {}),
    ...(prior?.variables ?? {}),
    ...(options.variables ?? {}),
  };
  const approvals = Object.assign(
    Object.create(null),
    options.approvals ?? {}
  );
  const gates: Record<string, WorkflowGateState> = Object.create(null);
  for (const [nodeId, gate] of Object.entries(prior?.gates ?? {})) {
    if (results[nodeId]?.status !== "awaiting_human") continue;
    gates[nodeId] = {
      since: typeof gate.since === "number" ? gate.since : nowOf(),
      ...(gate.due !== undefined ? { due: gate.due } : {}),
      ...(gate.late ? { late: true } : {}),
      approvals: Array.isArray(gate.approvals)
        ? gate.approvals.map((entry) => ({ ...entry }))
        : [],
    };
  }
  const lateGates = new Set<string>(options.lateGates ?? []);
  const pendingGateUpdates = new Set<string>();
  let gateSnapshotPending = false;
  const costByBlock: Record<string, WorkflowBlockCost> = Object.create(null);
  for (const result of Object.values(results)) {
    if (result.cost) costByBlock[result.nodeId] = { ...result.cost };
  }

  const emit = (type: string, payload: Record<string, any>): void => {
    if (!options.emit) return;
    try {
      options.emit(type, payload);
    } catch {
      void 0;
    }
  };

  let cancelled = false;
  let paused = false;
  let pausedInRetry = false;
  let capUnknown = false;
  let firstStop:
    | { status: "failed" | "blocked"; error: string; nodeId: string }
    | undefined;
  let stopReason: string | undefined;

  const entry = validation.entry;
  const memoPassed = new Map<string, string>();
  const memoEntered = new Map<string, string>();

  const passedOf = (nodeId: string): string => {
    const cached = memoPassed.get(nodeId);
    if (cached !== undefined) return cached;
    const result = results[nodeId];
    if (!result) return "";
    let passed: string;
    if (result.kind === "branch" || result.kind === "human") {
      passed =
        result.status === "succeeded" ? enteredOf(nodeId) : result.output ?? "";
    } else {
      passed = result.output ?? "";
    }
    if (
      result.status !== "awaiting_human" &&
      result.status !== "pending" &&
      result.status !== "running"
    ) {
      memoPassed.set(nodeId, passed);
    }
    return passed;
  };

  const enteredOf = (nodeId: string): string => {
    const cached = memoEntered.get(nodeId);
    if (cached !== undefined) return cached;
    const takenIn = (incoming.get(nodeId) ?? []).filter((edge) =>
      taken.has(edgeKey(edge))
    );
    let value: string;
    if (!takenIn.length) {
      value = input;
    } else if (takenIn.length === 1) {
      value = passedOf(takenIn[0].from);
    } else {
      value = takenIn
        .map((edge) => {
          const source = byId.get(edge.from);
          const label = source?.label?.trim() || edge.from;
          return `## ${label}\n${passedOf(edge.from)}`;
        })
        .join("\n\n");
    }
    memoEntered.set(nodeId, value);
    return value;
  };

  function dataOf(nodeId: string): unknown {
    const result = results[nodeId];
    if (!result) return undefined;
    if (result.kind === "branch" || result.kind === "human") {
      return result.status === "succeeded" ? enteredDataOf(nodeId) : result.data;
    }
    return result.data;
  }

  function enteredDataOf(nodeId: string): unknown {
    const takenIn = (incoming.get(nodeId) ?? []).filter((edge) =>
      taken.has(edgeKey(edge))
    );
    if (!takenIn.length) return undefined;
    if (takenIn.length === 1) return dataOf(takenIn[0].from);
    let found = false;
    const merged: Record<string, unknown> = {};
    for (const edge of takenIn) {
      if (FORBIDDEN_PATH_SEGMENTS.has(edge.from)) continue;
      const value = dataOf(edge.from);
      if (value === undefined) continue;
      merged[edge.from] = value;
      found = true;
    }
    return found ? merged : undefined;
  }

  const lastPassedOutput = (): string | undefined => {
    let last: string | undefined = prior?.lastOutput;
    for (const nodeId of validation.order) {
      if (results[nodeId]?.status === "succeeded") {
        last = passedOf(nodeId);
      }
    }
    return last;
  };

  const waitingGateIds = (): string[] =>
    (document.nodes ?? [])
      .filter((node) => results[node.id]?.status === "awaiting_human")
      .map((node) => node.id);

  const gatesSnapshot = (): Record<string, WorkflowGateState> | undefined => {
    const waiting = waitingGateIds();
    const kept: Record<string, WorkflowGateState> = {};
    for (const nodeId of waiting) {
      const gate = gates[nodeId];
      if (!gate) continue;
      kept[nodeId] = {
        ...gate,
        approvals: gate.approvals.map((entry) => ({ ...entry })),
      };
    }
    return Object.keys(kept).length ? kept : undefined;
  };

  const emitGate = (node: WorkflowBlock): void => {
    const gate = gateOptions(node);
    const gateConfig = gateOf(node);
    const gateState = gates[node.id];
    emit(WORKFLOW_GATE_EVENT, {
      nodeId: node.id,
      options: gate,
      approvals: (gateState?.approvals ?? []).map((entry) => ({
        name: entry.name,
        at: entry.at,
      })),
      needed: gateConfig.approvals,
    });
  };

  const snapshotGates = async (): Promise<void> => {
    if (!options.onGates) return;
    const pendingNodeIds = waitingGateIds();
    const first = pendingNodeIds[0];
    const lastOutput = lastPassedOutput();
    const gatesState = gatesSnapshot();
    await options.onGates({
      state: {
        variables: { ...variables },
        ...(lastOutput !== undefined ? { lastOutput } : {}),
        results: Object.fromEntries(
          Object.entries(results).map(([key, value]) => [key, { ...value }])
        ),
        takenEdges: [...taken],
        ...(gatesState ? { gates: gatesState } : {}),
      },
      pendingNodeIds,
      ...(first
        ? {
            pendingNodeId: first,
            pendingOptions: gateOptions(byId.get(first)!),
          }
        : {}),
    });
  };

  type BlockOutcome =
    | { type: "succeeded" }
    | { type: "failed-routed" }
    | { type: "failed"; error: string }
    | { type: "blocked"; error: string }
    | { type: "gate" }
    | { type: "paused" }
    | { type: "cancelled" }
    | { type: "stopped"; error: string };

  const atWork = new Map<string, AbortController>();

  const triggerStop = (
    node: WorkflowBlock,
    status: "failed" | "blocked",
    error: string
  ): void => {
    if (firstStop) return;
    firstStop = { status, error, nodeId: node.id };
    const label = node.label?.trim() || node.id;
    stopReason = `Stopped: "${label}" failed`;
    for (const controller of atWork.values()) {
      if (!controller.signal.aborted) {
        controller.abort(new WorkflowRunError(stopReason));
      }
    }
  };

  const stopText = (controller: AbortController): string | undefined =>
    stopReason && controller.signal.aborted ? stopReason : undefined;

  const resolveGate = async (
    node: WorkflowBlock,
    decision: string,
    startedAt: number | undefined
  ): Promise<BlockOutcome> => {
    const nodeId = node.id;
    delete approvals[nodeId];
    delete gates[nodeId];
    const late = lateGates.delete(nodeId);
    const gateData = enteredDataOf(nodeId);
    if (!isApprovedGateDecision(node, decision)) {
      if (late) {
        const hours = gateOf(node).deadlineHours ?? 0;
        const error = `Nobody answered in ${hours} hours`;
        const failedEdge = (outgoing.get(nodeId) ?? []).find(
          (edge) => edge.branch === "failed"
        );
        if (failedEdge) {
          results[nodeId] = {
            nodeId,
            kind: "human",
            status: "failed",
            output: error,
            error,
            routed: true,
            ...(gateData !== undefined ? { data: gateData } : {}),
            ...(startedAt !== undefined ? { startedAt } : {}),
            endedAt: nowOf(),
          };
          taken.add(edgeKey(failedEdge));
          emit(WORKFLOW_BLOCK_END_EVENT, {
            nodeId,
            status: "failed",
            error,
            routed: true,
          });
          return { type: "failed-routed" };
        }
        results[nodeId] = {
          nodeId,
          kind: "human",
          status: "blocked",
          output: decision,
          error,
          ...(gateData !== undefined ? { data: gateData } : {}),
          ...(startedAt !== undefined ? { startedAt } : {}),
          endedAt: nowOf(),
        };
        emit(WORKFLOW_BLOCK_END_EVENT, { nodeId, status: "blocked", error });
        return { type: "blocked", error };
      }
      const error = `Human gate "${nodeId}" was not approved`;
      results[nodeId] = {
        nodeId,
        kind: "human",
        status: "blocked",
        output: decision,
        error,
        ...(gateData !== undefined ? { data: gateData } : {}),
        ...(startedAt !== undefined ? { startedAt } : {}),
        endedAt: nowOf(),
      };
      emit(WORKFLOW_BLOCK_END_EVENT, { nodeId, status: "blocked" });
      return { type: "blocked", error };
    }
    results[nodeId] = {
      nodeId,
      kind: "human",
      status: "succeeded",
      output: decision,
      ...(gateData !== undefined ? { data: gateData } : {}),
      ...(startedAt !== undefined ? { startedAt } : {}),
      endedAt: nowOf(),
    };
    for (const edge of (outgoing.get(nodeId) ?? []).filter(
      (edge) => edge.branch !== "failed"
    )) {
      taken.add(edgeKey(edge));
    }
    emit(WORKFLOW_BLOCK_END_EVENT, {
      nodeId,
      status: "succeeded",
      kind: "human",
    });
    return { type: "succeeded" };
  };

  const runBlock = async (
    node: WorkflowBlock,
    controller: AbortController
  ): Promise<BlockOutcome> => {
    const nodeId = node.id;
    const kind = node.kind as BlockKind;
    const startedAt = nowOf();
    const entered = enteredOf(nodeId);
    const enteredData = enteredDataOf(nodeId);
    emit(WORKFLOW_BLOCK_START_EVENT, { nodeId, kind });
    const previous = results[nodeId];
    const resumingPending = previous?.status === "pending";
    const kept = resumingPending ? previous?.retry : undefined;
    let cost = resumingPending
      ? { ...(kept?.spent ?? previous?.cost ?? emptyCost()) }
      : emptyCost();
    let carriedCost: WorkflowBlockCost | undefined = kept?.carried
      ? { ...kept.carried }
      : undefined;
    const reportedCost = (): WorkflowBlockCost =>
      mergeBlockCost(carriedCost, cost);
    const hasCost = (): boolean => reportedCost().calls > 0;
    let output: string | undefined;
    let data: unknown;
    let branchLabel: BranchLabel | undefined;
    let usage: LlmUsage | undefined;
    let answeredModel: string | undefined;
    let attempts = resumingPending ? previous?.attempts ?? 0 : 0;
    const looped = kind === "llm" || kind === "agent" || kind === "command";
    const limits = looped ? limitsOf(node) : undefined;
    const tries = looped ? 1 + (limits?.retries ?? 0) : 1;
    const caps = Boolean(
      limits?.capUsd !== undefined || document.capUsd !== undefined
    );
    const notePrice = (row: WorkflowCostRowLike): void => {
      if (!row.priceKnown && caps) capUnknown = true;
    };
    const blockSignal = (): AbortSignal =>
      options.signal
        ? AbortSignal.any([controller.signal, options.signal])
        : controller.signal;
    const agent =
      kind === "agent" && node.agentId
        ? options.resolveAgent?.(node.agentId)
        : undefined;
    const form = hasAnswerForm(node)
      ? readForm((node.config ?? {})["schema"] as string)
      : undefined;
    const app = appModelOf(options);
    const rawModels = (node.config ?? {})["models"] as
      | Record<string, unknown>
      | undefined;
    const llmProvider =
      (options.llm as { provider?: string } | undefined)?.provider;
    const llmModel =
      (options.llm as { modelName?: string } | undefined)?.modelName;
    const baseProvider =
      kind === "agent"
        ? node.provider ??
          agent?.provider ??
          options.provider ??
          llmProvider ??
          "unknown"
        : node.provider ??
          options.provider ??
          app?.provider ??
          llmProvider ??
          "unknown";
    const baseModel =
      kind === "agent"
        ? node.model ??
          agent?.model ??
          options.model ??
          llmModel ??
          "unknown"
        : node.model ??
          options.model ??
          app?.model ??
          llmModel ??
          "unknown";
    const legacyProvider = node.provider ?? app?.provider ?? llmProvider ?? "";
    const cheapRef: ModelRef | undefined =
      kind === "llm"
        ? splitModelRef(rawModels?.["cheap"], legacyProvider) ??
          splitModelRef(node.cheapModel, legacyProvider)
        : undefined;
    const fallbackRefs: ModelRef[] =
      kind === "llm"
        ? (rawModels && Array.isArray(rawModels["fallbacks"])
            ? rawModels["fallbacks"].slice(0, 3)
            : node.fallbackModel
              ? [node.fallbackModel]
              : []
          )
            .map((entry) => splitModelRef(entry, legacyProvider))
            .filter((entry): entry is ModelRef => Boolean(entry))
        : [];
    const mainModelFor = (): ModelRef | undefined => {
      if (kind === "agent") {
        const provider = agent?.provider ?? baseProvider;
        const model = agent?.model ?? baseModel;
        return provider && model ? { provider, model } : undefined;
      }
      return app;
    };

    const runAttempt = async (
      trySignal: AbortSignal,
      override: ModelRef | undefined,
      refusal: string | undefined
    ): Promise<void> => {
      if (kind === "command") {
        const handler = node.command
          ? options.commands?.get(node.command)
          : undefined;
        if (handler) {
          const resolved = await handler({
            input: entered,
            variables,
            block: node,
          });
          output =
            typeof resolved === "string" ? resolved : JSON.stringify(resolved);
        } else if (
          node.command &&
          node.command.trim().length > 0 &&
          options.runCommand
        ) {
          const result = await options.runCommand(node, {
            input,
            lastOutput: entered,
            ...(enteredData !== undefined ? { lastData: enteredData } : {}),
            variables,
            signal: trySignal,
          });
          output = result.output;
        } else {
          output = interpolate(
            node.message ?? node.command ?? "{{last}}",
            variables,
            input,
            entered,
            enteredData
          );
        }
        return;
      }
      const provider = override?.provider ?? baseProvider;
      const model = override?.model ?? baseModel;
      const note = formNote(form, refusal);
      const systemPrompt =
        kind === "agent" && agent?.systemPrompt !== undefined
          ? agent.systemPrompt
          : kind === "agent" && agent?.persona
            ? agent.persona
            : interpolate(node.prompt, variables, input, entered, enteredData);
      if (kind === "agent" && agent && !node.model && options.runAgent) {
        const template = node.prompt ?? "";
        const hasReference =
          /\{\{\s*(?:input|last|lastOutput|last\.[\w.-]+)\s*\}\}/.test(
            template
          );
        const interpolated = interpolate(
          template,
          variables,
          input,
          entered,
          enteredData
        );
        let prompt = hasReference
          ? interpolated
          : interpolated
            ? `${interpolated}\n\n${entered}`
            : `${entered}`;
        if (!prompt.trim()) prompt = "Do your work.";
        prompt = withNote(prompt, note);
        // The whole keeps its last 400,000 characters, the limit of a task request.
        if (prompt.length > MAX_TASK_PROMPT_CHARS) {
          prompt = prompt.slice(-MAX_TASK_PROMPT_CHARS);
        }
        const onChunk: LlmChunkHandler = (chunk) => {
          if (chunk.type === "text-delta") {
            emit(WORKFLOW_CHUNK_EVENT, { nodeId, text: chunk.text });
          }
        };
        const result = await options.runAgent({
          agent,
          blockId: node.id,
          prompt,
          signal: trySignal,
          onChunk,
          ...(limits?.maxOutputTokens !== undefined
            ? { maxOutputTokens: limits.maxOutputTokens }
            : {}),
        });
        usage = result.usage;
        for (const row of result.costs) {
          addCost(cost, row);
          notePrice(row);
        }
        output = result.output || entered;
        answeredModel = agent.model ?? model;
        return;
      }
      if (options.llm) {
        const onChunk: LlmChunkHandler = (chunk) => {
          if (chunk.type === "text-delta") {
            emit(WORKFLOW_CHUNK_EVENT, { nodeId, text: chunk.text });
          }
        };
        const blockLimit = limits?.maxOutputTokens;
        const maxTokens =
          blockLimit !== undefined
            ? kind === "agent"
              ? Math.min(blockLimit, agentOutputLimit(agent?.maxTokens))
              : blockLimit
            : kind === "agent"
              ? agentOutputLimit(agent?.maxTokens)
              : undefined;
        const systemText = withNote(systemPrompt, note);
        const buildRequest = (modelId: string): LlmRequest => ({
          model: modelId,
          signal: trySignal,
          ...(kind === "agent" && agent?.effort
            ? { reasoning: { effort: agent.effort } }
            : {}),
          ...(maxTokens !== undefined ? { maxTokens } : {}),
          messages: [
            ...(systemText
              ? [
                  {
                    id: `system-${node.id}`,
                    role: "system" as const,
                    content: systemText,
                  },
                ]
              : []),
            {
              id: `user-${node.id}`,
              role: "user" as const,
              content: entered,
            },
          ],
        });
        let streamed = "";
        let response: LlmResponse;
        let answeredProvider = provider;
        let answeredModelOfTry = model;
        const selector = options.llm as WorkflowSelectorLike;
        const routing = options.routing;
        const canRouteAgent =
          kind === "agent" &&
          Boolean(agent) &&
          Boolean(routing) &&
          typeof selector.clientFor === "function";
        const canRouteLlm =
          kind === "llm" &&
          Boolean(routing) &&
          typeof selector.clientFor === "function" &&
          (Boolean(node.model) ||
            fallbackRefs.length > 0 ||
            Boolean(cheapRef));
        const canRoute = canRouteAgent || canRouteLlm;
        if (canRoute) {
          const replaced =
            selector.replacedSelection?.({ provider, model }) ?? {
              provider,
              model,
            };
          const primary: LlmSelection = {
            provider: replaced.provider || provider,
            model: replaced.model || model,
            role: "primary",
          };
          const reserves =
            kind === "agent"
              ? agent?.reserves !== undefined
                ? agent.reserves
                : [
                    ...(agent?.cheapModel
                      ? [
                          {
                            provider: agent.provider ?? provider,
                            model: agent.cheapModel,
                          },
                        ]
                      : []),
                    ...(agent?.fallbackModel
                      ? [
                          {
                            provider: agent.provider ?? provider,
                            model: agent.fallbackModel,
                          },
                        ]
                      : []),
                  ]
              : fallbackRefs;
          let failedText = false;
          const outcome = await routing!.executeWithFallback<{
            response: LlmResponse;
            text: string;
          }>({
            requestedRole: "primary",
            agentId: kind === "agent" ? node.agentId : undefined,
            blockId: node.id,
            selection: primary,
            reserves,
            execute: async (selection) => {
              const modelsOf = selector.models;
              if (typeof modelsOf === "function") {
                const ref =
                  selector.replacedSelection?.({
                    provider: selection.provider,
                    model: selection.model,
                  }) ?? selection;
                const known = modelsOf.call(selector, ref.provider);
                if (
                  !Array.isArray(known) ||
                  !known.length ||
                  !known.includes(ref.model!)
                ) {
                  throw new WorkflowRunError(
                    `No active provider has the model "${ref.model}"`
                  );
                }
              }
              await options.beforeCall?.({
                blockId: node.id,
                provider: selection.provider,
                model: selection.model,
                ...(kind === "agent" && node.agentId
                  ? { agentId: node.agentId }
                  : {}),
              });
              const client = await selector.clientFor!(
                selection.provider,
                selection.model
              );
              if (failedText) {
                // What the failed model wrote is not part of this answer.
                emit(WORKFLOW_CHUNK_EVENT, { nodeId, text: "", restart: true });
                failedText = false;
              }
              let text = "";
              const result = await client.stream(
                buildRequest(selection.model),
                (chunk) => {
                  if (chunk.type === "text-delta") {
                    text += chunk.text;
                    failedText = true;
                  }
                  onChunk(chunk);
                }
              );
              return {
                response: result,
                text: text || messageText(result.message.content),
              };
            },
          });
          response = outcome.result.response;
          streamed = outcome.result.text;
          answeredProvider = outcome.selection.provider;
          answeredModelOfTry = outcome.selection.model;
        } else {
          await options.beforeCall?.({
            blockId: node.id,
            provider,
            model,
            ...(kind === "agent" && node.agentId
              ? { agentId: node.agentId }
              : {}),
          });
          response = await options.llm.stream(buildRequest(model), (chunk) => {
            if (chunk.type === "text-delta") streamed += chunk.text;
            onChunk(chunk);
          });
        }
        usage = response.usage;
        output = streamed || messageText(response.message.content) || entered;
        answeredModel = answeredModelOfTry;
        if (options.cost) {
          const row = options.cost.record({
            provider: answeredProvider,
            model: answeredModelOfTry,
            usage: response.usage,
            runId: options.runId,
            projectId: options.projectId,
            agentId: kind === "agent" ? node.agentId : undefined,
            blockId: node.id,
          });
          addCost(cost, row);
          notePrice(row);
          costByBlock[node.id] = reportedCost();
        }
        return;
      }
      if (node.response !== undefined) {
        output = interpolate(
          node.response,
          variables,
          input,
          entered,
          enteredData
        );
        return;
      }
      throw new WorkflowRunError(
        `Block "${node.id}" needs an LLM or a canned response`
      );
    };

    try {
      if (looped) {
        let lastRefusal: string | undefined = kept?.refusal;
        let useCheapNext = Boolean(kept?.cheap);
        let escalated = Boolean(kept?.escalated);
        let pendingMain: ModelRef | undefined;
        for (let attempt = attempts + 1; ; attempt++) {
          if (options.signal?.aborted) {
            throw new WorkflowRunError("Workflow cancelled");
          }
          const stopped = stopText(controller);
          if (stopped) throw new BlockStoppedError(stopped);
          if (
            (kind === "llm" || kind === "agent") &&
            document.capUsd !== undefined &&
            runCostOf(costByBlock) >= document.capUsd
          ) {
            throw new WorkflowRunError(
              `The run reached its cap of ${document.capUsd}`
            );
          }
          attempts = attempt;
          output = undefined;
          data = undefined;
          usage = undefined;
          answeredModel = undefined;
          branchLabel = undefined;
          const override = pendingMain ?? (useCheapNext ? cheapRef : undefined);
          pendingMain = undefined;
          useCheapNext = false;
          const refusal = lastRefusal;
          lastRefusal = undefined;
          const minutes =
            limits?.minutes ??
            (kind === "command" ? DEFAULT_COMMAND_MINUTES : undefined);
          let tryTimer: ReturnType<typeof setTimeout> | undefined;
          let trySignal: AbortSignal = blockSignal();
          let timeoutPromise: Promise<never> | undefined;
          let timeoutMessage: string | undefined;
          if (minutes !== undefined) {
            const timeoutController = new AbortController();
            const timeoutError = `This block took more than ${minutes} minutes`;
            timeoutPromise = new Promise<never>((_resolve, reject) => {
              tryTimer = setTimeout(() => {
                timeoutMessage = timeoutError;
                timeoutController.abort(new WorkflowRunError(timeoutError));
                reject(new WorkflowRunError(timeoutError));
              }, minutes * 60_000);
            });
            timeoutPromise.catch(() => undefined);
            trySignal = AbortSignal.any([trySignal, timeoutController.signal]);
          }
          let attemptError: string | undefined;
          let failedRefusal = false;
          try {
            const work = runAttempt(trySignal, override, refusal);
            await (timeoutPromise ? Promise.race([work, timeoutPromise]) : work);
            const stoppedAfter = stopText(controller);
            if (stoppedAfter) throw new BlockStoppedError(stoppedAfter);
            if (form && (kind === "llm" || kind === "agent")) {
              const checked = checkAnswer(form, output ?? "");
              if ("why" in checked) {
                lastRefusal = checked.why;
                failedRefusal = true;
                throw new WorkflowRunError(
                  `The answer does not have the form: ${checked.why}`
                );
              }
              data = checked.value;
              output = JSON.stringify(checked.value, null, 2);
            }
            if (limits?.exit !== undefined) {
              const exitData =
                data !== undefined ? data : answerValueOf(output);
              if (
                !evaluateCondition(
                  limits.exit,
                  variables,
                  input,
                  output,
                  exitData
                )
              ) {
                failedRefusal = true;
                throw new WorkflowRunError("The exit condition was not met");
              }
            }
          } catch (error) {
            if (options.signal?.aborted) {
              throw new WorkflowRunError("Workflow cancelled");
            }
            const stoppedAfter = stopText(controller);
            if (stoppedAfter) throw new BlockStoppedError(stoppedAfter);
            attemptError =
              timeoutMessage ??
              (error instanceof Error ? error.message : String(error));
          } finally {
            if (tryTimer !== undefined) clearTimeout(tryTimer);
          }
          if (hasCost()) costByBlock[nodeId] = reportedCost();
          let noMoreTries = false;
          let escalateNow = false;
          if (
            limits?.capUsd !== undefined &&
            cost.totalCost > limits.capUsd
          ) {
            attemptError = `The block reached its cap of ${limits.capUsd}`;
            noMoreTries = true;
            if (limits.onCap === "main" && !escalated && mainModelFor()) {
              escalateNow = true;
            }
          }
          if (attemptError === undefined) break;
          if (escalateNow) {
            escalated = true;
            pendingMain = mainModelFor();
            carriedCost = mergeBlockCost(carriedCost, cost);
            cost = emptyCost();
            useCheapNext = false;
            if (hasCost()) costByBlock[nodeId] = reportedCost();
            continue;
          }
          if (attempt < tries && !noMoreTries) {
            useCheapNext = failedRefusal;
            emit(WORKFLOW_BLOCK_RETRY_EVENT, {
              nodeId,
              attempt,
              of: tries,
              error: attemptError,
              waitSeconds: limits?.retrySeconds ?? DEFAULT_RETRY_SECONDS,
            });
            const waited = await waitForRetry(
              limits?.retrySeconds ?? DEFAULT_RETRY_SECONDS,
              blockSignal(),
              options.pauseAsked
            );
            if (waited === "aborted") {
              if (options.signal?.aborted) {
                throw new WorkflowRunError("Workflow cancelled");
              }
              const stoppedAfter = stopText(controller);
              if (stoppedAfter) throw new BlockStoppedError(stoppedAfter);
              throw new WorkflowRunError("Workflow cancelled");
            }
            if (waited === "paused") {
              const retry: WorkflowRetryState = {
                ...(escalated ? { escalated: true } : {}),
                ...(useCheapNext ? { cheap: true } : {}),
                ...(lastRefusal !== undefined ? { refusal: lastRefusal } : {}),
                spent: cost,
                ...(carriedCost ? { carried: carriedCost } : {}),
              };
              results[nodeId] = {
                nodeId,
                kind: node.kind as BlockKind,
                status: "pending",
                startedAt,
                attempts,
                ...(hasCost() ? { cost: reportedCost() } : {}),
                ...(Object.keys(retry).length ? { retry } : {}),
              };
              if (hasCost()) costByBlock[nodeId] = reportedCost();
              emit(WORKFLOW_BLOCK_END_EVENT, {
                nodeId,
                status: "pending",
                kind: node.kind,
              });
              return { type: "paused" };
            }
            continue;
          }
          throw new WorkflowRunError(attemptError);
        }
      } else if (kind === "trigger") {
        output = entered;
        for (const [key, value] of Object.entries(node.config ?? {})) {
          if (FORBIDDEN_PATH_SEGMENTS.has(key)) continue;
          if (Object.prototype.hasOwnProperty.call(variables, key)) continue;
          variables[key] = value;
        }
      } else if (kind === "branch") {
        const decision = evaluateCondition(
          node.condition,
          variables,
          input,
          entered,
          enteredData
        );
        branchLabel = decision ? "true" : "false";
        output = String(decision);
      } else if (kind === "parallel" || kind === "merge") {
        output = entered;
      } else if (kind === "notify") {
        output = interpolate(
          node.message ?? "{{last}}",
          variables,
          input,
          entered,
          enteredData
        );
        emit(WORKFLOW_NOTIFY_EVENT, { nodeId, message: output });
      } else if (kind === "human") {
        const decision = approvals[nodeId];
        if (decision === undefined) {
          results[nodeId] = {
            nodeId,
            kind,
            status: "awaiting_human",
            startedAt,
          };
          const gateConfig = gateOf(node);
          const existing = gates[nodeId];
          const since = existing?.since ?? nowOf();
          const due =
            existing?.due !== undefined
              ? existing.due
              : gateConfig.deadlineHours !== undefined
                ? since + Math.round(gateConfig.deadlineHours * 3_600_000)
                : undefined;
          gates[nodeId] = {
            since,
            ...(due !== undefined ? { due } : {}),
            ...(existing?.late ? { late: true } : {}),
            approvals: existing?.approvals ?? [],
          };
          emitGate(node);
          await snapshotGates();
          return { type: "gate" };
        }
        return await resolveGate(node, decision, startedAt);
      } else {
        throw new WorkflowRunError(`Unsupported block kind "${kind}"`);
      }

      const endedAt = nowOf();
      const passedData =
        kind === "branch" || kind === "merge" || kind === "parallel"
          ? enteredData
          : data;
      results[nodeId] = {
        nodeId,
        kind: node.kind as BlockKind,
        status: "succeeded",
        output,
        ...(passedData !== undefined ? { data: passedData } : {}),
        ...(answeredModel !== undefined ? { model: answeredModel } : {}),
        ...(usage ? { usage } : {}),
        ...(attempts > 0 ? { attempts } : {}),
        ...(hasCost() ? { cost: reportedCost() } : {}),
        ...(branchLabel ? { branch: branchLabel } : {}),
        startedAt,
        endedAt,
      };
      if (hasCost()) costByBlock[nodeId] = reportedCost();
      const outgoingForNode = (outgoing.get(nodeId) ?? []).filter(
        (edge) => edge.branch !== "failed"
      );
      if (branchLabel) {
        const labelled = outgoingForNode.filter(
          (edge) => edge.branch === branchLabel
        );
        const chosen = labelled.length ? labelled : outgoingForNode;
        for (const edge of chosen) taken.add(edgeKey(edge));
      } else {
        for (const edge of outgoingForNode) taken.add(edgeKey(edge));
      }
      emit(WORKFLOW_BLOCK_END_EVENT, {
        nodeId,
        status: "succeeded",
        kind: node.kind,
      });
      return { type: "succeeded" };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (options.signal?.aborted) {
        results[nodeId] = {
          nodeId,
          kind: node.kind as BlockKind,
          status: "failed",
          error: "Workflow cancelled",
          ...(attempts > 0 ? { attempts } : {}),
          startedAt,
          endedAt: nowOf(),
          ...(hasCost() ? { cost: reportedCost() } : {}),
        };
        if (hasCost()) costByBlock[nodeId] = reportedCost();
        emit(WORKFLOW_BLOCK_END_EVENT, {
          nodeId,
          status: "cancelled",
          kind: node.kind,
          error: "Workflow cancelled",
        });
        return { type: "cancelled" };
      }
      const stopped = stopText(controller);
      if (error instanceof BlockStoppedError || stopped) {
        const text = stopped ?? (error instanceof Error ? error.message : String(error));
        results[nodeId] = {
          nodeId,
          kind: node.kind as BlockKind,
          status: "failed",
          error: text,
          ...(attempts > 0 ? { attempts } : {}),
          startedAt,
          endedAt: nowOf(),
          ...(hasCost() ? { cost: reportedCost() } : {}),
        };
        if (hasCost()) costByBlock[nodeId] = reportedCost();
        emit(WORKFLOW_BLOCK_END_EVENT, {
          nodeId,
          status: "failed",
          error: text,
        });
        return { type: "stopped", error: text };
      }
      const failedEdge = (outgoing.get(nodeId) ?? []).find(
        (edge) => edge.branch === "failed"
      );
      if (failedEdge) {
        results[nodeId] = {
          nodeId,
          kind: node.kind as BlockKind,
          status: "failed",
          error: message,
          output: message,
          routed: true,
          ...(attempts > 0 ? { attempts } : {}),
          startedAt,
          endedAt: nowOf(),
          ...(hasCost() ? { cost: reportedCost() } : {}),
        };
        if (hasCost()) costByBlock[nodeId] = reportedCost();
        taken.add(edgeKey(failedEdge));
        emit(WORKFLOW_BLOCK_END_EVENT, {
          nodeId,
          status: "failed",
          error: message,
          routed: true,
        });
        return { type: "failed-routed" };
      }
      results[nodeId] = {
        nodeId,
        kind: node.kind as BlockKind,
        status: "failed",
        error: message,
        ...(attempts > 0 ? { attempts } : {}),
        startedAt,
        endedAt: nowOf(),
        ...(hasCost() ? { cost: reportedCost() } : {}),
      };
      if (hasCost()) costByBlock[nodeId] = reportedCost();
      emit(WORKFLOW_BLOCK_END_EVENT, {
        nodeId,
        status: "failed",
        error: message,
      });
      return { type: "failed", error: message };
    }
  };

  let wakeResolve: (() => void) | undefined;
  let wakePending = false;
  const wake = (): void => {
    if (wakeResolve) {
      const resolve = wakeResolve;
      wakeResolve = undefined;
      resolve();
    } else {
      wakePending = true;
    }
  };
  const waitWake = (): Promise<void> => {
    if (wakePending) {
      wakePending = false;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      wakeResolve = resolve;
    });
  };

  const isEnded = (result: WorkflowBlockResult): boolean =>
    result.status === "succeeded" ||
    result.status === "skipped" ||
    result.status === "failed" ||
    result.status === "blocked";

  const canStart = (nodeId: string): boolean => {
    for (const other of atWork.keys()) {
      if (!paths.together(nodeId, other)) return false;
    }
    for (const gateId of waitingGateIds()) {
      if (gateId === nodeId) continue;
      if (!paths.together(nodeId, gateId)) return false;
    }
    for (const parallelId of paths.above(nodeId)) {
      const limit = atOnceOf(byId.get(parallelId));
      let count = 0;
      for (const other of atWork.keys()) {
        if (paths.above(other).includes(parallelId)) count += 1;
      }
      if (count >= limit) return false;
    }
    return true;
  };

  const applyOutcome = (node: WorkflowBlock, outcome: BlockOutcome): void => {
    if (outcome.type === "failed") {
      triggerStop(node, "failed", outcome.error);
    } else if (outcome.type === "blocked") {
      triggerStop(node, "blocked", outcome.error);
    } else if (outcome.type === "paused") {
      pausedInRetry = true;
    }
  };

  const launch = (node: WorkflowBlock): void => {
    const controller = new AbortController();
    atWork.set(node.id, controller);
    void runBlock(node, controller)
      .catch(
        (error: unknown): BlockOutcome => ({
          type: "failed",
          error: error instanceof Error ? error.message : String(error),
        })
      )
      .then((outcome) => {
        atWork.delete(node.id);
        applyOutcome(node, outcome);
        wake();
      });
  };

  const onAbort = (): void => {
    cancelled = true;
    wake();
  };
  if (options.signal) {
    if (options.signal.aborted) cancelled = true;
    else options.signal.addEventListener("abort", onAbort, { once: true });
  }
  const stopAnswers = options.answers?.onAnswer((nodeId, decision, meta) => {
    const result = results[nodeId];
    if (result?.status !== "awaiting_human") return;
    const node = byId.get(nodeId);
    if (!node) return;
    const gateConfig = gateOf(node);
    const state = gates[nodeId] ?? {
      since: result.startedAt ?? nowOf(),
      approvals: [] as WorkflowGateApproval[],
    };
    gates[nodeId] = state;
    if (meta?.late) {
      if (decision.trim().toLowerCase() === "remind") {
        if (state.late) return;
        state.late = true;
        emit(WORKFLOW_GATE_LATE_EVENT, {
          nodeId,
          label: node.label?.trim() || nodeId,
          since: state.since,
        });
        gateSnapshotPending = true;
        wake();
        return;
      }
      lateGates.add(nodeId);
      approvals[nodeId] = decision;
      wake();
      return;
    }
    if (isApprovedGateDecision(node, decision)) {
      const by = meta?.by ?? { id: "computer", name: "This computer" };
      if (state.approvals.some((entry) => entry.by === by.id)) return;
      state.approvals.push({ by: by.id, name: by.name, at: nowOf() });
      if (state.approvals.length < gateConfig.approvals) {
        pendingGateUpdates.add(nodeId);
        wake();
        return;
      }
      approvals[nodeId] = decision;
      wake();
      return;
    }
    approvals[nodeId] = decision;
    wake();
  });

  try {
    for (;;) {
      if (options.signal?.aborted) cancelled = true;

      if (gateSnapshotPending) {
        gateSnapshotPending = false;
        await snapshotGates();
      }
      for (const nodeId of [...pendingGateUpdates]) {
        pendingGateUpdates.delete(nodeId);
        const node = byId.get(nodeId);
        if (!node || results[nodeId]?.status !== "awaiting_human") continue;
        emitGate(node);
        await snapshotGates();
      }

      for (const nodeId of validation.order) {
        const result = results[nodeId];
        if (
          result?.status === "awaiting_human" &&
          approvals[nodeId] !== undefined
        ) {
          const node = byId.get(nodeId);
          if (!node) continue;
          const outcome = await resolveGate(
            node,
            approvals[nodeId],
            result.startedAt
          );
          if (outcome.type === "blocked") {
            triggerStop(node, "blocked", outcome.error);
          } else {
            await snapshotGates();
          }
        }
      }

      const stopping =
        cancelled ||
        !!firstStop ||
        pausedInRetry ||
        !!options.pauseAsked?.();
      if (!stopping) {
        for (const nodeId of validation.order) {
          if (options.pauseAsked?.()) break;
          const node = byId.get(nodeId);
          if (!node) continue;
          if (atWork.has(nodeId)) continue;
          const result = results[nodeId];
          if (result && result.status === "awaiting_human") continue;
          if (result && isEnded(result)) continue;
          const edgesIn = incoming.get(nodeId) ?? [];
          const ready = edgesIn.every((edge) => {
            const source = results[edge.from];
            return !!source && isEnded(source);
          });
          if (!ready) continue;
          const takenIn = edgesIn.filter((edge) => taken.has(edgeKey(edge)));
          if (nodeId !== entry && takenIn.length === 0) {
            results[nodeId] = {
              nodeId,
              kind: node.kind as BlockKind,
              status: "skipped",
            };
            continue;
          }
          if (!canStart(nodeId)) continue;
          launch(node);
        }
      }

      if (atWork.size > 0) {
        await waitWake();
        continue;
      }

      if (cancelled) break;
      if (firstStop) break;
      if (pausedInRetry || options.pauseAsked?.()) {
        paused = true;
        break;
      }
      const gates = waitingGateIds();
      if (gates.length > 0) break;
      break;
    }
  } finally {
    if (options.signal) options.signal.removeEventListener("abort", onAbort);
    stopAnswers?.();
  }

  const cancelReason = cancelled ? cancellationReason(options.signal) : undefined;
  if (cancelled) {
    emit(WORKFLOW_CANCEL_EVENT, {
      ...(cancelReason ? { reason: cancelReason } : {}),
    });
  }

  if (!firstStop) {
    for (const nodeId of validation.order) {
      const result = results[nodeId];
      if (!result) continue;
      if (result.status === "blocked") {
        firstStop = {
          status: "blocked",
          error: result.error ?? "Workflow blocked",
          nodeId,
        };
        break;
      }
      if (result.status === "failed" && !result.routed) {
        firstStop = {
          status: "failed",
          error: result.error ?? "Workflow failed",
          nodeId,
        };
        break;
      }
    }
  }

  const pendingNodeIds = waitingGateIds();
  const pendingNodeId = pendingNodeIds[0];
  const pendingOptions = pendingNodeId
    ? gateOptions(byId.get(pendingNodeId)!)
    : undefined;

  const resultList = Object.values(results);
  let status: WorkflowRunStatus = "succeeded";
  if (cancelled) status = "cancelled";
  else if (firstStop) status = firstStop.status;
  else if (paused || pausedInRetry) status = "paused";
  else if (pendingNodeIds.length) status = "awaiting_human";
  else if (resultList.some((entry) => entry.status === "blocked"))
    status = "blocked";
  else if (resultList.some((entry) => entry.status === "failed" && !entry.routed))
    status = "failed";

  let totalCost = 0;
  let totalTokens = 0;
  let currency = "USD";
  for (const entry of Object.values(costByBlock)) {
    totalCost += entry.totalCost;
    totalTokens += entry.inputTokens + entry.outputTokens;
    currency = entry.currency || currency;
  }

  const lastOutput = lastPassedOutput();
  const runError = firstStop?.error;
  const remainingGates = gatesSnapshot();

  return {
    status,
    state: {
      variables,
      lastOutput,
      results,
      takenEdges: [...taken],
      ...(remainingGates ? { gates: remainingGates } : {}),
    },
    ...(pendingNodeId ? { pendingNodeId } : {}),
    ...(pendingOptions ? { pendingOptions } : {}),
    ...(pendingNodeIds.length ? { pendingNodeIds } : {}),
    ...(runError
      ? { error: runError }
      : cancelled
        ? { error: cancelReason ?? "Workflow cancelled" }
        : {}),
    costByBlock,
    totalCost,
    totalTokens,
    currency,
    ...(lastOutput !== undefined ? { output: lastOutput } : {}),
    ...(capUnknown ? { capUnknown: true } : {}),
  };
}
