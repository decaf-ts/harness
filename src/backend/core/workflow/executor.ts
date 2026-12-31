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
  type WorkflowRunState,
  type WorkflowRunStatus,
  edgeKey,
} from "./types";
import { validateWorkflowDocument } from "./validation";
import {
  DEFAULT_COMMAND_MINUTES,
  DEFAULT_RETRY_SECONDS,
  limitsOf,
} from "./limits";
import { WorkflowRunError, WorkflowValidationError } from "./errors";
import {
  WORKFLOW_BLOCK_END_EVENT,
  WORKFLOW_BLOCK_RETRY_EVENT,
  WORKFLOW_BLOCK_START_EVENT,
  WORKFLOW_CANCEL_EVENT,
  WORKFLOW_CHUNK_EVENT,
  WORKFLOW_GATE_EVENT,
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
 * @description Minimal selector surface used by an agent block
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
   * is; the block at work always finishes first. A block paused in a retry
   * wait keeps a `pending` result with the tries and cost so far, ends its
   * live block as `pending`, and the resume accumulates onto that spend.
   */
  pauseAsked?: () => boolean;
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

function interpolate(
  text: string | undefined,
  variables: Record<string, any>,
  input: string,
  lastOutput?: string
): string {
  if (!text) return "";
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, path: string) => {
    if (path === "input") return input;
    if (path === "last" || path === "lastOutput") return lastOutput ?? "";
    const value = readPath(variables, path);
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
 * @returns {boolean} the evaluated result.
 * @function evaluateCondition
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function evaluateCondition(
  condition: string | undefined,
  variables: Record<string, any>,
  input: string,
  lastOutput?: string
): boolean {
  const scoped = { ...variables, input, last: lastOutput };
  const expr = (condition ?? "").trim();
  if (!expr) return true;
  return expr
    .split("||")
    .some((clause) => clause.split("&&").every((part) => evalClause(part.trim(), scoped)));
}

function operandValue(token: string, scoped: Record<string, any>): unknown {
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
  return readPath(scoped, trimmed);
}

function truthy(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim().length > 0 && value !== "false";
  return Boolean(value);
}

function evalClause(clause: string, scoped: Record<string, any>): boolean {
  if (!clause) return true;
  if (clause.startsWith("!")) return !truthy(operandValue(clause.slice(1), scoped));
  const match = clause.match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
  if (!match) return truthy(operandValue(clause, scoped));
  const left = operandValue(match[1], scoped);
  const right = operandValue(match[3], scoped);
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
 * @description Execute a validated workflow document.
 * @summary Walks the topological order, running each reachable block by kind,
 * interpolating `{{...}}` templates, recording per-block cost through the
 * {@link WorkflowCostSink}, emitting `workflow/*` events, and pausing at human
 * gates. Supply `prior` state (and `approvals`) to resume a paused run. Throws
 * {@link WorkflowValidationError} when the document is invalid.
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
  let lastOutput = prior?.lastOutput;
  const approvals = Object.assign(
    Object.create(null),
    options.approvals ?? {}
  );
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

  let pendingNodeId: string | undefined;
  let pendingOptions: string[] | undefined;
  let runError: string | undefined;
  let cancelled = false;
  let paused = false;
  let capUnknown = false;

  const entry = validation.entry;

  for (const nodeId of validation.order) {
    if (options.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (options.pauseAsked?.()) {
      paused = true;
      break;
    }
    const node = byId.get(nodeId);
    if (!node) continue;
    const previous = results[nodeId];
    const edgesIn = incoming.get(nodeId) ?? [];
    const reachable =
      nodeId === entry ||
      (edgesIn.length > 0 && edgesIn.some((edge) => taken.has(edgeKey(edge))));

    if (previous && previous.status !== "pending" && previous.status !== "running") {
      if (previous.status === "awaiting_human" && !approvals[nodeId]) {
        pendingNodeId = nodeId;
        pendingOptions = gateOptions(node);
        emit(WORKFLOW_GATE_EVENT, {
          nodeId,
          options: gateOptions(node),
        });
        break;
      }
      if (previous.status === "awaiting_human" && approvals[nodeId]) {
        delete results[nodeId];
      } else {
        if (previous.cost) costByBlock[nodeId] = { ...previous.cost };
        if (previous.output !== undefined) lastOutput = previous.output;
        if (previous.status === "blocked") {
          runError = previous.error ?? "Workflow blocked";
          break;
        }
        if (previous.status === "failed" && !previous.routed) {
          runError = previous.error ?? "Workflow failed";
          break;
        }
        continue;
      }
    }

    if (!reachable) {
      results[nodeId] = {
        nodeId,
        kind: node.kind as BlockKind,
        status: "skipped",
      };
      continue;
    }

    const startedAt = nowOf();
    emit(WORKFLOW_BLOCK_START_EVENT, { nodeId, kind: node.kind });
    const resumingPending = previous?.status === "pending";
    const cost =
      resumingPending && previous?.cost
        ? { ...previous.cost }
        : emptyCost();
    let output: string | undefined;
    let branchLabel: BranchLabel | undefined;
    let usage: LlmUsage | undefined;
    let attempts = resumingPending ? previous?.attempts ?? 0 : 0;
    const kind = node.kind as BlockKind;
    const looped = kind === "llm" || kind === "agent" || kind === "command";
    const limits = looped ? limitsOf(node) : undefined;
    const tries = looped ? 1 + (limits?.retries ?? 0) : 1;
    const caps = Boolean(limits?.capUsd !== undefined || document.capUsd !== undefined);
    const notePrice = (row: WorkflowCostRowLike): void => {
      if (!row.priceKnown && caps) capUnknown = true;
    };

    const runAttempt = async (
      trySignal: AbortSignal | undefined
    ): Promise<void> => {
      if (kind === "command") {
        const handler = node.command
          ? options.commands?.get(node.command)
          : undefined;
        if (handler) {
          const resolved = await handler({
            input: lastOutput ?? input,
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
            ...(lastOutput !== undefined ? { lastOutput } : {}),
            variables,
            ...(trySignal ? { signal: trySignal } : {}),
          });
          output = result.output;
        } else {
          output = interpolate(
            node.message ?? node.command ?? "{{last}}",
            variables,
            input,
            lastOutput
          );
        }
        return;
      }
      const agent =
        kind === "agent" && node.agentId
          ? options.resolveAgent?.(node.agentId)
          : undefined;
      const provider =
        node.provider ??
        agent?.provider ??
        options.provider ??
        (options.llm as { provider?: string } | undefined)?.provider ??
        "unknown";
      const model =
        node.model ??
        agent?.model ??
        options.model ??
        (options.llm as { modelName?: string } | undefined)?.modelName ??
        "unknown";
      const systemPrompt =
        kind === "agent" && agent?.systemPrompt !== undefined
          ? agent.systemPrompt
          : kind === "agent" && agent?.persona
            ? agent.persona
            : interpolate(node.prompt, variables, input, lastOutput);
      if (kind === "agent" && agent && !node.model && options.runAgent) {
        const template = node.prompt ?? "";
        const hasReference = /\{\{\s*(?:input|last|lastOutput)\s*\}\}/.test(
          template
        );
        const interpolated = interpolate(template, variables, input, lastOutput);
        let prompt = hasReference
          ? interpolated
          : interpolated
            ? `${interpolated}\n\n${lastOutput ?? input}`
            : `${lastOutput ?? input}`;
        if (!prompt.trim()) prompt = "Do your work.";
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
          ...(trySignal ? { signal: trySignal } : {}),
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
        output = result.output || lastOutput;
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
        const buildRequest = (modelId: string): LlmRequest => ({
          model: modelId,
          ...(trySignal ? { signal: trySignal } : {}),
          ...(kind === "agent" && agent?.effort
            ? { reasoning: { effort: agent.effort } }
            : {}),
          ...(maxTokens !== undefined ? { maxTokens } : {}),
          messages: [
            ...(systemPrompt
              ? [{ id: `system-${node.id}`, role: "system" as const, content: systemPrompt }]
              : []),
            {
              id: `user-${node.id}`,
              role: "user" as const,
              content: lastOutput ?? input,
            },
          ],
        });
        let streamed = "";
        let response: LlmResponse;
        let answeredProvider = provider;
        let answeredModel = model;
        const selector = options.llm as WorkflowSelectorLike;
        const routing = options.routing;
        const canRoute =
          kind === "agent" &&
          Boolean(agent) &&
          Boolean(routing) &&
          typeof selector.clientFor === "function";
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
            agent?.reserves !== undefined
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
                ];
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
          answeredModel = outcome.selection.model;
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
        output = streamed || messageText(response.message.content) || lastOutput;
        if (options.cost) {
          const row = options.cost.record({
            provider: answeredProvider,
            model: answeredModel,
            usage: response.usage,
            runId: options.runId,
            projectId: options.projectId,
            agentId: kind === "agent" ? node.agentId : undefined,
            blockId: node.id,
          });
          addCost(cost, row);
          notePrice(row);
          costByBlock[node.id] = { ...cost };
        }
        return;
      }
      if (node.response !== undefined) {
        output = interpolate(node.response, variables, input, lastOutput);
        return;
      }
      throw new WorkflowRunError(
        `Block "${node.id}" needs an LLM or a canned response`
      );
    };

    try {
      if (looped) {
        for (let attempt = attempts + 1; attempt <= tries; attempt++) {
          if (options.signal?.aborted) {
            throw new WorkflowRunError("Workflow cancelled");
          }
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
          usage = undefined;
          branchLabel = undefined;
          const minutes =
            limits?.minutes ??
            (kind === "command" ? DEFAULT_COMMAND_MINUTES : undefined);
          let tryTimer: ReturnType<typeof setTimeout> | undefined;
          let trySignal: AbortSignal | undefined = options.signal;
          let timeoutPromise: Promise<never> | undefined;
          let timeoutMessage: string | undefined;
          if (minutes !== undefined) {
            const controller = new AbortController();
            const timeoutError = `This block took more than ${minutes} minutes`;
            timeoutPromise = new Promise<never>((_resolve, reject) => {
              tryTimer = setTimeout(() => {
                timeoutMessage = timeoutError;
                controller.abort(new WorkflowRunError(timeoutError));
                reject(new WorkflowRunError(timeoutError));
              }, minutes * 60_000);
            });
            timeoutPromise.catch(() => undefined);
            trySignal = options.signal
              ? AbortSignal.any([options.signal, controller.signal])
              : controller.signal;
          }
          let attemptError: string | undefined;
          try {
            const work = runAttempt(trySignal);
            await (timeoutPromise ? Promise.race([work, timeoutPromise]) : work);
            if (limits?.exit !== undefined) {
              if (!evaluateCondition(limits.exit, variables, input, output)) {
                throw new WorkflowRunError("The exit condition was not met");
              }
            }
          } catch (error) {
            if (options.signal?.aborted) {
              throw new WorkflowRunError("Workflow cancelled");
            }
            attemptError =
              timeoutMessage ??
              (error instanceof Error ? error.message : String(error));
          } finally {
            if (tryTimer !== undefined) clearTimeout(tryTimer);
          }
          if (cost.calls > 0) costByBlock[nodeId] = { ...cost };
          let noMoreTries = false;
          if (
            limits?.capUsd !== undefined &&
            cost.totalCost > limits.capUsd
          ) {
            attemptError = `The block reached its cap of ${limits.capUsd}`;
            noMoreTries = true;
          }
          if (attemptError === undefined) break;
          if (attempt < tries && !noMoreTries) {
            emit(WORKFLOW_BLOCK_RETRY_EVENT, {
              nodeId,
              attempt,
              of: tries,
              error: attemptError,
              waitSeconds: limits?.retrySeconds ?? DEFAULT_RETRY_SECONDS,
            });
            const waited = await waitForRetry(
              limits?.retrySeconds ?? DEFAULT_RETRY_SECONDS,
              options.signal,
              options.pauseAsked
            );
            if (waited === "aborted") {
              throw new WorkflowRunError("Workflow cancelled");
            }
            if (waited === "paused") {
              paused = true;
              results[nodeId] = {
                nodeId,
                kind: node.kind as BlockKind,
                status: "pending",
                startedAt,
                attempts,
                ...(cost.calls > 0 ? { cost: { ...cost } } : {}),
              };
              if (cost.calls > 0) costByBlock[nodeId] = { ...cost };
              emit(WORKFLOW_BLOCK_END_EVENT, {
                nodeId,
                status: "pending",
                kind: node.kind,
              });
              break;
            }
            continue;
          }
          throw new WorkflowRunError(attemptError);
        }
        if (paused) break;
      } else if (kind === "trigger") {
        output = input;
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
          lastOutput
        );
        branchLabel = decision ? "true" : "false";
        output = String(decision);
      } else if (kind === "parallel" || kind === "merge") {
        output = lastOutput ?? input;
      } else if (kind === "notify") {
        output = interpolate(node.message ?? "{{last}}", variables, input, lastOutput);
        emit(WORKFLOW_NOTIFY_EVENT, { nodeId, message: output });
      } else if (kind === "human") {
        const decision = approvals[nodeId];
        if (!decision) {
          results[nodeId] = {
            nodeId,
            kind,
            status: "awaiting_human",
            startedAt,
          };
          pendingNodeId = nodeId;
          pendingOptions = gateOptions(node);
          emit(WORKFLOW_GATE_EVENT, {
            nodeId,
            options: pendingOptions,
          });
          break;
        }
        if (!isApprovedGateDecision(node, decision)) {
          results[nodeId] = {
            nodeId,
            kind,
            status: "blocked",
            output: decision,
            error: `Human gate "${nodeId}" was not approved`,
            startedAt,
            endedAt: nowOf(),
          };
          emit(WORKFLOW_BLOCK_END_EVENT, {
            nodeId,
            status: "blocked",
          });
          runError = `Human gate "${nodeId}" was not approved`;
          break;
        }
        output = decision;
      } else {
        throw new WorkflowRunError(`Unsupported block kind "${kind}"`);
      }

      const endedAt = nowOf();
      results[nodeId] = {
        nodeId,
        kind: node.kind as BlockKind,
        status: "succeeded",
        output,
        ...(usage ? { usage } : {}),
        ...(attempts > 0 ? { attempts } : {}),
        ...(cost.calls > 0 ? { cost: { ...cost } } : {}),
        ...(branchLabel ? { branch: branchLabel } : {}),
        startedAt,
        endedAt,
      };
      if (cost.calls > 0) costByBlock[nodeId] = { ...cost };
      lastOutput = output;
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
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (options.signal?.aborted) {
        cancelled = true;
        results[nodeId] = {
          nodeId,
          kind: node.kind as BlockKind,
          status: "failed",
          error: "Workflow cancelled",
          ...(attempts > 0 ? { attempts } : {}),
          startedAt,
          endedAt: nowOf(),
          ...(cost.calls > 0 ? { cost: { ...cost } } : {}),
        };
        if (cost.calls > 0) costByBlock[nodeId] = { ...cost };
        emit(WORKFLOW_BLOCK_END_EVENT, {
          nodeId,
          status: "cancelled",
          kind: node.kind,
          error: "Workflow cancelled",
        });
        break;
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
          ...(cost.calls > 0 ? { cost: { ...cost } } : {}),
        };
        if (cost.calls > 0) costByBlock[nodeId] = { ...cost };
        taken.add(edgeKey(failedEdge));
        lastOutput = message;
        emit(WORKFLOW_BLOCK_END_EVENT, {
          nodeId,
          status: "failed",
          error: message,
          routed: true,
        });
        continue;
      }
      results[nodeId] = {
        nodeId,
        kind: node.kind as BlockKind,
        status: "failed",
        error: message,
        ...(attempts > 0 ? { attempts } : {}),
        startedAt,
        endedAt: nowOf(),
        ...(cost.calls > 0 ? { cost: { ...cost } } : {}),
      };
      if (cost.calls > 0) costByBlock[nodeId] = { ...cost };
      runError = message;
      emit(WORKFLOW_BLOCK_END_EVENT, {
        nodeId,
        status: "failed",
        error: message,
      });
      break;
    }
  }

  const cancelReason = cancelled ? cancellationReason(options.signal) : undefined;
  if (cancelled) {
    emit(WORKFLOW_CANCEL_EVENT, {
      ...(cancelReason ? { reason: cancelReason } : {}),
    });
  }

  const resultList = Object.values(results);
  let status: WorkflowRunStatus = "succeeded";
  if (cancelled) status = "cancelled";
  else if (paused) status = "paused";
  else if (pendingNodeId) status = "awaiting_human";
  else if (resultList.some((entry) => entry.status === "blocked")) status = "blocked";
  else if (resultList.some((entry) => entry.status === "failed" && !entry.routed))
    status = "failed";
  else if (runError) status = "failed";

  let totalCost = 0;
  let totalTokens = 0;
  let currency = "USD";
  for (const entry of Object.values(costByBlock)) {
    totalCost += entry.totalCost;
    totalTokens += entry.inputTokens + entry.outputTokens;
    currency = entry.currency || currency;
  }

  return {
    status,
    state: {
      variables,
      lastOutput,
      results,
      takenEdges: [...taken],
    },
    ...(pendingNodeId ? { pendingNodeId } : {}),
    ...(pendingOptions ? { pendingOptions } : {}),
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
