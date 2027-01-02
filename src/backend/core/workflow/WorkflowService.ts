import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { Observable } from "rxjs";
import {
  Condition,
  ModelService,
  OrderDirection,
  PagingError,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import { normalizeVersion, updateIfVersion } from "./resume-cas";
import type { LlmServiceLike } from "../agent/AgentLoopService";
import { SESSION_EVENT_CHANNEL, type EventBus } from "../events/EventBus";
import type { LlmChunkHandler } from "../llm/types";
import type { LlmUsage } from "../llm/interfaces";
import type { AgenticRunRequest, AgenticRunView } from "../agentic/types";
import { AGENTIC_RUN_START_EVENT } from "../agentic/events";
import { LLM_FALLBACK_EVENT_TYPE } from "../ai/routing/LlmRoutingService";
import type { SessionEvent } from "../../../shared/session/models";
import type { ProjectService } from "../project/ProjectService";
import { ProjectPausedError } from "../project/errors";
import {
  newLockOwner,
  ownerState,
  parseLockOwner,
  type LockOwner,
} from "../persistence/lockOwner";
import { HarnessError } from "../../../shared/errors";
import {
  WorkflowError,
  WorkflowNotFoundError,
  WorkflowRunError,
  WorkflowRunNotFoundError,
  WorkflowValidationError,
  WorkflowVersionNotFoundError,
} from "./errors";
import { Workflow, WorkflowRun, WorkflowRunEvent, WorkflowVersion } from "./models";
import {
  WORKFLOW_BLOCK_END_EVENT,
  WORKFLOW_CANCEL_EVENT,
  WORKFLOW_CHUNK_EVENT,
  WORKFLOW_GATE_EVENT,
  WORKFLOW_GATE_LATE_EVENT,
  WORKFLOW_RUN_CHANNEL,
  WORKFLOW_RUN_END_EVENT,
  WORKFLOW_RUN_START_EVENT,
} from "./events";
import {
  executeWorkflow,
  type WorkflowAgentSelection,
  type WorkflowCommandHandler,
  type WorkflowCostRowLike,
  type WorkflowCostSink,
  type WorkflowExecutionResult,
  type WorkflowExecutorOptions,
  type WorkflowGateAnswerMeta,
  type WorkflowGateSnapshot,
  type WorkflowRoutingLike,
} from "./executor";
import { ScheduleService } from "../schedule/ScheduleService";
import { ScheduleError } from "../schedule/errors";
import { gateDueAt, gateOf } from "./limits";
import type { AgentProfileService } from "../studio/AgentProfileService";
import { agentPausedText } from "../../../shared/agents";
import {
  gateOptionsOf,
  isApprovedGateDecision,
} from "../../../shared/workflowGate";
import type { PermissionPresetService } from "../interaction/PermissionPresetService";
import { PERMISSION_MODE_PRESETS } from "../interaction/types";
import { validateWorkflowDocument } from "./validation";
import {
  commandMinutes,
  hasCommandBlock,
  runCommandBlock,
} from "./commandBlock";
import type { SubprocessService } from "../tools/SubprocessService";
import type { TaskService } from "../task/TaskService";
import type {
  BlockMix,
  BlockMixBadge,
  CreateWorkflowRequest,
  ResumeWorkflowRunRequest,
  RunWorkflowRequest,
  UpdateWorkflowRequest,
  WorkflowAverages,
  WorkflowBlockAverage,
  WorkflowBlockCost,
  WorkflowBlockResult,
  WorkflowDocument,
  WorkflowGateApproval,
  WorkflowGateState,
  WorkflowGateView,
  WorkflowRunEventView,
  WorkflowRunPage,
  WorkflowRunCause,
  WorkflowRunState,
  WorkflowRunStatus,
  WorkflowRunView,
  WorkflowValidationIssue,
  WorkflowValidationResult,
  WorkflowVersionView,
  WorkflowView,
} from "./types";

/**
 * @description Optional collaborators for a workflow run.
 * @summary Overrides the LLM, cost sink, command handlers, and agent resolver
 * that {@link WorkflowService.run} would otherwise resolve from services.
 * @interface WorkflowRunOverrides
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRunOverrides {
  llm?: LlmServiceLike;
  cost?: WorkflowCostSink;
  commands?: Map<string, WorkflowCommandHandler>;
  resolveAgent?: (id: string) => WorkflowAgentSelection | undefined;
  /** Human check of the person who starts the run; absent when none does. */
  approve?: () => Promise<unknown>;
  /** Id of the new run row; an existing id is refused by the store. */
  runId?: string;
  /** What started the run; a person when absent. Never read from a route body. */
  cause?: WorkflowRunCause;
  /** Who gives a gate decision: the computer when absent. Never read from a route body. */
  by?: { id: string; name: string };
}

/**
 * @description Outcome of a cancel request.
 * @summary `cancelled` is `true` when this call drove the run to `cancelled`;
 * it is `false` for an idempotent cancel of a run that was already terminal in
 * another state. `status` is the run's resulting (or already-terminal) status.
 * @interface WorkflowRunCancelResult
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRunCancelResult {
  runId: string;
  cancelled: boolean;
  status: WorkflowRunStatus;
}

/**
 * @description In-process execution handle for a running workflow run.
 * @summary Lets {@link WorkflowService.cancelRun} abort a run cooperatively and
 * await its terminal write. Only live runs are registered; a terminal run has no
 * entry and is cancelled through the persisted compare-and-swap instead.
 * @interface ActiveWorkflowRun
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
interface ActiveWorkflowRun {
  controller: AbortController;
  cancelled: boolean;
  /** A person asked to stop before the next block; the block at work ends first. */
  pausing?: boolean;
  reason?: string;
  done: Promise<void>;
  resolveDone: () => void;
  /** Gates that wait right now, in the order of the document. */
  gates: string[];
  /** Options of each gate that waits, by block id. */
  gateOptions: Record<string, string[]>;
  /** Gives an answer to the live loop; `false` when the gate no longer waits. */
  answer?: (
    nodeId: string,
    decision: string,
    meta?: WorkflowGateAnswerMeta
  ) => boolean;
  /** Waiters of callers that answered a gate, resolved once its outcome is stored. */
  gateWaiters: Map<string, () => void>;
  /** Waiters of a waiting gate's stored change (partial approval or late mark). */
  partialWaiters: Array<{
    nodeId: string;
    match: (gate: WorkflowGateState) => boolean;
    resolve: (row: WorkflowRun | undefined) => void;
  }>;
}

/** The part of the agentic run service a workflow block uses. */
interface AgenticRunsLike {
  start(
    request: AgenticRunRequest,
    ...args: MaybeContextualArg<any>[]
  ): Promise<AgenticRunView>;
}

/** The part of the cost service a workflow block reads. */
interface WorkflowCostRowsLike {
  rows(): Array<
    WorkflowCostRowLike & { id: string; runId?: string; blockId?: string }
  >;
}

/** The part of the cost service the averages of a workflow read. */
interface WorkflowCostAveragesLike {
  all?(
    ...args: MaybeContextualArg<any>[]
  ): Promise<
    ReadonlyArray<
      WorkflowCostRowLike & {
        id?: string;
        runId?: string;
        blockId?: string;
        createdAt?: number;
        priceSnapshot?: Record<string, unknown>;
      }
    >
  >;
  rows?(): Array<
    WorkflowCostRowLike & {
      id?: string;
      runId?: string;
      blockId?: string;
      createdAt?: number;
      priceSnapshot?: Record<string, unknown>;
    }
  >;
}

const TERMINAL_STATUSES: ReadonlySet<WorkflowRunStatus> = new Set([
  "succeeded",
  "failed",
  "blocked",
  "cancelled",
]);

/**
 * How long {@link WorkflowService.cancelRun} waits for a live execution to
 * finish its cancellation before forcing the persisted terminal state. The
 * signal is passed to the provider, so this is a safety net for a provider that
 * ignores aborts rather than the normal path.
 */
const CANCEL_JOIN_TIMEOUT_MS = 15_000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Runs one page holds when `limit` is absent. */
const RUN_PAGE_LIMIT = 25;

/** Most runs one page may hold. */
const RUN_PAGE_MAX = 100;

/** Longest text a run cause keeps. */
const CAUSE_TEXT_MAX = 300;

/** A whole number from a query value, between 1 and `max`. */
function pageNumber(
  value: unknown,
  name: string,
  max: number,
  absent: number
): number {
  if (value === undefined || value === "") return absent;
  const text = String(value);
  if (!/^\d+$/.test(text)) {
    throw new HarnessError(
      `"${name}" must be a whole number from 1 to ${max}`,
      "ValidationError",
      400
    );
  }
  const number = Number(text);
  if (Number.isInteger(number) && number >= 1 && number <= max) return number;
  throw new HarnessError(
    `"${name}" must be a whole number from 1 to ${max}`,
    "ValidationError",
    400
  );
}

/** The cause stored on a row; a person when none was given, the text cut to its limit. */
function normalizeCause(cause: WorkflowRunCause | undefined): WorkflowRunCause {
  if (!cause) return { kind: "person" };
  const eventId =
    typeof cause.eventId === "string" && cause.eventId.trim().length
      ? cause.eventId.trim()
      : undefined;
  const text =
    typeof cause.text === "string" && cause.text.trim().length
      ? cause.text.trim().slice(0, CAUSE_TEXT_MAX)
      : undefined;
  return {
    kind: cause.kind,
    ...(eventId ? { eventId } : {}),
    ...(text ? { text } : {}),
  };
}

/** The gates of a run that wait, in the order of the document. */
function gateIdsOf(run: WorkflowRun): string[] {
  if (Array.isArray(run.pendingNodeIds) && run.pendingNodeIds.length) {
    return [...run.pendingNodeIds];
  }
  return run.pendingNodeId ? [run.pendingNodeId] : [];
}

/** The default approver: the person at the computer. */
const COMPUTER_APPROVER = { id: "computer", name: "This computer" } as const;

/** Who gave an answer, with the computer as the default. */
function approverOf(by?: { id: string; name: string }): {
  id: string;
  name: string;
} {
  const id = typeof by?.id === "string" ? by.id.trim() : "";
  if (!id) return { ...COMPUTER_APPROVER };
  const name = typeof by?.name === "string" && by.name.trim().length
    ? by.name.trim()
    : id;
  return { id, name };
}

/** Stable row id of the due time of one gate. */
function gateScheduleId(runId: string, nodeId: string): string {
  const short = createHash("sha256").update(nodeId).digest("hex").slice(0, 8);
  return `gate-${runId}-${short}`;
}

function isScheduleNotFound(error: unknown): boolean {
  return (
    error instanceof ScheduleError && error.reason === "SCHEDULE_NOT_FOUND"
  );
}

/** The document a run executes and the revision it names. */
interface WorkflowRunSource {
  document: WorkflowDocument;
  revision: number;
  draft?: boolean;
}

/**
 * @description Rebuild a canonical run event from a live EventBus payload.
 * @summary The live payload flattens the event's `payload` alongside the event
 * metadata for backward compatibility, so this restores the durable shape.
 * @param {Record<string, any>} frame - the dispatched live payload.
 * @returns {WorkflowRunEventView | undefined} the event, or `undefined` when the
 * payload is not a workflow event.
 * @function runEventFromLive
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
function runEventFromLive(
  frame: Record<string, any> | undefined
): WorkflowRunEventView | undefined {
  if (!frame || typeof frame !== "object") return undefined;
  if (
    typeof frame.runId !== "string" ||
    typeof frame.type !== "string" ||
    typeof frame.seq !== "number"
  ) {
    return undefined;
  }
  return {
    runId: frame.runId,
    workflowId: typeof frame.workflowId === "string" ? frame.workflowId : "",
    seq: frame.seq,
    type: frame.type,
    ...(typeof frame.blockId === "string" ? { blockId: frame.blockId } : {}),
    ...(typeof frame.status === "string" ? { status: frame.status } : {}),
    payload:
      frame.payload && typeof frame.payload === "object" ? frame.payload : {},
    ts: typeof frame.ts === "number" ? frame.ts : Date.now(),
  };
}

/**
 * Per-run resume serialisation shared by every {@link WorkflowService}
 * instance in the process, so two service objects over one adapter cannot both
 * enter the claim critical section. Cross-process atomicity is provided
 * separately by the persisted `version` compare-and-swap.
 */
const RESUME_LOCKS = new Map<string, Promise<void>>();

/**
 * How long a resume claim may sit in `running` before another resume may reap it
 * (30 minutes). A crash between the claim write and the terminal update leaves a
 * `running` run with no recovery path otherwise; after this lease elapses a
 * later resume can reclaim the run using the same version compare-and-swap guard.
 */
const RESUME_LEASE_MS = 30 * 60 * 1000;

/**
 * @description Whether a `running` run's resume lease has expired.
 * @summary Only a run that was claimed by a resume (has a finite `claimedAt`)
 * and has been running for at least {@link RESUME_LEASE_MS} is considered
 * orphaned and reclaimable. A run without a lease timestamp (e.g. an initial
 * run) is not auto-reclaimed.
 * @param {WorkflowRun} run - the run to inspect.
 * @returns {boolean} `true` when the running lease has expired.
 * @function resumeLeaseExpired
 * @category Workflow
 */
function resumeLeaseExpired(run: WorkflowRun): boolean {
  if (run.status !== "running") return false;
  const claimedAt = run.claimedAt;
  if (typeof claimedAt !== "number" || !Number.isFinite(claimedAt))
    return false;
  return Date.now() - claimedAt >= RESUME_LEASE_MS;
}

/**
 * @description Detect a persisted version conflict raised by a run update.
 * @summary Treats any {@link ConflictError} as a conflict and also matches the
 * adapter's "version mismatch" message, so a stale resume write can be
 * translated into a single-winner {@link WorkflowRunError} regardless of how
 * the adapter surfaces the rejection.
 * @param {unknown} error - the error thrown by the run claim update.
 * @returns {boolean} `true` when the error represents a version conflict.
 * @function isVersionConflict
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
function isVersionConflict(error: unknown): boolean {
  if (error instanceof ConflictError) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /version mismatch/i.test(message);
}

function optionalText(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new WorkflowError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new WorkflowError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function requiredText(value: unknown, field: string, max: number): string {
  const trimmed = optionalText(value, field, max);
  if (!trimmed) throw new WorkflowError(`${field} must be a non-empty string`);
  return trimmed;
}

function normalizeDocument(value: WorkflowDocument): WorkflowDocument {
  if (!value || typeof value !== "object") {
    throw new WorkflowError("A workflow document is required");
  }
  return {
    nodes: Array.isArray(value.nodes) ? value.nodes : [],
    edges: Array.isArray(value.edges) ? value.edges : [],
    ...(value.entry ? { entry: value.entry } : {}),
    ...(value.variables ? { variables: { ...value.variables } } : {}),
    ...(value.capUsd !== undefined ? { capUsd: value.capUsd } : {}),
  };
}

/**
 * @description Compute the SHA-256 content hash of a workflow document.
 * @param {WorkflowDocument} document - the document to hash.
 * @returns {string} the hex-encoded hash used for published revisions.
 * @function hashDocument
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function hashDocument(document: WorkflowDocument): string {
  return createHash("sha256")
    .update(JSON.stringify(document))
    .digest("hex");
}

function tryService<T>(key: string): T | undefined {
  try {
    return Service.get<any>(key) as T;
  } catch {
    return undefined;
  }
}

/**
 * @description CRUD, versioning, validation, and execution of workflows.
 * @summary Manages {@link Workflow} definitions and their published
 * {@link WorkflowVersion} snapshots, validates documents, and runs them through
 * {@link executeWorkflow} while persisting {@link WorkflowRun} rows. Runs resolve
 * the LLM, cost sink, command handlers, and agent profiles from registered
 * services unless overridden.
 * @class WorkflowService
 * @extends Service
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
@service("harness-workflows")
export class WorkflowService extends Service {
  private workflowRepo?: ModelService<Workflow>;
  private versionRepo?: ModelService<WorkflowVersion>;
  private runRepo?: ModelService<WorkflowRun>;
  private runEventRepo?: ModelService<WorkflowRunEvent>;

  private readonly activeRuns = new Map<string, ActiveWorkflowRun>();
  /** Gate due rows this service made, by run id. */
  private readonly gateSchedules = new Map<string, Set<string>>();
  private readonly runStateListeners = new Set<
    (run: WorkflowRunView, taskId?: string) => void
  >();
  private readonly eventWrites = new Map<string, Promise<void>>();
  private readonly eventHistory = new Map<string, WorkflowRunEventView[]>();
  private readonly publishedListeners = new Set<
    (id: string, by: { limited: boolean }) => void
  >();
  private readonly removedListeners = new Set<(id: string) => void>();
  /** The one lock owner of this service, made at its first run. */
  private lockOwner?: LockOwner;
  /** The runner of long commands with its sandbox, for `command` blocks. */
  private subprocess?: SubprocessService;
  /** The server's check before each model call a workflow block makes itself. */
  private callGate?: (call: {
    runId: string;
    projectId?: string;
    blockId: string;
    provider: string;
    model: string;
    agentId?: string;
  }) => Promise<void>;

  private static readonly EVENT_HISTORY_LIMIT = 5000;

  constructor() {
    super();
  }

  /**
   * @description Give the workflow runs a check before each model call of a block
   * @summary The core does not know the server: `bootstrap.ts` gives the check
   * of the budget. It is awaited right before every model call an `llm` or
   * `agent` block makes itself, each reserve tried included, with the run and
   * project of the run; a failure stops the block with its message. An `agent`
   * block that runs through `runAgent` calls no model here: the agent loop gate
   * sees it.
   * @param {function({ runId: string; projectId?: string; blockId: string; provider: string; model: string; agentId?: string }): Promise<void>} gate - the check before one call.
   * @returns {function(): void} removes the check.
   * @category Workflow
   */
  useCallGate(
    gate: (call: {
      runId: string;
      projectId?: string;
      blockId: string;
      provider: string;
      model: string;
      agentId?: string;
    }) => Promise<void>
  ): () => void {
    this.callGate = gate;
    return () => {
      if (this.callGate === gate) this.callGate = undefined;
    };
  }

  /**
   * @description Give the workflow runs the runner of long commands
   * @summary A new one replaces the previous; the disposer puts back
   * `undefined` when it is still the current one. Every `command` block with a
   * text in `command` runs through it, confined by its sandbox; without one the
   * block fails.
   * @param {SubprocessService} subprocess - the runner, with the long time limit and the sandbox.
   * @return {function(): void} stops using this subprocess service.
   * @category Workflow
   */
  useSubprocess(subprocess: SubprocessService): () => void {
    this.subprocess = subprocess;
    return () => {
      if (this.subprocess === subprocess) this.subprocess = undefined;
    };
  }

  private workflows(): ModelService<Workflow> {
    if (!this.workflowRepo) {
      this.workflowRepo = ModelService.forModel<Workflow, ModelService<Workflow>>(
        Workflow
      );
    }
    return this.workflowRepo;
  }

  private versions(): ModelService<WorkflowVersion> {
    if (!this.versionRepo) {
      this.versionRepo = ModelService.forModel<
        WorkflowVersion,
        ModelService<WorkflowVersion>
      >(WorkflowVersion);
    }
    return this.versionRepo;
  }

  private runs(): ModelService<WorkflowRun> {
    if (!this.runRepo) {
      this.runRepo = ModelService.forModel<WorkflowRun, ModelService<WorkflowRun>>(
        WorkflowRun
      );
    }
    return this.runRepo;
  }

  private runEvents(): ModelService<WorkflowRunEvent> {
    if (!this.runEventRepo) {
      this.runEventRepo = ModelService.forModel<
        WorkflowRunEvent,
        ModelService<WorkflowRunEvent>
      >(WorkflowRunEvent);
    }
    return this.runEventRepo;
  }

  /** The run table for queries that page, built over the current adapter. */
  private runRows(): Repo<WorkflowRun> {
    return Repository.forModel<WorkflowRun, Repo<WorkflowRun>>(WorkflowRun).override(
      {
        forcePrepareSimpleQueries: false,
        forcePrepareComplexQueries: false,
      }
    );
  }

  /** The owner stored on the runs of this service, made at the first run. */
  private async ownerForRuns(): Promise<LockOwner> {
    this.lockOwner ??= await newLockOwner();
    return this.lockOwner;
  }

  /**
   * @description Resolve the document a run or a human check uses.
   * @summary A number names that published version, `"published"` the latest
   * published one, and absent the draft, which runs with `draft: true` when its
   * hash differs from the published `contentHash`.
   * @param {string} id - the workflow id.
   * @param {Workflow} workflow - the workflow row.
   * @param {number|string} [revision] - the version asked for.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunSource>} the document and revision to run.
   */
  private async sourceOf(
    id: string,
    workflow: Workflow,
    revision: number | "published" | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunSource> {
    if (revision === undefined) {
      const draft = hashDocument(workflow.document) !== workflow.contentHash;
      return {
        document: workflow.document,
        revision: workflow.publishedRevision ?? 0,
        ...(draft ? { draft: true } : {}),
      };
    }
    if (revision === "published") {
      if (workflow.publishedRevision === undefined) {
        throw new WorkflowRunError("Publish the workflow first");
      }
      return this.versionSource(id, workflow.publishedRevision, ...args);
    }
    if (typeof revision === "number") {
      if (!Number.isInteger(revision) || revision < 1) {
        throw new WorkflowError(
          "revision must be a whole published version number"
        );
      }
      return this.versionSource(id, revision, ...args);
    }
    throw new WorkflowError(
      'revision must be a published version number or "published"'
    );
  }

  /** The document of one published version. */
  private async versionSource(
    id: string,
    revision: number,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunSource> {
    const version = await this.getVersion(id, revision, ...args);
    return { document: version.document, revision: version.revision };
  }

  /**
   * @description List workflows, optionally filtered by project.
   * @param {object} [filter] - optional project filter (may include `projectId`).
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowView[]>} workflows ordered by creation time.
   * @category Workflow
   */
  async list(
    filter: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowView[]> {
    const rows = (await this.workflows().select().execute(...args)) as Workflow[];
    return rows
      .filter((row) => !filter.projectId || row.projectId === filter.projectId)
      .sort((left, right) => left.createdAt - right.createdAt)
      .map((row) => this.view(row));
  }

  /**
   * @description Fetch a single workflow by id.
   * @param {string} id - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowView>} the workflow view.
   * @category Workflow
   */
  async get(id: string, ...args: MaybeContextualArg<any>): Promise<WorkflowView> {
    return this.view(await this.row(id, ...args));
  }

  /**
   * @description Create a new workflow at revision 0.
   * @param {CreateWorkflowRequest} request - the create payload.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowView>} the created workflow.
   * @category Workflow
   */
  async create(
    request: CreateWorkflowRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowView> {
    if (!request || typeof request !== "object") {
      throw new WorkflowError("A workflow create request is required");
    }
    const now = Date.now();
    const document = normalizeDocument(request.document);
    const row = new Workflow({
      id: randomUUID(),
      name: requiredText(request.name, "name", 160),
      description: optionalText(request.description, "description", 20000),
      projectId: optionalText(request.projectId, "projectId", 120),
      document,
      revision: 0,
      createdAt: now,
      updatedAt: now,
    });
    return this.view(await this.workflows().create(row, ...args));
  }

  /**
   * @description Patch a workflow's metadata or document.
   * @param {string} id - the workflow id.
   * @param {UpdateWorkflowRequest} patch - the fields to update.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowView>} the updated workflow.
   * @category Workflow
   */
  async update(
    id: string,
    patch: UpdateWorkflowRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowView> {
    const current = await this.row(id, ...args);
    const next = new Workflow({
      ...current,
      name:
        patch.name === undefined
          ? current.name
          : requiredText(patch.name, "name", 160),
      description:
        patch.description === undefined
          ? current.description
          : optionalText(patch.description, "description", 20000),
      projectId:
        patch.projectId === undefined
          ? current.projectId
          : optionalText(patch.projectId, "projectId", 120),
      document:
        patch.document === undefined
          ? current.document
          : normalizeDocument(patch.document),
      updatedAt: Date.now(),
    });
    return this.view(await this.workflows().update(next, ...args));
  }

  /**
   * @description Delete a workflow.
   * @summary Cancels each run of it still going and tells the listeners of
   * {@link WorkflowService.onRemoved} after the write.
   * @param {string} id - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves when removed.
   * @category Workflow
   */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.row(id, ...args);
    const going = ((await this.runs().select().execute(...args)) as WorkflowRun[]).filter(
      (run) => run.workflowId === id && !TERMINAL_STATUSES.has(run.status)
    );
    await this.workflows().delete(id, ...args);
    for (const run of going) {
      await this.cancelRun(run.id, "Workflow removed", ...args);
    }
    this.notifyRemoved(id);
  }

  /**
   * @description Validate a workflow document without persisting it.
   * @param {WorkflowDocument} document - the document to validate.
   * @returns {WorkflowValidationResult} the validation result.
   * @category Workflow
   */
  validate(document: WorkflowDocument): WorkflowValidationResult {
    return validateWorkflowDocument(normalizeDocument(document));
  }

  /**
   * @description Validate the persisted document of a workflow without executing it.
   * @summary Reads the workflow and returns its current validation state, so the
   * editor can render issues for a saved document without a second round trip.
   * @param {string} id - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowValidationResult>} the validation result.
   * @throws {WorkflowNotFoundError} when no workflow has that id.
   * @category Workflow
   */
  async validateById(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowValidationResult> {
    const workflow = await this.row(id, ...args);
    return validateWorkflowDocument(workflow.document);
  }

  /**
   * @description Publish the current document as a new immutable version.
   * @summary Validates the document, creates a {@link WorkflowVersion}, and
   * stamps `publishedRevision`/`contentHash` on the workflow. Tells the
   * listeners of {@link WorkflowService.onPublished} after the write, with
   * whether a limited device asked.
   * @param {string} id - the workflow id.
   * @param {object} [by] - who publishes; `limited` is true for a limited remote device.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowVersionView>} the published version.
   * @category Workflow
   */
  async publish(
    id: string,
    by: { limited: boolean } = { limited: false },
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowVersionView> {
    const current = await this.row(id, ...args);
    const validation = validateWorkflowDocument(current.document);
    if (!validation.valid) {
      throw new WorkflowValidationError(
        `Workflow "${id}" is invalid and cannot be published`,
        validation.issues
      );
    }
    const revision = (current.revision ?? 0) + 1;
    const contentHash = hashDocument(current.document);
    const now = Date.now();
    const version = new WorkflowVersion({
      id: `${id}:v${revision}`,
      workflowId: id,
      revision,
      contentHash,
      document: current.document,
      edgesSnapshot: current.document.edges,
      createdAt: now,
    });
    await this.versions().create(version, ...args);
    const next = new Workflow({
      ...current,
      revision,
      publishedRevision: revision,
      contentHash,
      publishedAt: now,
      updatedAt: now,
    });
    await this.workflows().update(next, ...args);
    this.notifyPublished(id, { limited: by?.limited === true });
    return this.versionView(version);
  }

  /**
   * @description List published versions of a workflow, newest first.
   * @param {string} id - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowVersionView[]>} published versions.
   * @category Workflow
   */
  async versionsOf(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowVersionView[]> {
    await this.row(id, ...args);
    const rows = (await this.versions().select().execute(...args)) as WorkflowVersion[];
    return rows
      .filter((row) => row.workflowId === id)
      .sort((left, right) => right.revision - left.revision)
      .map((row) => this.versionView(row));
  }

  /**
   * @description Fetch a specific published revision.
   * @param {string} id - the workflow id.
   * @param {number} revision - the published revision number.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowVersionView>} the published version.
   * @category Workflow
   */
  async getVersion(
    id: string,
    revision: number,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowVersionView> {
    try {
      const row = await this.versions().read(`${id}:v${revision}`, ...args);
      return this.versionView(row);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new WorkflowVersionNotFoundError(
          `Workflow "${id}" has no published revision ${revision}`
        );
      }
      throw error instanceof HarnessError ? error : new WorkflowError(error);
    }
  }

  /**
   * @description Validate and execute a workflow, persisting the run.
   * @summary Creates the {@link WorkflowRun} row, then passes the persisted row
   * (not the pre-create object) into {@link WorkflowService.execute}, so the
   * adapter-assigned `version` and `id` flow into execution and every later
   * update — including the resume claim — observes the same token. The run
   * executes the published version named by `request.revision`, or the draft
   * (with `draft: true` when its hash differs from the published one). A
   * `runId` override that already exists fails with the store's conflict.
   * @param {string} id - the workflow id.
   * @param {RunWorkflowRequest} [request] - run input, variables, and overrides.
   * @param {WorkflowRunOverrides} [overrides] - collaborator overrides.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the resulting run, or the freshly
   * created `running` run when `request.wait === false`.
   * @throws {ProjectPausedError} (409) when the project of the workflow or of
   * the request is paused or archived.
   * @category Workflow
   */
  async run(
    id: string,
    request: RunWorkflowRequest = {},
    overrides: WorkflowRunOverrides = {},
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const workflow = await this.row(id, ...args);
    await this.assertProjectNotStopped(
      {
        ...(workflow.projectId ? { projectId: workflow.projectId } : {}),
        ...(optionalText(request?.workspaceId, "workspaceId", 200)
          ? { workspaceId: optionalText(request?.workspaceId, "workspaceId", 200) }
          : {}),
      },
      ...args
    );
    const source = await this.sourceOf(id, workflow, request.revision, ...args);
    const validation = validateWorkflowDocument(source.document);
    if (!validation.valid) {
      throw new WorkflowValidationError(
        `Workflow "${id}" is invalid and cannot run`,
        validation.issues
      );
    }
    await this.assertAgentsNotPaused(source.document, ...args);
    const now = Date.now();
    const workspaceId = await this.workspaceIdFor(
      workflow,
      request.workspaceId,
      ...args
    );
    const row = new WorkflowRun({
      id: overrides.runId ?? randomUUID(),
      workflowId: id,
      workflowRevision: source.revision,
      status: "running",
      input: typeof request.input === "string" ? request.input : "",
      document: source.document,
      state: {
        variables: { ...(request.variables ?? {}) },
        results: {},
        takenEdges: [],
      },
      cause: normalizeCause(overrides.cause),
      ...(source.draft ? { draft: true } : {}),
      ...(overrides.approve ? { approved: true } : {}),
      ...(workspaceId ? { workspaceId } : {}),
      owner: await this.ownerForRuns(),
      totalCost: 0,
      totalTokens: 0,
      currency: "USD",
      projectId: workflow.projectId,
      agentProfileId: optionalText(request.agentProfileId, "agentProfileId", 120),
      provider: optionalText(request.provider, "provider", 120),
      model: optionalText(request.model, "model", 200),
      startedAt: now,
      updatedAt: now,
    });
    if (overrides.approve) {
      // An agent that is gone fails the run itself, which then says so.
      row.agents = await this.agentsOf(row, ...args).catch((error: unknown) => {
        if (error instanceof HarnessError && error.code === 404) return undefined;
        throw error;
      });
      await this.askAgents(
        row.agents,
        overrides.approve,
        hasCommandBlock(source.document)
      );
    }
    const created = await this.runs().create(row, ...args);
    const active = this.beginRun(created.id);
    try {
      await this.recordRunStart(created, ...args);
    } catch (error) {
      this.endRun(created.id, active);
      throw error;
    }
    const execution = this.execute(
      created,
      request,
      overrides,
      {},
      active,
      [],
      ...args
    ).finally(() => this.endRun(created.id, active));
    if (request.wait === false) {
      void execution.catch(() => undefined);
      return this.runView(created);
    }
    return execution;
  }

  /**
   * @description Resume a run paused at a human gate or a run a person paused.
   * @summary Enforces single-winner resume semantics. The run is first observed
   * to still be waiting on a specific pending node and `version` — either
   * `awaiting_human` or a `running` run whose lease has expired — or a run with
   * status `paused`, which takes no decision; a per-run lock
   * ({@link RESUME_LOCKS}) shared across service instances then serialises
   * callers in this process. Inside the lock the run is re-read and the claim is
   * persisted via the harness {@link updateIfVersion} helper, an adapter-level
   * compare-and-swap against authoritative state: the filesystem adapter
   * compares the on-disk record under its cross-process lock, the RAM adapter
   * under its in-process table lock. A claim whose observed `version`
   * moved is rejected there with a {@link ConflictError}, which is mapped to a
   * {@link WorkflowRunError} (409) instead of executing the gate twice. A
   * `running` run whose `claimedAt` lease is older than `RESUME_LEASE_MS` (30
   * minutes) is reclaimable through the same CAS guard, so a crash between the
   * claim write and the terminal update does not strand the run. The per-run
   * lock is an in-process optimisation only; the persisted version
   * compare-and-swap is the cross-process guarantee. The decision is fail-closed
   * in the executor: only an explicit approve token from the gate's own options
   * advances the run; any other decision leaves it `blocked`. A paused run goes
   * on from the block after the last one it finished, with no approval given.
   * A run live in this process takes the answer directly into its loop and
   * answers the view once that outcome is stored.
   * @param {string} runId - the run id.
   * @param {ResumeWorkflowRunRequest} request - the gate decision; not needed for a paused run.
   * @param {WorkflowRunOverrides} [overrides] - collaborator overrides.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the updated run.
   * @throws {WorkflowRunNotFoundError} when no run has that id.
   * @throws {WorkflowRunError} when the run is not waiting on a human decision or paused,
   * its lease has not expired, or the claim lost the version compare-and-swap to
   * another resume.
   * @throws {ProjectPausedError} (409) when the project of the run or of its
   * workflow is paused or archived.
   * @category Workflow
   */
  async resume(
    runId: string,
    request: ResumeWorkflowRunRequest,
    overrides: WorkflowRunOverrides = {},
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const key = optionalText(runId, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    const observed = await this.runRow(key, ...args);
    let workflowProject = observed.projectId;
    if (!workflowProject) {
      try {
        workflowProject = (await this.row(observed.workflowId, ...args)).projectId;
      } catch (error: unknown) {
        if (!(error instanceof HarnessError && error.code === 404)) throw error;
      }
    }
    await this.assertProjectNotStopped(
      {
        ...(workflowProject ? { projectId: workflowProject } : {}),
        ...(observed.workspaceId ? { workspaceId: observed.workspaceId } : {}),
      },
      ...args
    );
    const approver = approverOf(overrides.by);
    // A run live in this process takes the answer directly into its loop.
    if (this.activeRuns.has(key)) {
      const answered = await this.withRunLock(key, async () => {
        const active = this.activeRuns.get(key);
        if (!active || !active.answer) return undefined;
        const waiting = active.gates;
        const target = request.nodeId ?? waiting[0];
        if (!waiting.length) {
          if (request.nodeId !== undefined) {
            throw new WorkflowRunError("This gate is not waiting");
          }
          return undefined;
        }
        if (!target || !waiting.includes(target)) {
          throw new WorkflowRunError("This gate is not waiting");
        }
        const decision = requiredText(request?.decision, "decision", 200);
        const before = await this.runRow(key, ...args);
        const node = (before.document.nodes ?? []).find(
          (entry) => entry.id === target
        );
        const approving =
          node?.kind === "human" &&
          isApprovedGateDecision(gateOptionsOf(node), decision);
        const known = before.state?.gates?.[target]?.approvals ?? [];
        if (
          approving &&
          known.some((entry) => entry.by === approver.id)
        ) {
          throw new WorkflowRunError("This device already approved");
        }
        const partial = approving && known.length + 1 < gateOf(node).approvals;
        let settle!: () => void;
        const settled = new Promise<void>((resolve) => {
          settle = resolve;
        });
        let partialStored!: (row: WorkflowRun | undefined) => void;
        const stored = new Promise<WorkflowRun | undefined>((resolve) => {
          partialStored = resolve;
        });
        const waiter = {
          nodeId: target,
          match: (gate: WorkflowGateState): boolean =>
            gate.approvals.some((entry) => entry.by === approver.id),
          resolve: partialStored,
        };
        active.gateWaiters.set(target, settle);
        active.partialWaiters.push(waiter);
        try {
          if (!active.answer(target, decision, { by: approver })) {
            return undefined;
          }
          const done = active.done.then(() => undefined);
          const outcome = partial
            ? await Promise.race([stored, settled.then(() => undefined), done])
            : await Promise.race([settled.then(() => undefined), done]);
          const row = outcome ?? (await this.runRow(key, ...args));
          return this.runView(row, approver.id);
        } finally {
          active.gateWaiters.delete(target);
          active.partialWaiters = active.partialWaiters.filter(
            (entry) => entry !== waiter
          );
        }
      });
      if (answered) return answered;
    }
    return this.withRunLock(key, async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const run = await this.runRow(key, ...args);
        const version = normalizeVersion(run.version);
        const paused = run.status === "paused";
        const gates = gateIdsOf(run);
        if (!paused) {
          const waiting =
            run.status === "awaiting_human" || resumeLeaseExpired(run);
          if (!waiting || !gates.length) {
            throw new WorkflowRunError(
              `Run "${key}" is not waiting on a human decision`
            );
          }
        }
        const nodeId = paused ? undefined : request.nodeId ?? gates[0];
        if (!paused && (!nodeId || !gates.includes(nodeId))) {
          throw new WorkflowRunError("This gate is not waiting");
        }
        const claimedAt = Date.now();
        if (!paused && nodeId) {
          const decision = requiredText(request?.decision, "decision", 200);
          const node = (run.document.nodes ?? []).find(
            (entry) => entry.id === nodeId
          );
          const existing = run.state?.gates?.[nodeId];
          const approving =
          node?.kind === "human" &&
          isApprovedGateDecision(gateOptionsOf(node), decision);
          if (approving) {
            const known = existing?.approvals ?? [];
            if (known.some((entry) => entry.by === approver.id)) {
              throw new WorkflowRunError("This device already approved");
            }
            const nextApprovals: WorkflowGateApproval[] = [
              ...known,
              { by: approver.id, name: approver.name, at: claimedAt },
            ];
            if (nextApprovals.length < gateOf(node).approvals) {
              const gateState: WorkflowGateState = {
                ...(existing ?? {}),
                since: existing?.since ?? run.startedAt ?? claimedAt,
                approvals: nextApprovals,
              };
              const next = new WorkflowRun({
                ...run,
                version: version + 1,
                state: {
                  ...(run.state ?? {
                    variables: {},
                    results: {},
                    takenEdges: [],
                  }),
                  gates: { ...(run.state?.gates ?? {}), [nodeId]: gateState },
                },
                updatedAt: claimedAt,
              });
              let persisted: WorkflowRun;
              try {
                persisted = await updateIfVersion(
                  this.runs(),
                  next,
                  version,
                  ...args
                );
              } catch (error) {
                if (isVersionConflict(error)) continue;
                throw error;
              }
              await this.publishGateSnapshot(
                persisted,
                nodeId,
                gateState,
                ...args
              );
              return this.runView(persisted, approver.id);
            }
          }
          const running = await this.claimResume(
            run,
            version,
            claimedAt,
            approving && gateOf(node).approvals > 1,
            key,
            ...args
          );
          if (!running) continue;
          return this.launchClaimed(
            running,
            overrides,
            { [nodeId]: decision },
            ...args
          );
        }
        const running = await this.claimResume(
          run,
          version,
          claimedAt,
          false,
          key,
          ...args
        );
        if (!running) continue;
        return this.launchClaimed(running, overrides, {}, ...args);
      }
      throw new WorkflowRunError(
        `Run "${key}" was already resumed by another caller`
      );
    });
  }

  /**
   * @description Claim a waiting run row for execution by advancing its version
   * @summary Writes `running` with incrementing version through the adapter's
   * compare-and-swap. A version conflict returns `undefined`: when `retryable`
   * the caller re-reads and tries again (another device approved the same gate
   * first), otherwise it is reported as another resume having won.
   * @param {WorkflowRun} run - the freshly read row.
   * @param {number} version - its normalized version.
   * @param {number} claimedAt - claim timestamp.
   * @param {boolean} retryable - whether a conflict may be retried.
   * @param {string} key - the run id, for the error text.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRun | undefined>} the claimed row, or `undefined` to retry.
   */
  private async claimResume(
    run: WorkflowRun,
    version: number,
    claimedAt: number,
    retryable: boolean,
    key: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRun | undefined> {
    const claimed = new WorkflowRun({
      ...run,
      status: "running",
      version: version + 1,
      claimedAt,
      owner: await this.ownerForRuns(),
      updatedAt: claimedAt,
    });
    try {
      // The adapter performs the compare-and-swap against authoritative state
      // under its per-table (cross-process, for `fs`) lock: it re-reads the
      // persisted version and rejects the write when it moved, so exactly one
      // caller wins. A rejected claim means another caller already resumed.
      return await updateIfVersion(this.runs(), claimed, version, ...args);
    } catch (error) {
      if (isVersionConflict(error)) {
        if (retryable) return undefined;
        throw new WorkflowRunError(
          `Run "${key}" was already resumed by another caller`
        );
      }
      throw error;
    }
  }

  /**
   * @description Store the claim of a waiting run and execute it in this process
   * @summary Records the run start, notifies the state and runs the executor
   * with the gate answers already collected, releasing the live handle when done.
   * @param {WorkflowRun} running - the claimed run row.
   * @param {WorkflowRunOverrides} overrides - collaborator overrides.
   * @param {Record<string, string>} approvals - gate decisions by block id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the finished or parked run view.
   */
  private async launchClaimed(
    running: WorkflowRun,
    overrides: WorkflowRunOverrides,
    approvals: Record<string, string>,
    lateGates: string[] = [],
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const key = running.id;
    const active = this.beginRun(key);
    try {
      await this.recordRunStart(running, ...args);
    } catch (error) {
      this.endRun(key, active);
      throw error;
    }
    this.notifyRunState(running);
    return this.execute(
      running,
      {},
      overrides,
      approvals,
      active,
      lateGates,
      ...args
    ).finally(() => this.endRun(key, active));
  }

  /**
   * @description Apply the due time of a gate that still waits
   * @summary Called by the schedule runner when the one-instant row of a
   * timed gate fires. A gate that no longer waits does nothing. `remind` marks
   * the gate `late` and publishes `workflow/gate-late` once; `reject` answers
   * the gate with a refusal, which fails the gate by its `failed` route or
   * blocks the run with `Nobody answered in <n> hours`. A live run takes it
   * through its loop; a non-live run is written through `updateIfVersion` or
   * claimed and executed.
   * @param {{ runId: string; nodeId: string; occurrenceAt?: number }} input - the gate and its due instant.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves once the due time was applied.
   * @category Workflow
   */
  async gateDue(
    input: { runId: string; nodeId: string; occurrenceAt?: number },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const runId = optionalText(input?.runId, "runId", 120);
    const nodeId = optionalText(input?.nodeId, "nodeId", 120);
    if (!runId || !nodeId) return;
    let row: WorkflowRun;
    try {
      row = await this.runRow(runId, ...args);
    } catch (error) {
      if (error instanceof WorkflowRunNotFoundError) return;
      throw error;
    }
    if (TERMINAL_STATUSES.has(row.status)) {
      await this.clearGateSchedules(runId, [nodeId], ...args);
      return;
    }
    const waits = (target: WorkflowRun): boolean =>
      gateIdsOf(target).includes(nodeId) &&
      target.state?.results?.[nodeId]?.status === "awaiting_human";
    if (!waits(row)) return;
    const due = row.state?.gates?.[nodeId]?.due;
    if (due === undefined) return;
    if (
      typeof input.occurrenceAt === "number" &&
      input.occurrenceAt < due
    ) {
      return;
    }
    const node = (row.document.nodes ?? []).find(
      (entry) => entry.id === nodeId
    );
    if (!node || node.kind !== "human") return;
    const config = gateOf(node);
    if (config.deadlineHours === undefined) return;
    const late = config.onDeadline === "reject" ? "reject" : "remind";
    const active = this.activeRuns.get(runId);
    if (active?.answer) {
      await this.withRunLock(runId, async () => {
        const live = this.activeRuns.get(runId);
        if (!live?.answer || !live.gates.includes(nodeId)) return;
        if (late === "remind") {
          let stored!: (value: WorkflowRun | undefined) => void;
          const promise = new Promise<WorkflowRun | undefined>((resolve) => {
            stored = resolve;
          });
          const waiter = {
            nodeId,
            match: (gate: WorkflowGateState): boolean => gate.late === true,
            resolve: stored,
          };
          live.partialWaiters.push(waiter);
          try {
            live.answer(nodeId, "remind", { late: true });
            await Promise.race([promise, live.done]);
          } finally {
            live.partialWaiters = live.partialWaiters.filter(
              (entry) => entry !== waiter
            );
          }
          return;
        }
        let settle!: () => void;
        const settled = new Promise<void>((resolve) => {
          settle = resolve;
        });
        live.gateWaiters.set(nodeId, settle);
        try {
          live.answer(nodeId, "reject", { late: true });
          await Promise.race([settled, live.done]);
        } finally {
          live.gateWaiters.delete(nodeId);
        }
      });
      return;
    }
    if (late === "remind") {
      for (let attempt = 0; attempt < 5; attempt++) {
        const fresh = await this.runRow(runId, ...args);
        if (TERMINAL_STATUSES.has(fresh.status) || !waits(fresh)) return;
        const existing = fresh.state?.gates?.[nodeId];
        if (!existing || existing.late) return;
        const since = existing.since ?? fresh.startedAt ?? Date.now();
        const nextGate: WorkflowGateState = {
          ...existing,
          since,
          late: true,
        };
        const version = normalizeVersion(fresh.version);
        const now = Date.now();
        const next = new WorkflowRun({
          ...fresh,
          version: version + 1,
          state: {
            ...(fresh.state ?? { variables: {}, results: {}, takenEdges: [] }),
            gates: { ...(fresh.state?.gates ?? {}), [nodeId]: nextGate },
          },
          updatedAt: now,
        });
        let persisted: WorkflowRun;
        try {
          persisted = await updateIfVersion(
            this.runs(),
            next,
            version,
            ...args
          );
        } catch (error) {
          if (isVersionConflict(error)) continue;
          throw error;
        }
        const bus = tryService<EventBus>("harness-event-bus");
        const seq = (await this.maxRunEventSeq(runId, ...args)) + 1;
        this.publishRunEvent(
          bus,
          this.buildRunEvent(persisted, seq, WORKFLOW_GATE_LATE_EVENT, {
            nodeId,
            label: node.label?.trim() || nodeId,
            since,
          }),
          ...args
        );
        await this.flushRunEvents(runId);
        this.notifyRunState(persisted);
        return;
      }
      return;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const fresh = await this.runRow(runId, ...args);
      if (TERMINAL_STATUSES.has(fresh.status) || !waits(fresh)) return;
      const version = normalizeVersion(fresh.version);
      const running = await this.claimResume(
        fresh,
        version,
        Date.now(),
        true,
        runId,
        ...args
      );
      if (!running) continue;
      await this.launchClaimed(
        running,
        {},
        { [nodeId]: "reject" },
        [nodeId],
        ...args
      );
      return;
    }
  }

  /**
   * @description Announce a stored partial approval of a gate
   * @summary Publishes `workflow/gate` again with the names of who already
   * approved and how many are needed, and notifies the run state.
   * @param {WorkflowRun} run - the stored run row.
   * @param {string} nodeId - the gate block id.
   * @param {WorkflowGateState} gateState - the stored gate state.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves once published.
   */
  private async publishGateSnapshot(
    run: WorkflowRun,
    nodeId: string,
    gateState: WorkflowGateState,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const bus = tryService<EventBus>("harness-event-bus");
    const node = (run.document.nodes ?? []).find((entry) => entry.id === nodeId);
    const seq = (await this.maxRunEventSeq(run.id, ...args)) + 1;
    this.publishRunEvent(
      bus,
      this.buildRunEvent(run, seq, WORKFLOW_GATE_EVENT, {
        nodeId,
        options: gateOptionsOf(node),
        approvals: gateState.approvals.map((entry) => ({
          name: entry.name,
          at: entry.at,
        })),
        needed: gateOf(node).approvals,
      }),
      ...args
    );
    this.notifyRunState(run);
  }

  /**
   * @description Serialise resume claims for one run within this process.
   * @summary Chains callers through a per-run promise stored in
   * {@link RESUME_LOCKS} so only one claim critical section per run id runs at a
   * time, then releases the next waiter in `finally`. This is an in-process
   * optimisation only; the cross-process single-winner guarantee comes from the
   * persisted `version` compare-and-swap performed inside the lock.
   * @param {string} runId - the run id to lock.
   * @param {function(): Promise<T>} work - the critical section to run under the lock.
   * @returns {Promise<T>} the result of `work`.
   * @template T
   * @category Workflow
   */
  private async withRunLock<T>(
    runId: string,
    work: () => Promise<T>
  ): Promise<T> {
    const previous = RESUME_LOCKS.get(runId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.catch(() => undefined).then(() => gate);
    RESUME_LOCKS.set(runId, tail);
    await previous.catch(() => undefined);
    try {
      return await work();
    } finally {
      release();
      if (RESUME_LOCKS.get(runId) === tail) RESUME_LOCKS.delete(runId);
    }
  }

  /**
   * @description Fetch a workflow run by id.
   * @param {string} runId - the run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the run view.
   * @category Workflow
   */
  async getRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    return this.runView(await this.runRow(runId, ...args));
  }

  /**
   * @description Read a run as one viewer sees it
   * @summary Like {@link getRun}, with each waiting gate's `mine` computed
   * against the given viewer id (the computer id or a remote device id).
   * @param {string} runId - the run id.
   * @param {string} viewerId - who is asking.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the run view for that viewer.
   */
  async getRunFor(
    runId: string,
    viewerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    return this.runView(await this.runRow(runId, ...args), viewerId);
  }

  /**
   * @description Resolve the document a run of a workflow would execute.
   * @summary Applies the same source rule as {@link run}: a number is that
   * published version, `"published"` the latest published one, and absent the
   * draft. Callers that must inspect what will run use this, never the draft
   * alone.
   * @param {string} id - the workflow id.
   * @param {number|string} [revision] - the version asked for.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowDocument>} the document that would execute.
   * @category Workflow
   */
  async documentForRun(
    id: string,
    revision?: number | "published",
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowDocument> {
    const workflow = await this.row(id, ...args);
    return (await this.sourceOf(id, workflow, revision, ...args)).document;
  }

  /**
   * @description Whether the document stored on a run has a `command` block with a command text
   * @summary `resume` executes the document stored on the run, not the current
   * draft of its workflow.
   * @param {string} runId - the run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<boolean>} true when the stored document has a command block with a command text.
   * @category Workflow
   */
  async runHasCommandBlock(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const run = await this.runRow(runId, ...args);
    return hasCommandBlock(run.document);
  }

  /**
   * @description Whether the document stored on a run has an `agent` block.
   * @summary `resume` executes the document stored on the run, not the current
   * draft of its workflow.
   * @param {string} runId - the run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<boolean>} true when the stored document has an `agent` block.
   * @category Workflow
   */
  async runHasAgentBlock(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const run = await this.runRow(runId, ...args);
    return (run.document?.nodes ?? []).some((node) => node.kind === "agent");
  }

  /**
   * @description List runs of a workflow, newest first.
   * @param {string} workflowId - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView[]>} the workflow's runs.
   * @category Workflow
   */
  async listRuns(
    workflowId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView[]> {
    await this.row(workflowId, ...args);
    const rows = (await this.runs().select().execute(...args)) as WorkflowRun[];
    return rows
      .filter((row) => row.workflowId === workflowId)
      .sort((left, right) => right.startedAt - left.startedAt)
      .map((row) => this.runView(row));
  }

  /**
   * @description List one page of a workflow's runs, newest first.
   * @summary Reads by the store: the workflow's rows ordered by `startedAt`
   * descending then `id` ascending. `page` runs from 1 and `limit` from 1 to
   * 100 (25 when absent); a page after the last answers no runs with the
   * whole total.
   * @param {string} workflowId - the workflow id.
   * @param {object} [query] - the page and rows of a page.
   * @param {string} [viewerId] - who asks; each waiting gate's `mine` is computed against it, the computer id when absent.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunPage>} the runs of the page and the total.
   * @throws {WorkflowNotFoundError} when no workflow has that id.
   * @throws {HarnessError} `400` when `page` or `limit` is outside its range.
   * @category Workflow
   */
  async listRunsPage(
    workflowId: string,
    query: { page?: unknown; limit?: unknown } = {},
    viewerId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunPage> {
    await this.row(workflowId, ...args);
    const page = pageNumber(query.page, "page", Number.MAX_SAFE_INTEGER, 1);
    const limit = pageNumber(query.limit, "limit", RUN_PAGE_MAX, RUN_PAGE_LIMIT);
    const pager = await this.runRows()
      .select()
      .where(Condition.attr<WorkflowRun>("workflowId").eq(workflowId))
      .orderBy("startedAt", OrderDirection.DSC)
      // Two runs of the same moment keep one order, or a page could repeat a row.
      .thenBy("id", OrderDirection.ASC)
      .paginate(limit, ...args);
    let rows: WorkflowRun[] = [];
    try {
      rows = (await pager.page(page, ...args)) as WorkflowRun[];
    } catch (error: unknown) {
      if (!(error instanceof PagingError)) throw error;
    }
    return {
      runs: rows.map((row) => this.runView(row, viewerId)),
      total: pager.count ?? 0,
    };
  }

  /**
   * @description Usual cost, tokens and price of each block of a workflow
   * @summary Reads the last 20 runs that ended `succeeded` and, for each block
   * that called a model in at least 3 of them, averages its `costByBlock` cost
   * and its input plus output tokens. `cost` is absent when a price was not
   * known or the runs used two currencies; `price` comes from the newest cost
   * row of the block when that row carries a `priceSnapshot`.
   * @param {string} id - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowAverages>} the averages by block id.
   * @throws {WorkflowNotFoundError} when no workflow has that id.
   * @category Workflow
   */
  async averages(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowAverages> {
    await this.row(id, ...args);
    const rows = ((await this.runs().select().execute(...args)) as WorkflowRun[])
      .filter((row) => row.workflowId === id)
      .sort(
        (left, right) =>
          (right.startedAt ?? 0) - (left.startedAt ?? 0) ||
          String(left.id ?? "").localeCompare(String(right.id ?? ""))
      );
    const succeeded = rows
      .filter((row) => row.status === "succeeded")
      .slice(0, 20);
    const runIds = new Set(succeeded.map((row) => row.id));
    const byBlock = new Map<string, { costs: WorkflowBlockCost[]; tokens: number }>();
    for (const run of succeeded) {
      for (const [blockId, cost] of Object.entries(run.costByBlock ?? {})) {
        if (!cost || !(cost.calls > 0)) continue;
        const entry = byBlock.get(blockId) ?? { costs: [], tokens: 0 };
        entry.costs.push(cost);
        entry.tokens += (cost.inputTokens ?? 0) + (cost.outputTokens ?? 0);
        byBlock.set(blockId, entry);
      }
    }
    let costRows: Array<
      WorkflowCostRowLike & {
        id?: string;
        runId?: string;
        blockId?: string;
        createdAt?: number;
        priceSnapshot?: Record<string, unknown>;
      }
    > = [];
    const costService = tryService<WorkflowCostAveragesLike>("harness-cost");
    if (costService) {
      try {
        costRows =
          typeof costService.all === "function"
            ? [...(await costService.all(...args))]
            : (costService.rows?.() ?? []);
      } catch {
        costRows = costService.rows?.() ?? [];
      }
    }
    const result: WorkflowAverages = {};
    for (const [blockId, entry] of byBlock) {
      const runs = entry.costs.length;
      if (runs < 3) continue;
      const currencies = new Set(
        entry.costs.map((cost) => cost.currency || "USD")
      );
      const allKnown = entry.costs.every((cost) => cost.priceKnown !== false);
      const average: WorkflowBlockAverage = {
        runs,
        tokens: Math.round(entry.tokens / runs),
      };
      if (allKnown && currencies.size === 1) {
        const amount =
          entry.costs.reduce((total, cost) => total + (cost.totalCost ?? 0), 0) /
          runs;
        average.cost = { amount, currency: [...currencies][0] };
      }
      const newest = costRows
        .filter(
          (row) =>
            row.blockId === blockId &&
            row.runId !== undefined &&
            runIds.has(row.runId)
        )
        .sort(
          (left, right) =>
            (right.createdAt ?? 0) - (left.createdAt ?? 0) ||
            String(right.id ?? "").localeCompare(String(left.id ?? ""))
        )[0];
      const snapshot = newest?.priceSnapshot;
      if (
        snapshot &&
        typeof snapshot["inputPerMillion"] === "number" &&
        typeof snapshot["currency"] === "string"
      ) {
        average.price = {
          inputPerMillion: snapshot["inputPerMillion"],
          currency: snapshot["currency"],
        };
      }
      result[blockId] = average;
    }
    return result;
  }

  /**
   * @description Make a published version the draft of a workflow.
   * @summary Copies the document of the named version onto the workflow row
   * and changes `updatedAt`; the published fields (`revision`,
   * `publishedRevision`, `contentHash`, `publishedAt`) stay as they are.
   * @param {string} id - the workflow id.
   * @param {number} revision - the published revision to restore.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowView>} the workflow with that version as its draft.
   * @throws {WorkflowVersionNotFoundError} when that version does not exist.
   * @category Workflow
   */
  async restore(
    id: string,
    revision: number,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowView> {
    const current = await this.row(id, ...args);
    const version = await this.getVersion(id, revision, ...args);
    const next = new Workflow({
      ...current,
      document: normalizeDocument(version.document),
      updatedAt: Date.now(),
    });
    return this.view(await this.workflows().update(next, ...args));
  }

  /**
   * @description End the runs left `running` by a server that stopped.
   * @summary Reaps every `running` row that has an `owner`, is not live in
   * this service and whose owner is proven `dead`: it stores `failed` with
   * "The server stopped while it ran" through the version compare-and-swap,
   * then emits one `workflow/run-end` and tells `onRunState` once. A run of an
   * alive or unknown owner, and a row with no owner, stays as it is.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<number>} how many runs were ended.
   * @category Workflow
   */
  async recover(...args: MaybeContextualArg<any>): Promise<number> {
    const rows = (await this.runs().select().execute(...args)) as WorkflowRun[];
    let ended = 0;
    for (const row of rows) {
      if (row.status !== "running" || this.activeRuns.has(row.id)) continue;
      const owner = parseLockOwner(JSON.stringify(row.owner ?? null));
      if (!owner) continue;
      if ((await ownerState(owner)) !== "dead") continue;
      const expectedVersion = normalizeVersion(row.version);
      const now = Date.now();
      const failed = new WorkflowRun({
        ...row,
        status: "failed",
        error: "The server stopped while it ran",
        owner: undefined,
        version: expectedVersion + 1,
        updatedAt: now,
        finishedAt: now,
      });
      let persisted: WorkflowRun;
      try {
        persisted = await updateIfVersion(
          this.runs(),
          failed,
          expectedVersion,
          ...args
        );
      } catch (error) {
        if (isVersionConflict(error)) continue;
        throw error;
      }
      const bus = tryService<EventBus>("harness-event-bus");
      const seq = (await this.maxRunEventSeq(row.id, ...args)) + 1;
      this.publishRunEvent(
        bus,
        this.buildRunEvent(persisted, seq, WORKFLOW_RUN_END_EVENT, {
          status: "failed",
          error: failed.error,
        }),
        ...args
      );
      this.notifyRunState(persisted);
      await this.flushRunEvents(row.id);
      ended += 1;
    }
    return ended;
  }

  /**
   * @description List the persisted lifecycle events of a run.
   * @summary Returns the append-only event log ordered by ascending `seq`,
   * optionally only events after a cursor. This is the replay source for
   * {@link WorkflowService.streamRun} and the run-history view.
   * @param {string} runId - the run id.
   * @param {number} [after] - exclusive lower bound; omitted/`-1` returns all.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunEventView[]>} the ordered events.
   * @throws {WorkflowRunNotFoundError} when no run has that id.
   * @category Workflow
   */
  async listRunEvents(
    runId: string,
    after?: number,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunEventView[]> {
    const key = optionalText(runId, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    await this.runRow(key, ...args);
    const lower =
      typeof after === "number" && Number.isFinite(after) ? after : -1;
    return this.collectRunEvents(key, lower, ...args);
  }

  /**
   * @description Read a run's events from durable storage and memory after a cursor.
   * @summary Merges the persisted rows with the bounded in-process history keyed
   * by `seq`, so a row and its still-buffered live copy are de-duplicated, then
   * returns ascending `seq` strictly greater than `lower`.
   * @param {string} runId - the run id.
   * @param {number} lower - exclusive lower-bound sequence.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunEventView[]>} the ordered events.
   */
  private async collectRunEvents(
    runId: string,
    lower: number,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunEventView[]> {
    const rows = (await this.runEvents().select().execute(
      ...args
    )) as WorkflowRunEvent[];
    const bySeq = new Map<number, WorkflowRunEventView>();
    for (const row of rows) {
      if (row.runId !== runId || row.seq <= lower) continue;
      bySeq.set(row.seq, this.runEventView(row));
    }
    for (const event of this.eventHistory.get(runId) ?? []) {
      if (event.seq <= lower || bySeq.has(event.seq)) continue;
      bySeq.set(event.seq, event);
    }
    return [...bySeq.values()].sort((left, right) => left.seq - right.seq);
  }

  /**
   * @description Follow the live events of a workflow run from now on
   * @summary Emits each live `workflow/*` event of the run as it happens, without replaying the
   * past. {@link WorkflowService.streamRun} composes the replay with it, and the updates source
   * of the server follows a run through it.
   * @param {string} runId - the run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Observable<WorkflowRunEventView>} the live events of the run.
   * @throws {WorkflowRunNotFoundError} when the run id is empty.
   * @category Workflow
   */
  liveRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Observable<WorkflowRunEventView> {
    const key = optionalText(runId, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    return new Observable<WorkflowRunEventView>((subscriber) => {
      const bus = tryService<EventBus>("harness-event-bus");
      if (!bus) return;
      return bus
        .observable<Record<string, any>>(WORKFLOW_RUN_CHANNEL, ...args)
        .subscribe({
          next: (frame) => {
            const event = runEventFromLive(frame);
            if (!event || event.runId !== key) return;
            subscriber.next(event);
          },
          error: (error: unknown) => subscriber.error(error),
        });
    });
  }

  /**
   * @description Stream a run's lifecycle events live, replaying history first.
   * @summary Subscribes to the live run through {@link WorkflowService.liveRun}
   * first and buffers live frames while replaying the persisted event log after
   * `after`, then flushes the buffer with a sequence-based dedupe. A client that
   * returns with a cursor therefore resumes without loss or duplication. The
   * stream completes on a terminal `workflow/run-end`; a paused `awaiting_human`
   * run keeps the stream open so a later resume continues on the same
   * subscription.
   * @param {string} runId - the run id.
   * @param {number} [after] - exclusive lower bound; omitted/`-1` replays all.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Observable<WorkflowRunEventView>} the event stream.
   * @throws {WorkflowRunNotFoundError} when no run has that id.
   * @category Workflow
   */
  streamRun(
    runId: string,
    after?: number,
    ...args: MaybeContextualArg<any>
  ): Observable<WorkflowRunEventView> {
    const key = optionalText(runId, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    const lower =
      typeof after === "number" && Number.isFinite(after) ? after : -1;
    return new Observable<WorkflowRunEventView>((subscriber) => {
      const seen = new Set<number>();
      const buffered: WorkflowRunEventView[] = [];
      let replaying = true;
      let completed = false;
      let closed = false;

      const finish = (): void => {
        if (completed) return;
        completed = true;
        subscriber.complete();
      };

      const send = (event: WorkflowRunEventView): void => {
        if (closed || completed) return;
        if (event.seq <= lower || seen.has(event.seq)) return;
        seen.add(event.seq);
        subscriber.next(event);
        if (
          event.type === WORKFLOW_RUN_END_EVENT &&
          event.status !== undefined &&
          TERMINAL_STATUSES.has(event.status as WorkflowRunStatus)
        ) {
          finish();
        }
      };

      const live = this.liveRun(key, ...args).subscribe({
        next: (event) => {
          if (replaying) {
            buffered.push(event);
            return;
          }
          send(event);
        },
        error: (error: unknown) => subscriber.error(error),
      });

      void this.collectRunEvents(key, lower, ...args)
        .then(async (events) => {
          if (closed) return;
          for (const event of events) {
            send(event);
            if (completed) break;
          }
          replaying = false;
          if (completed) return;
          for (const event of buffered
            .slice()
            .sort((left, right) => left.seq - right.seq)) {
            send(event);
          }
          buffered.length = 0;
          if (completed) return;
          try {
            const row = await this.runRow(key, ...args);
            if (closed) return;
            if (TERMINAL_STATUSES.has(row.status)) finish();
          } catch {
            void 0;
          }
        })
        .catch((error: unknown) => subscriber.error(error));

      return () => {
        closed = true;
        live.unsubscribe();
      };
    });
  }

  /**
   * @description Wait for a live workflow run to finish its execution and answer
   * its current view.
   * @summary A live run resolves when its execution ends or pauses at a human
   * gate; a run that is not live in this process answers its persisted view.
   * @param {string} runId - the workflow run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the run view after execution.
   * @throws {WorkflowRunNotFoundError} when no run has that id.
   * @category Workflow
   */
  async waitForRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const key = optionalText(runId, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    const active = this.activeRuns.get(key);
    if (active) await active.done;
    return this.getRun(key, ...args);
  }

  /**
   * @description Listen to every new published version of a workflow
   * @summary Calls `listener` after the write, with the workflow id and whether
   * a limited remote device published it. The call is wrapped so a listener
   * that throws never breaks the publish.
   * @param {function(string, { limited: boolean }): void} listener - called after each publish.
   * @returns {function(): void} stops listening.
   * @category Workflow
   */
  onPublished(listener: (id: string, by: { limited: boolean }) => void): () => void {
    this.publishedListeners.add(listener);
    return () => {
      this.publishedListeners.delete(listener);
    };
  }

  /**
   * @description Listen to every removed workflow
   * @summary Calls `listener` after the workflow row is gone and its runs
   * still going were cancelled. The call is wrapped so a listener that throws
   * never breaks the removal.
   * @param {function(string): void} listener - called with the workflow id.
   * @returns {function(): void} stops listening.
   * @category Workflow
   */
  onRemoved(listener: (id: string) => void): () => void {
    this.removedListeners.add(listener);
    return () => {
      this.removedListeners.delete(listener);
    };
  }

  private notifyPublished(id: string, by: { limited: boolean }): void {
    for (const listener of [...this.publishedListeners]) {
      try {
        listener(id, by);
      } catch {
        // A listener never breaks a publish.
      }
    }
  }

  private notifyRemoved(id: string): void {
    for (const listener of [...this.removedListeners]) {
      try {
        listener(id);
      } catch {
        // A listener never breaks a removal.
      }
    }
  }

  /**
   * @description What starting a document of a workflow asks of a person
   * @summary The list accepted when a trigger is turned on: `command` when
   * the document has a command block, and `<agent id>:<mode>` of each agent
   * whose mode is wider than the default, in document order. An empty list
   * asks nothing.
   * @param {string} id - the workflow id.
   * @param {number|string} [revision] - the published version checked, or `"published"` for the latest one; absent checks the draft.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<string[]>} what the document needs a person to accept now.
   * @throws {WorkflowValidationError} when the workflow document is invalid.
   * @throws {WorkflowRunError} when `"published"` is asked and nothing is published.
   * @category Workflow
   */
  async startNeeds(
    id: string,
    revision?: number | "published",
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const workflow = await this.row(id, ...args);
    const source = await this.sourceOf(id, workflow, revision, ...args);
    const validation = validateWorkflowDocument(source.document);
    if (!validation.valid) {
      throw new WorkflowValidationError(
        `Workflow "${id}" is invalid and cannot run`,
        validation.issues
      );
    }
    const needs: string[] = [];
    if ((source.document.nodes ?? []).some((node) => node.kind === "command")) {
      needs.push("command");
    }
    const agents = await this.agentsOfDocument(
      source.document,
      undefined,
      ...args
    ).catch((error: unknown) => {
      if (error instanceof HarnessError && error.code === 404) return undefined;
      throw error;
    });
    const presets = Service.get<PermissionPresetService>("harness-permissions");
    for (const [agentId, agent] of Object.entries(agents ?? {})) {
      const mode = agent.approvalMode;
      if (!mode) continue;
      if (presets.widerThanDefault(PERMISSION_MODE_PRESETS[mode])) {
        needs.push(`${agentId}:${mode}`);
      }
    }
    return needs;
  }

  /**
   * @description Follow the state of a run as it moves
   * @summary Calls `listener` with the run view and the task id stored in
   * `state.variables.taskId` (when it is a text) after each state write: the
   * gate, the answer to it, a pause and the end. The call is wrapped so a
   * listener that throws never breaks a run. The statuses given are `running`
   * (only from `resume`), `awaiting_human`, `paused`, `succeeded`, `failed`,
   * `blocked` and `cancelled`.
   * @param {function(WorkflowRunView, string=): void} listener - the callback to call on each state.
   * @returns {function(): void} stops listening.
   * @category Workflow
   */
  onRunState(
    listener: (run: WorkflowRunView, taskId?: string) => void
  ): () => void {
    this.runStateListeners.add(listener);
    return () => {
      this.runStateListeners.delete(listener);
    };
  }

  /**
   * @description Whether a run is still live in this process
   * @param {string} runId - the run id.
   * @returns {boolean} `true` while the run has an active execution handle.
   * @category Workflow
   */
  isActive(runId: string): boolean {
    return this.activeRuns.has(runId);
  }

  private notifyRunState(row: WorkflowRun): void {
    if (!this.runStateListeners.size) return;
    const view = this.runView(row);
    const taskId =
      typeof row.state?.variables?.taskId === "string"
        ? row.state.variables.taskId
        : undefined;
    for (const listener of [...this.runStateListeners]) {
      try {
        listener(view, taskId);
      } catch {
        // A listener never breaks a run.
      }
    }
  }

  /**
   * @description Ask a live run to stop before its next block
   * @summary A run that is live here takes the flag and answers its view now
   * with `pausing: true`; the block at work finishes first and the row is stored
   * `paused` with its owner cleared and one `workflow/run-end` event. A run that
   * is not live here, or whose stored row is no longer `running`, is refused
   * with `409`: a paused run goes on through `resume`, and a run that ended
   * before it stopped is just ended.
   * @param {string} runId - the run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the run as it is now, with `pausing: true`.
   * @throws {WorkflowRunNotFoundError} when no run has that id.
   * @throws {WorkflowRunError} (409) when the run is not going.
   * @category Workflow
   */
  async pauseRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const key = optionalText(runId, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    const active = this.activeRuns.get(key);
    if (!active) {
      await this.runRow(key, ...args);
      throw new WorkflowRunError("This run is not going");
    }
    const row = await this.runRow(key, ...args);
    if (row.status !== "running" || this.activeRuns.get(key) !== active) {
      throw new WorkflowRunError("This run is not going");
    }
    active.pausing = true;
    return this.runView(row);
  }

  /**
   * @description Cancel a workflow run and drive it to a terminal `cancelled`.
   * @summary A live run is aborted cooperatively (the signal is passed into the
   * executor and its LLM calls) and the call waits briefly for the execution to
   * persist its terminal state before forcing it if the provider ignored the
   * abort. A run that is not live is cancelled through the persisted
   * compare-and-swap under the per-run lock, so cancel races with resume
   * deterministically. Cancelling an already-terminal run is idempotent and
   * reports the existing status.
   * @param {string} runId - the run id.
   * @param {string} [reason] - optional human-readable cancellation reason.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunCancelResult>} the resulting state.
   * @throws {WorkflowRunNotFoundError} when no run has that id.
   * @category Workflow
   */
  async cancelRun(
    runId: string,
    reason?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunCancelResult> {
    const key = optionalText(runId, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    const detail =
      optionalText(reason, "reason", 500) ?? "Cancelled by the control surface";
    const active = this.activeRuns.get(key);
    if (active) {
      active.cancelled = true;
      active.reason = detail;
      if (!active.controller.signal.aborted) {
        active.controller.abort(detail);
      }
      await Promise.race([active.done, delay(CANCEL_JOIN_TIMEOUT_MS)]);
      const current = await this.runRow(key, ...args).catch(() => undefined);
      if (current && !TERMINAL_STATUSES.has(current.status)) {
        await this.forceCancelRun(current, detail, ...args);
      }
      return { runId: key, cancelled: true, status: "cancelled" };
    }

    const observed = await this.runRow(key, ...args);
    if (TERMINAL_STATUSES.has(observed.status)) {
      return {
        runId: key,
        cancelled: observed.status === "cancelled",
        status: observed.status,
      };
    }
    await this.withRunLock(key, async () => {
      const current = await this.runRow(key, ...args);
      if (TERMINAL_STATUSES.has(current.status)) return;
      await this.forceCancelRun(current, detail, ...args);
    });
    const settled = await this.runRow(key, ...args);
    return {
      runId: key,
      cancelled: settled.status === "cancelled",
      status: settled.status,
    };
  }

  /**
   * @description Register a live run's abort controller and completion promise.
   * @summary Only live runs are tracked; {@link WorkflowService.cancelRun} uses
   * the handle to abort the executor cooperatively and await its terminal write.
   * @param {string} runId - the run id.
   * @returns {ActiveWorkflowRun} the in-process execution handle.
   */
  private beginRun(runId: string): ActiveWorkflowRun {
    const controller = new AbortController();
    let resolveDone!: () => void;
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const active: ActiveWorkflowRun = {
      controller,
      cancelled: false,
      done,
      resolveDone,
      gates: [],
      gateOptions: {},
      gateWaiters: new Map(),
      partialWaiters: [],
    };
    this.activeRuns.set(runId, active);
    return active;
  }

  /**
   * @description Release a live run's execution handle.
   * @summary Resolves the handle's completion promise and unregisters it when it
   * is still the current handle for the run.
   * @param {string} runId - the run id.
   * @param {ActiveWorkflowRun} active - the handle to release.
   */
  private endRun(runId: string, active: ActiveWorkflowRun): void {
    active.resolveDone();
    if (this.activeRuns.get(runId) === active) this.activeRuns.delete(runId);
  }

  /**
   * @description Highest persisted or in-memory sequence recorded for a run.
   * @summary Allocates the next monotonic `seq` by scanning the durable rows and
   * the bounded in-process history, returning `-1` when the run has no events.
   * @param {string} runId - the run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<number>} the highest sequence, or `-1` when empty.
   */
  private async maxRunEventSeq(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    const rows = (await this.runEvents().select().execute(
      ...args
    )) as WorkflowRunEvent[];
    let max = rows
      .filter((row) => row.runId === runId)
      .reduce((current, row) => (row.seq > current ? row.seq : current), -1);
    for (const event of this.eventHistory.get(runId) ?? []) {
      if (event.seq > max) max = event.seq;
    }
    return max;
  }

  /**
   * @description Build a durable run-event view at the given sequence.
   * @summary Lifts `blockId` (or `nodeId`) and `status` out of the payload into
   * the envelope while preserving the full payload for replay.
   * @param {WorkflowRun} run - the owning run.
   * @param {number} seq - the event sequence.
   * @param {string} type - the `workflow/*` event type.
   * @param {Record<string, any>} payload - event-specific event detail.
   * @returns {WorkflowRunEventView} the event view.
   */
  private buildRunEvent(
    run: WorkflowRun,
    seq: number,
    type: string,
    payload: Record<string, any>
  ): WorkflowRunEventView {
    const blockId =
      typeof payload.blockId === "string"
        ? payload.blockId
        : typeof payload.nodeId === "string"
          ? payload.nodeId
          : undefined;
    const status =
      typeof payload.status === "string" ? payload.status : undefined;
    return {
      runId: run.id,
      workflowId: run.workflowId,
      seq,
      type,
      ...(blockId ? { blockId } : {}),
      ...(status ? { status } : {}),
      payload,
      ts: Date.now(),
    };
  }

  /**
   * @description Publish one event live and append it to durable storage.
   * @summary Records the event in the bounded in-process history (so replay
   * works before the row is flushed), dispatches the flattened payload on
   * `workflow/run` for backward compatibility, then serialises the append per
   * run so persisted writes preserve sequence order.
   * @param {EventBus} [bus] - the live event bus, when available.
   * @param {WorkflowRunEventView} event - the event to publish.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   */
  private publishRunEvent(
    bus: EventBus | undefined,
    event: WorkflowRunEventView,
    ...args: MaybeContextualArg<any>
  ): void {
    const history = this.eventHistory.get(event.runId) ?? [];
    history.push(event);
    if (history.length > WorkflowService.EVENT_HISTORY_LIMIT) {
      history.splice(0, history.length - WorkflowService.EVENT_HISTORY_LIMIT);
    }
    this.eventHistory.set(event.runId, history);
    const flat = { ...event.payload, ...event };
    if (bus) {
      void bus.dispatch(WORKFLOW_RUN_CHANNEL, flat).catch(() => undefined);
    }
    const persist = async (): Promise<void> => {
      await this.runEvents().create(
        new WorkflowRunEvent({
          id: `${event.runId}:${event.seq}`,
          runId: event.runId,
          workflowId: event.workflowId,
          seq: event.seq,
          type: event.type,
          ...(event.blockId ? { blockId: event.blockId } : {}),
          ...(event.status ? { status: event.status } : {}),
          event,
          createdAt: event.ts,
        }),
        ...args
      );
    };
    const previous = this.eventWrites.get(event.runId) ?? Promise.resolve();
    const tail = previous.then(persist).catch(() => undefined);
    this.eventWrites.set(event.runId, tail);
  }

  /**
   * @description Await every queued event write for a run.
   * @summary Drains the per-run write chain added by
   * {@link WorkflowService.publishRunEvent}, following it if new writes were
   * chained while waiting, so a terminal state is durable before the caller
   * returns.
   * @param {string} runId - the run id.
   * @returns {Promise<void>} resolves once the chain is empty.
   */
  private async flushRunEvents(runId: string): Promise<void> {
    for (;;) {
      const pending = this.eventWrites.get(runId);
      if (!pending) return;
      await pending.catch(() => undefined);
      if (this.eventWrites.get(runId) === pending) {
        this.eventWrites.delete(runId);
        return;
      }
    }
  }

  /**
   * @description Persist a terminal `cancelled` state for a run.
   * @summary Uses the adapter version compare-and-swap so a cancel racing a
   * resume resolves deterministically; on a lost race it appends cancel events
   * only when the winning state is already `cancelled`.
   * @param {WorkflowRun} run - the run to cancel.
   * @param {string} reason - the human-readable cancellation reason.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves once the cancellation is persisted.
   */
  private async forceCancelRun(
    run: WorkflowRun,
    reason: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const observedVersion = normalizeVersion(run.version);
    const cancelled = new WorkflowRun({
      ...run,
      status: "cancelled",
      error: reason,
      agents: undefined,
      owner: undefined,
      pendingNodeId: undefined,
      pendingOptions: undefined,
      pendingNodeIds: undefined,
      version: observedVersion + 1,
      updatedAt: Date.now(),
      finishedAt: Date.now(),
    });
    let persisted: WorkflowRun;
    try {
      persisted = await updateIfVersion(
        this.runs(),
        cancelled,
        observedVersion,
        ...args
      );
    } catch (error) {
      if (isVersionConflict(error)) {
        const current = await this.runRow(run.id, ...args);
        if (current.status === "cancelled") {
          await this.appendCancelledEvents(current, reason, ...args);
        }
        return;
      }
      throw error;
    }
    await this.clearGateSchedules(
      run.id,
      this.gateIdsToClear(persisted, run),
      ...args
    );
    await this.appendCancelledEvents(persisted, reason, ...args);
  }

  /**
   * @description Append the terminal cancel/end events for a cancelled run.
   * @summary Allocates the next sequence, emits `workflow/cancel` and a terminal
   * `workflow/run-end`, then awaits their durable flush.
   * @param {WorkflowRun} run - the cancelled run.
   * @param {string} reason - the human-readable cancellation reason.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves once both events are flushed.
   */
  private async appendCancelledEvents(
    run: WorkflowRun,
    reason: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const bus = tryService<EventBus>("harness-event-bus");
    let seq = (await this.maxRunEventSeq(run.id, ...args)) + 1;
    const emit = (type: string, payload: Record<string, any>): void => {
      this.publishRunEvent(bus, this.buildRunEvent(run, seq++, type, payload), ...args);
    };
    emit(WORKFLOW_CANCEL_EVENT, { reason });
    emit(WORKFLOW_RUN_END_EVENT, { status: "cancelled", error: reason });
    this.notifyRunState(run);
    await this.flushRunEvents(run.id);
  }

  /**
   * @description Project a persisted run-event row back to the public view.
   * @summary Prefers the stored `event` copy and re-stamps the row's identity
   * fields; falls back to an empty payload for a row that predates the copy.
   * @param {WorkflowRunEvent} row - the persisted event row.
   * @returns {WorkflowRunEventView} the public event view.
   */
  private runEventView(row: WorkflowRunEvent): WorkflowRunEventView {
    if (row.event && typeof row.event === "object") {
      return {
        ...row.event,
        runId: row.runId,
        workflowId: row.workflowId,
        seq: row.seq,
        type: row.type,
      };
    }
    return {
      runId: row.runId,
      workflowId: row.workflowId,
      seq: row.seq,
      type: row.type,
      ...(row.blockId ? { blockId: row.blockId } : {}),
      ...(row.status ? { status: row.status } : {}),
      payload: {},
      ts: row.createdAt,
    };
  }

  /**
   * @description Append and flush the `workflow/run-start` event for a run.
   * @param {WorkflowRun} run - the run that just started or resumed.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves once the start event is durable.
   */
  private async recordRunStart(
    run: WorkflowRun,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const bus = tryService<EventBus>("harness-event-bus");
    const seq = (await this.maxRunEventSeq(run.id, ...args)) + 1;
    this.publishRunEvent(
      bus,
      this.buildRunEvent(run, seq, WORKFLOW_RUN_START_EVENT, {
        status: run.status,
      }),
      ...args
    );
    await this.flushRunEvents(run.id);
  }

  /**
   * @description Ask the human check of every wide agent of a workflow before a run starts
   * @summary The check {@link run} applies before it creates a run: for each agent of the
   * document whose mode is wider than the default, `approve` is asked once. Task routing
   * calls it before a route stops what the task had, so a refused check changes nothing.
   * @param {string} id - the workflow id.
   * @param {function(): Promise<unknown>} approve - the human check; throws when it fails.
   * @param {number|string} [revision] - the published version checked, or `"published"` for the latest one; absent checks the draft.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves when every agent of the workflow may start.
   * @throws {WorkflowValidationError} when the workflow document is invalid.
   * @throws {WorkflowRunError} when `"published"` is asked and nothing is published.
   */
  async checkApproval(
    id: string,
    approve: () => Promise<unknown>,
    revision?: number | "published",
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const workflow = await this.row(id, ...args);
    const source = await this.sourceOf(id, workflow, revision, ...args);
    const validation = validateWorkflowDocument(source.document);
    if (!validation.valid) {
      throw new WorkflowValidationError(
        `Workflow "${id}" is invalid and cannot run`,
        validation.issues
      );
    }
    const agents = await this.agentsOfDocument(
      source.document,
      undefined,
      ...args
    ).catch((error: unknown) => {
      if (error instanceof HarnessError && error.code === 404) return undefined;
      throw error;
    });
    await this.askAgents(agents, approve);
  }

  /**
   * Asks the human check once for a command and once for each agent of the
   * workflow whose mode is wider than the default; a command and a wide agent
   * together ask once.
   */
  private async askAgents(
    agents: Record<string, WorkflowAgentSelection> | undefined,
    approve: () => Promise<unknown>,
    command = false
  ): Promise<void> {
    let asked = false;
    const approveOnce = async (): Promise<void> => {
      if (asked) return;
      await approve();
      asked = true;
    };
    if (command) await approveOnce();
    const list = Object.values(agents ?? {});
    if (!list.length) return;
    const presets = Service.get<PermissionPresetService>(
      "harness-permissions"
    );
    for (const agent of list) {
      await presets.approveAgentStart(agent.approvalMode, approveOnce);
    }
  }

  /**
   * @description Refuse to start a run whose document names a paused agent
   * @summary Reads every agent of an agent block once; a paused one throws
   * {@link WorkflowRunError} (`409`) with the pause text before anything is
   * written. A run that began before the pause is not touched.
   * @param {WorkflowDocument} document - the document of the run.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when no agent of a block is paused.
   * @throws {WorkflowRunError} when an agent of a block is paused.
   * @private
   */
  private async assertAgentsNotPaused(
    document: WorkflowDocument,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const profiles = tryService<Pick<AgentProfileService, "getStored">>(
      "harness-agent-profiles"
    );
    if (!profiles) return;
    const seen = new Set<string>();
    for (const node of document.nodes ?? []) {
      if (node.kind !== "agent" || !node.agentId || seen.has(node.agentId)) {
        continue;
      }
      seen.add(node.agentId);
      const view = await profiles
        .getStored(node.agentId, ...args)
        .catch((error: unknown) => {
          if (error instanceof HarnessError && error.code === 404) {
            return undefined;
          }
          throw error;
        });
      if (view?.paused) {
        throw new WorkflowRunError(agentPausedText(view.name, view.paused));
      }
    }
  }

  /**
   * @description Refuse to start or resume a run in a stopped project
   * @summary Reads the project of the scope through `ProjectService.stopped`
   * when the scope names a project or a folder; a stopped project throws
   * {@link ProjectPausedError} before anything is written.
   * @param {{ projectId?: string; workspaceId?: string }} scope - project or folder scope.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves when the scope starts work.
   * @throws {ProjectPausedError} when the project is paused or archived.
   * @private
   */
  private async assertProjectNotStopped(
    scope: { projectId?: string; workspaceId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!scope.projectId && !scope.workspaceId) return;
    const projects = tryService<Pick<ProjectService, "stopped">>(
      "harness-projects"
    );
    if (!projects) return;
    const stop = await projects.stopped(scope, ...args);
    if (stop) throw new ProjectPausedError(stop);
  }

  /**
   * @description The workspace agents of a workflow run work in
   * @summary An explicit `workspaceId` wins; otherwise the workspace of the
   * project of the workflow applies when the project has one. A project that
   * does not exist leaves the run without a workspace.
   * @param {Workflow} workflow - the workflow of the run.
   * @param {string} [asked] - workspace id asked by the caller.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<string | undefined>} the workspace id, if any.
   */
  private async workspaceIdFor(
    workflow: Workflow,
    asked: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const explicit = optionalText(asked, "workspaceId", 200);
    if (explicit) return explicit;
    const projectId = optionalText(workflow.projectId, "projectId", 200);
    if (!projectId) return undefined;
    try {
      const projects = Service.get<ProjectService>("harness-projects");
      const project = await projects.get(projectId, ...args);
      return optionalText(project?.workspaceId, "workspaceId", 200);
    } catch (error: unknown) {
      if (error instanceof HarnessError && error.code === 404) return undefined;
      throw error;
    }
  }

  /**
   * @description The folder a command of the run runs in, for the whole run
   * @summary The `worktree.path` of the card of the run (the task named by the
   * variable `taskId`, or `event.card.id` for a run of a trigger) when it has
   * one; else the folder of the workspace of that card; else the folder of the
   * workspace of the project of the workflow. `undefined` when none exists or
   * its folder cannot be resolved.
   * @param {WorkflowRun} run - the run about to execute.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<string | undefined>} the folder, when one is found.
   */
  private async commandFolder(
    run: WorkflowRun,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const variables = (run.state?.variables ?? {}) as Record<string, any>;
    const event = variables["event"];
    const taskId =
      typeof variables["taskId"] === "string" && variables["taskId"].trim()
        ? variables["taskId"]
        : event &&
            typeof event === "object" &&
            event.card &&
            typeof event.card === "object" &&
            typeof event.card.id === "string" &&
            event.card.id.trim()
          ? event.card.id
          : undefined;
    let workspaceId: string | undefined;
    if (taskId) {
      const tasks = tryService<{
        get(
          id: string,
          ...args: MaybeContextualArg<any>[]
        ): Promise<{
          workspaceId?: string;
          worktree?: { path?: string };
        }>;
      }>("harness-tasks");
      try {
        const task = await tasks?.get(taskId, ...args);
        if (task?.worktree?.path) return task.worktree.path;
        if (task?.workspaceId) workspaceId = task.workspaceId;
      } catch {
        // A card that is gone falls through to the project of the workflow.
      }
    }
    if (!workspaceId && run.projectId) {
      const projects = tryService<Pick<ProjectService, "get">>(
        "harness-projects"
      );
      try {
        const project = await projects?.get(run.projectId, ...args);
        if (project?.workspaceId) workspaceId = project.workspaceId;
      } catch {
        workspaceId = undefined;
      }
    }
    if (!workspaceId) return undefined;
    const registry = tryService<{
      requireRoot(id: string): Promise<string>;
    }>("harness-workspace-registry");
    try {
      return await registry?.requireRoot(workspaceId);
    } catch {
      return undefined;
    }
  }

  /**
   * @description What each agent of a document is, for a whole run
   * @summary Asks `AgentProfileService.runtimeForRun` once for each agent, when
   * the run starts, so the agent keeps a revision the run can go on with. The
   * run keeps the answers, so a block after a pause, or after a restart, has
   * the same agent and the same default model as the first one. A block that
   * already ran is not asked for.
   * @param {WorkflowRun} run - the run about to go on.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<Record<string, WorkflowAgentSelection>>} the agents by id.
   * @throws {AgentProfileNotFoundError} when an agent of the document is gone.
   */
  private async agentsOf(
    run: WorkflowRun,
    ...args: MaybeContextualArg<any>
  ): Promise<Record<string, WorkflowAgentSelection>> {
    return this.agentsOfDocument(run.document, run.state?.results, ...args);
  }

  private async agentsOfDocument(
    document: WorkflowDocument,
    results: Record<string, WorkflowBlockResult> | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<Record<string, WorkflowAgentSelection>> {
    const profiles = tryService<Pick<AgentProfileService, "runtimeForRun">>(
      "harness-agent-profiles"
    );
    const agents: Record<string, WorkflowAgentSelection> = {};
    if (!profiles) return agents;
    for (const node of document.nodes ?? []) {
      if (node.kind !== "agent" || !node.agentId || agents[node.agentId]) continue;
      if (results?.[node.id]?.status === "succeeded") continue;
      const runtime = await profiles.runtimeForRun(
        node.agentId,
        undefined,
        ...args
      );
      // The workflow executor calls the model itself: the rules of the agent are added here
      // through the one core rule owner. A workflow offers no tools, so the question rule is left out.
      const rulesText =
        tryService<{
          promptFor?: (
            choice?: unknown,
            options?: { askUserOffered?: boolean }
          ) => string;
        }>("harness-agent-rules")?.promptFor?.(runtime.rules, {
          askUserOffered: false,
        }) ?? "";
      const systemPrompt = [runtime.systemPrompt, rulesText]
        .filter((text) => text.trim().length > 0)
        .join("\n\n");
      agents[node.agentId] = {
        id: runtime.agentId,
        persona: runtime.persona,
        provider: runtime.route.provider,
        model: runtime.route.model,
        cheapModel: runtime.reserves[0]?.model,
        fallbackModel: runtime.reserves[1]?.model,
        systemPrompt,
        reserves: runtime.reserves,
        effort: runtime.effort,
        maxTokens: runtime.maxTokens,
        ...(runtime.approvalMode ? { approvalMode: runtime.approvalMode } : {}),
        ...(runtime.revision !== undefined ? { revision: runtime.revision } : {}),
      };
    }
    return agents;
  }

  /** The schedule service of this process, when one is initialized. */
  private scheduleService(): ScheduleService | undefined {
    try {
      return ScheduleService.current();
    } catch {
      return undefined;
    }
  }

  /** Log a gate schedule failure without breaking the run. */
  private async warnGateSchedule(
    error: unknown,
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      const { log } = await this.logCtx(args, "gateSchedule", true);
      log.warn("A workflow gate schedule could not be updated", {
        runId,
        ...(error !== undefined
          ? {
              error:
                error instanceof Error ? error.message : String(error),
            }
          : {}),
      });
    } catch {
      void 0;
    }
  }

  /**
   * @description Keep the due-time schedule rows of a run's waiting gates in step
   * @summary Creates the one-instant row `gate-<runId>-<hash8(nodeId)>` when a
   * gate with `deadlineHours` begins to wait and deletes the row of a gate that
   * no longer waits or whose run ended. Never throws into the run.
   * @param {string} runId - the run id.
   * @param {WorkflowRunState} state - the stored state after the write.
   * @param {WorkflowRunState | undefined} previous - the state before the write.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves once the rows are in step.
   */
  private async syncGateSchedules(
    runId: string,
    state: WorkflowRunState,
    previous: WorkflowRunState | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const schedules = this.scheduleService();
    if (!schedules) return;
    const known = this.gateSchedules.get(runId) ?? new Set<string>();
    const desired = new Map<string, number>();
    for (const [nodeId, gate] of Object.entries(state.gates ?? {})) {
      if (gate.due === undefined) continue;
      if (state.results?.[nodeId]?.status !== "awaiting_human") continue;
      desired.set(nodeId, gate.due);
    }
    try {
      for (const [nodeId, due] of desired) {
        if (known.has(nodeId)) continue;
        const id = gateScheduleId(runId, nodeId);
        try {
          await schedules.get(id, ...args);
          known.add(nodeId);
          continue;
        } catch (error: unknown) {
          if (!isScheduleNotFound(error)) throw error;
        }
        await schedules.create(
          {
            id,
            title: `Gate ${nodeId}`,
            prompt: `Gate ${nodeId}`,
            timing: { kind: "at", at: due },
            target: { kind: "gate", runId, nodeId },
          },
          ...args
        );
        known.add(nodeId);
      }
      const candidates = new Set<string>([
        ...known,
        ...Object.keys(previous?.gates ?? {}),
      ]);
      for (const nodeId of candidates) {
        if (desired.has(nodeId)) continue;
        if (
          !known.has(nodeId) &&
          previous?.gates?.[nodeId]?.due === undefined
        ) {
          continue;
        }
        try {
          await schedules.delete(gateScheduleId(runId, nodeId), ...args);
        } catch (error: unknown) {
          if (!isScheduleNotFound(error)) throw error;
        }
        known.delete(nodeId);
      }
      if (known.size) this.gateSchedules.set(runId, known);
      else this.gateSchedules.delete(runId);
    } catch (error: unknown) {
      await this.warnGateSchedule(error, runId, ...args);
    }
  }

  /**
   * @description Delete every due-time schedule row of a run that ended
   * @param {string} runId - the run id.
   * @param {Iterable<string>} nodeIds - gate block ids the run may have scheduled.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves once the rows are gone.
   */
  private async clearGateSchedules(
    runId: string,
    nodeIds: Iterable<string>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const schedules = this.scheduleService();
    const ids = new Set<string>([
      ...(this.gateSchedules.get(runId) ?? []),
      ...nodeIds,
    ]);
    this.gateSchedules.delete(runId);
    if (!schedules || !ids.size) return;
    try {
      for (const nodeId of ids) {
        try {
          await schedules.delete(gateScheduleId(runId, nodeId), ...args);
        } catch (error: unknown) {
          if (!isScheduleNotFound(error)) throw error;
        }
      }
    } catch (error: unknown) {
      await this.warnGateSchedule(error, runId, ...args);
    }
  }

  /** Gate block ids that a run row may have a schedule row for. */
  private gateNodeIdsOf(run: WorkflowRun): string[] {
    return [
      ...new Set<string>([
        ...Object.keys(run.state?.gates ?? {}),
        ...gateIdsOf(run),
      ]),
    ];
  }

  /** Gate block ids of the stored row and of the row before the write. */
  private gateIdsToClear(persisted: WorkflowRun, previous: WorkflowRun): string[] {
    return [
      ...new Set<string>([
        ...this.gateNodeIdsOf(persisted),
        ...Object.keys(previous.state?.gates ?? {}),
      ]),
    ];
  }

  private async execute(
    run: WorkflowRun,
    request: RunWorkflowRequest,
    overrides: WorkflowRunOverrides,
    approvals: Record<string, string>,
    active: ActiveWorkflowRun | undefined,
    lateGates: string[] = [],
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const llm = overrides.llm ?? (await this.defaultLlm());
    const cost = overrides.cost ?? tryService<WorkflowCostSink>("harness-cost");
    const routing = tryService<WorkflowRoutingLike>("harness-ai-routing");
    const bus = tryService<EventBus>("harness-event-bus");
    let seq = (await this.maxRunEventSeq(run.id, ...args)) + 1;
    let current = run;
    let gateChain: Promise<void> = Promise.resolve();
    const answerListeners = new Set<
      (nodeId: string, decision: string, meta?: WorkflowGateAnswerMeta) => void
    >();
    const documentOrder = new Map(
      (run.document.nodes ?? []).map((node, index) => [node.id, index])
    );
    if (active) {
      active.gates = [];
      active.gateOptions = {};
      active.gateWaiters = new Map();
      active.partialWaiters = [];
      active.answer = (
        nodeId: string,
        decision: string,
        meta?: WorkflowGateAnswerMeta
      ): boolean => {
        if (!active.gates.includes(nodeId)) return false;
        for (const listener of [...answerListeners]) {
          try {
            listener(nodeId, decision, meta);
          } catch {
            void 0;
          }
        }
        return true;
      };
    }
    const emit = (type: string, payload: Record<string, any>): void => {
      if (active) {
        if (type === WORKFLOW_RUN_END_EVENT) {
          for (const resolve of active.gateWaiters.values()) resolve();
          active.gateWaiters.clear();
          for (const waiter of active.partialWaiters) waiter.resolve(undefined);
          active.partialWaiters = [];
        }
        const nodeId =
          typeof payload.nodeId === "string" ? payload.nodeId : undefined;
        if (type === WORKFLOW_GATE_EVENT && nodeId) {
          if (!active.gates.includes(nodeId)) active.gates.push(nodeId);
          active.gates.sort(
            (left, right) =>
              (documentOrder.get(left) ?? 0) -
              (documentOrder.get(right) ?? 0)
          );
          active.gateOptions[nodeId] = Array.isArray(payload.options)
            ? payload.options.map((option: unknown) => String(option))
            : [];
        } else if (type === WORKFLOW_BLOCK_END_EVENT && nodeId) {
          if (active.gates.includes(nodeId)) {
            active.gates = active.gates.filter((id) => id !== nodeId);
            delete active.gateOptions[nodeId];
          }
        }
      }
      this.publishRunEvent(
        bus,
        this.buildRunEvent(run, seq++, type, payload),
        ...args
      );
    };

    let execution: WorkflowExecutionResult;
    try {
      if (!overrides.resolveAgent) {
        run.agents ??= await this.agentsOf(run, ...args);
      }
      const agentic =
        overrides.llm || overrides.resolveAgent
          ? undefined
          : tryService<AgenticRunsLike>("harness-agentic-runs");
      let workflowName: string | undefined;
      const countedCosts = new Set<string>();
      const runAgent: WorkflowExecutorOptions["runAgent"] = agentic
        ? async (blockRequest) => {
            const agentId = optionalText(blockRequest.agent.id, "agentId", 200);
            if (!agentId) {
              throw new WorkflowRunError("The agent block has no agent");
            }
            workflowName ??= (await this.row(run.workflowId, ...args)).name;
            const node = (run.document.nodes ?? []).find(
              (entry) => entry.id === blockRequest.blockId
            );
            const label = `${workflowName}: ${node?.label ?? blockRequest.blockId}`;
            let conversation: string | undefined;
            let textSent = false;
            const disposeEvents = bus?.register<SessionEvent>(
              SESSION_EVENT_CHANNEL,
              "emit",
              (event) => {
                if (!event) return;
                if (
                  !conversation &&
                  event.type === AGENTIC_RUN_START_EVENT &&
                  event.payload?.block?.runId === run.id &&
                  event.payload?.block?.blockId === blockRequest.blockId
                ) {
                  conversation = event.sessionId;
                  return;
                }
                if (!conversation || event.sessionId !== conversation) return;
                if (event.type !== LLM_FALLBACK_EVENT_TYPE || !textSent) return;
                textSent = false;
                emit(WORKFLOW_CHUNK_EVENT, {
                  nodeId: blockRequest.blockId,
                  text: "",
                  restart: true,
                });
              }
            );
            const onChunk: LlmChunkHandler = (chunk) => {
              if (chunk.type === "text-delta" && chunk.text) textSent = true;
              return blockRequest.onChunk(chunk);
            };
            try {
              const started = await agentic.start(
                {
                  rootAgentId: agentId,
                  prompt: blockRequest.prompt,
                  label,
                  ...(run.workspaceId ? { workspaceId: run.workspaceId } : {}),
                  ...(run.projectId ? { projectId: run.projectId } : {}),
                  block: {
                    runId: run.id,
                    blockId: blockRequest.blockId,
                    ...(node?.config?.makesCards === true
                      ? {
                          makesCards: {
                            workflowId: run.workflowId,
                            name: workflowName,
                            ...(run.projectId
                              ? { projectId: run.projectId }
                              : {}),
                            ...(run.workspaceId
                              ? { workspaceId: run.workspaceId }
                              : {}),
                          },
                        }
                      : {}),
                  },
                  ...(typeof blockRequest.agent.revision === "number"
                    ? { agentRevision: blockRequest.agent.revision }
                    : {}),
                  ...(blockRequest.agent.provider && blockRequest.agent.model
                    ? {
                        route: {
                          provider: blockRequest.agent.provider,
                          model: blockRequest.agent.model,
                        },
                      }
                    : {}),
                  ...(blockRequest.signal
                    ? { signal: blockRequest.signal }
                    : {}),
                  ...(blockRequest.maxOutputTokens !== undefined
                    ? {
                        budget: {
                          maxOutputTokensPerCall: blockRequest.maxOutputTokens,
                        },
                      }
                    : {}),
                  onChunk,
                  ...(run.approved
                    ? {}
                    : {
                        approve: async () => {
                          throw new WorkflowRunError(
                            "This agent has a wider mode: start the workflow yourself"
                          );
                        },
                      }),
                  wait: true,
                },
                ...args
              );
              if (started.status === "error") {
                throw new WorkflowRunError(started.error ?? "The agent failed");
              }
              if (started.status === "cancelled") {
                if (blockRequest.signal?.aborted) {
                  throw new WorkflowRunError("Workflow cancelled");
                }
                throw new WorkflowRunError("The agent was stopped");
              }
              const costRows = tryService<WorkflowCostRowsLike>("harness-cost");
              const costs = (costRows?.rows() ?? []).filter(
                (row) =>
                  row.runId === run.id &&
                  row.blockId === blockRequest.blockId &&
                  !countedCosts.has(row.id)
              );
              for (const row of costs) countedCosts.add(row.id);
              const usage: LlmUsage = {
                inputTokens: started.usage.inputTokens,
                outputTokens: started.usage.outputTokens,
                totalTokens: started.usage.totalTokens,
              };
              return {
                output: started.content ?? "",
                usage,
                costs,
              };
            } finally {
              disposeEvents?.();
            }
          }
        : undefined;
      const commandFolder = hasCommandBlock(run.document)
        ? await this.commandFolder(run, ...args)
        : undefined;
      const runCommand: WorkflowExecutorOptions["runCommand"] = (
        block,
        context
      ) =>
        runCommandBlock(
          { ...(this.subprocess ? { subprocess: this.subprocess } : {}) },
          {
            runId: run.id,
            block,
            ...(commandFolder ? { folder: commandFolder } : {}),
            values: context.variables,
            ...(context.lastOutput !== undefined
              ? { lastOutput: context.lastOutput }
              : {}),
            ...(context.lastData !== undefined
              ? { lastData: context.lastData }
              : {}),
            input: context.input,
            minutes: commandMinutes(block),
            ...(context.signal ? { signal: context.signal } : {}),
          }
        );
      execution = await executeWorkflow(run.document, {
        input: run.input,
        variables: run.state?.variables ?? {},
        prior: run.state,
        approvals,
        ...(lateGates.length ? { lateGates: [...lateGates] } : {}),
        provider: request.provider ?? run.provider,
        model: request.model ?? run.model,
        projectId: run.projectId,
        runId: run.id,
        agentProfileId: run.agentProfileId,
        llm,
        routing,
        cost,
        commands: overrides.commands,
        resolveAgent:
          overrides.resolveAgent ?? ((agentId) => run.agents?.[agentId]),
        runCommand,
        ...(runAgent ? { runAgent } : {}),
        ...(this.callGate
          ? {
              beforeCall: async (call) =>
                this.callGate!({
                  runId: run.id,
                  ...(run.projectId ? { projectId: run.projectId } : {}),
                  ...call,
                }),
            }
          : {}),
        signal: active?.controller.signal,
        ...(active ? { pauseAsked: () => !!active.pausing } : {}),
        ...(active
          ? {
              answers: {
                onAnswer: (
                  listener: (
                    nodeId: string,
                    decision: string,
                    meta?: WorkflowGateAnswerMeta
                  ) => void
                ) => {
                  answerListeners.add(listener);
                  return () => {
                    answerListeners.delete(listener);
                  };
                },
              },
            }
          : {}),
        onGates: (snapshot: WorkflowGateSnapshot) => {
          const write = gateChain.then(async () => {
            const warn = async (error?: unknown): Promise<void> => {
              try {
                const { log } = await this.logCtx(args, "gateSnapshot", true);
                log.warn("A workflow gate snapshot could not be stored", {
                  runId: run.id,
                  ...(error !== undefined
                    ? {
                        error:
                          error instanceof Error ? error.message : String(error),
                      }
                    : {}),
                });
              } catch {
                void 0;
              }
            };
            const build = (base: WorkflowRun): WorkflowRun => {
              const state = snapshot.state;
              const results = state.results ?? {};
              const costByBlock: Record<string, WorkflowBlockCost> = {};
              let totalCost = 0;
              let totalTokens = 0;
              let currency = base.currency ?? "USD";
              for (const result of Object.values(results)) {
                if (!result.cost) continue;
                costByBlock[result.nodeId] = { ...result.cost };
                totalCost += result.cost.totalCost;
                totalTokens +=
                  result.cost.inputTokens + result.cost.outputTokens;
                currency = result.cost.currency || currency;
              }
              return new WorkflowRun({
                ...base,
                status: "running",
                pendingNodeIds: snapshot.pendingNodeIds.length
                  ? snapshot.pendingNodeIds
                  : undefined,
                pendingNodeId: snapshot.pendingNodeId,
                pendingOptions: snapshot.pendingNodeId
                  ? snapshot.pendingOptions
                  : undefined,
                state: {
                  variables: state.variables ?? {},
                  ...(state.lastOutput !== undefined
                    ? { lastOutput: state.lastOutput }
                    : {}),
                  ...(state.gates ? { gates: state.gates } : {}),
                  results,
                  takenEdges: state.takenEdges ?? [],
                },
                blockResults: Object.values(results).map((result) => ({
                  nodeId: result.nodeId,
                  kind: result.kind,
                  status: result.status,
                  output: result.output,
                  branch: result.branch,
                  error: result.error,
                  ...(result.attempts !== undefined
                    ? { attempts: result.attempts }
                    : {}),
                  ...(result.routed ? { routed: true } : {}),
                  ...(result.cards ? { cards: result.cards } : {}),
                })),
                costByBlock,
                totalCost,
                totalTokens,
                currency,
                updatedAt: Date.now(),
              });
            };
            let stored = false;
            let previousState: WorkflowRunState | undefined;
            try {
              const base = current;
              previousState = base.state;
              const persisted = await this.persistRunUpdate(
                base,
                build(base),
                ...args
              );
              if (persisted) {
                current = persisted;
                stored = true;
              }
            } catch (error: unknown) {
              await warn(error);
            }
            if (!stored) await warn();
            if (stored) {
              await this.syncGateSchedules(
                run.id,
                snapshot.state,
                previousState,
                ...args
              );
              if (active) {
                const gates = snapshot.state.gates ?? {};
                for (const waiter of [...active.partialWaiters]) {
                  if (!snapshot.pendingNodeIds.includes(waiter.nodeId)) continue;
                  const gate = gates[waiter.nodeId];
                  if (!gate || !waiter.match(gate)) continue;
                  active.partialWaiters = active.partialWaiters.filter(
                    (entry) => entry !== waiter
                  );
                  waiter.resolve(current);
                }
              }
            }
            if (active) {
              for (const gateId of [...active.gateWaiters.keys()]) {
                if (snapshot.pendingNodeIds.includes(gateId)) continue;
                active.gateWaiters.get(gateId)?.();
                active.gateWaiters.delete(gateId);
              }
            }
          });
          gateChain = write.catch(() => undefined);
          return write;
        },
        emit,
      });
      if (active) {
        active.gates = [];
        active.gateOptions = {};
        active.answer = undefined;
      }
      const cardStore = tryService<TaskService>("harness-tasks");
      if (cardStore) {
        for (const node of run.document.nodes ?? []) {
          if (node.kind !== "agent" || node.config?.makesCards !== true) {
            continue;
          }
          const result = execution.state.results[node.id];
          if (!result) continue;
          const cards = await cardStore.cardsMadeBy(run.id, node.id, ...args);
          if (cards.length) {
            result.cards = cards.map((card) => ({
              id: card.id,
              title: card.title,
            }));
          }
        }
      }
    } catch (error) {
      if (active) {
        active.gates = [];
        active.gateOptions = {};
        active.answer = undefined;
      }
      const message = error instanceof Error ? error.message : String(error);
      const aborted = !!active?.cancelled || !!active?.controller.signal.aborted;
      const status: WorkflowRunStatus = aborted ? "cancelled" : "failed";
      const detail = aborted
        ? active?.reason ?? "Workflow cancelled"
        : message;
      const failed = new WorkflowRun({
        ...current,
        status,
        error: detail,
        pendingNodeId: undefined,
        pendingOptions: undefined,
        pendingNodeIds: undefined,
        agents: undefined,
        owner: undefined,
        updatedAt: Date.now(),
        finishedAt: Date.now(),
      });
      const persisted = await this.persistRunUpdate(current, failed, ...args);
      if (persisted) {
        await this.clearGateSchedules(
          run.id,
          this.gateIdsToClear(persisted, current),
          ...args
        );
        emit(WORKFLOW_RUN_END_EVENT, {
          status,
          error: detail,
        });
        this.notifyRunState(persisted);
      }
      await this.flushRunEvents(run.id);
      throw error instanceof HarnessError ? error : new WorkflowRunError(message);
    }

    const cancelled = !!active?.cancelled;
    const status: WorkflowRunStatus = cancelled ? "cancelled" : execution.status;
    const finished = TERMINAL_STATUSES.has(status);
    const next = new WorkflowRun({
      ...current,
      status,
      output: execution.output,
      pendingNodeId: cancelled ? undefined : execution.pendingNodeId,
      pendingOptions: cancelled ? undefined : execution.pendingOptions,
      pendingNodeIds: cancelled ? undefined : execution.pendingNodeIds,
      error: cancelled
        ? active?.reason ?? execution.error ?? "Workflow cancelled"
        : execution.error,
      state: execution.state,
      // Only a run that goes on needs what its agents were.
      agents: finished ? undefined : run.agents,
      owner: undefined,
      blockResults: Object.values(execution.state.results).map((result) => ({
        nodeId: result.nodeId,
        kind: result.kind,
        status: result.status,
        output: result.output,
        branch: result.branch,
        error: result.error,
        ...(result.attempts !== undefined ? { attempts: result.attempts } : {}),
        ...(result.routed ? { routed: true } : {}),
        ...(result.cards ? { cards: result.cards } : {}),
      })),
      costByBlock: execution.costByBlock,
      totalCost: execution.totalCost,
      totalTokens: execution.totalTokens,
      currency: execution.currency,
      ...(execution.capUnknown || run.capUnknown ? { capUnknown: true } : {}),
      updatedAt: Date.now(),
      ...(finished ? { finishedAt: Date.now() } : {}),
    });
    const persisted = await this.persistRunUpdate(current, next, ...args);
    if (persisted) {
      if (finished || cancelled) {
        await this.clearGateSchedules(
          run.id,
          this.gateIdsToClear(persisted, current),
          ...args
        );
      } else {
        await this.syncGateSchedules(
          run.id,
          persisted.state ?? next.state ?? execution.state,
          current.state,
          ...args
        );
      }
      emit(WORKFLOW_RUN_END_EVENT, {
        status: persisted.status,
        totalCost: persisted.totalCost,
        ...(persisted.error ? { error: persisted.error } : {}),
      });
      this.notifyRunState(persisted);
      await this.flushRunEvents(run.id);
      return this.runView(persisted);
    }
    await this.flushRunEvents(run.id);
    const latest = await this.runRow(run.id, ...args).catch(() => undefined);
    return this.runView(latest ?? next);
  }

  /**
   * @description Persist a terminal or parked write of a workflow run only if its version still matches
   * @summary The protection here is for the defect of `@decaf-ts/core` whose
   * filesystem adapter writes the disk after it released the table lock; remove
   * it when the library writes inside its lock (AD-091 in
   * `workdocs/ai/specs/STATE.md`). Every write of a run goes through the
   * adapter version compare-and-swap, so a late write is dropped instead of
   * replacing a newer version; `undefined` tells the caller that it lost.
   * @param {WorkflowRun} run - the row version the execution observed.
   * @param {WorkflowRun} next - the new state to persist.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRun | undefined>} the persisted row, or `undefined` when the version moved.
   */
  private async persistRunUpdate(
    run: WorkflowRun,
    next: WorkflowRun,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRun | undefined> {
    const expectedVersion = normalizeVersion(run.version);
    next.version = expectedVersion + 1;
    try {
      return await updateIfVersion(
        this.runs(),
        next,
        expectedVersion,
        ...args
      );
    } catch (error) {
      if (isVersionConflict(error)) return undefined;
      throw error;
    }
  }

  private async defaultLlm(): Promise<LlmServiceLike | undefined> {
    const llm = tryService<LlmServiceLike & { ensureReady?: () => Promise<void> }>(
      "harness-llm"
    );
    if (!llm) return undefined;
    try {
      await llm.ensureReady?.();
    } catch {
      return undefined;
    }
    return llm;
  }

  private async row(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Workflow> {
    const key = optionalText(id, "workflowId", 120);
    if (!key) throw new WorkflowNotFoundError("A workflow id is required");
    try {
      return await this.workflows().read(key, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new WorkflowNotFoundError(`Workflow "${key}" was not found`);
      }
      throw error instanceof HarnessError ? error : new WorkflowError(error);
    }
  }

  private async runRow(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRun> {
    const key = optionalText(id, "runId", 120);
    if (!key) throw new WorkflowRunNotFoundError("A run id is required");
    try {
      return await this.runs().read(key, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new WorkflowRunNotFoundError(`Workflow run "${key}" was not found`);
      }
      throw error instanceof HarnessError ? error : new WorkflowError(error);
    }
  }

  private view(row: Workflow): WorkflowView {
    const validation = validateWorkflowDocument(row.document);
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      projectId: row.projectId,
      revision: row.revision ?? 0,
      publishedRevision: row.publishedRevision,
      contentHash: row.contentHash,
      document: row.document,
      mix: validation.mix,
      badge: validation.badge,
      valid: validation.valid,
      issues: validation.issues,
      warnings: validation.warnings,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      publishedAt: row.publishedAt,
    };
  }

  private versionView(row: WorkflowVersion): WorkflowVersionView {
    const validation = validateWorkflowDocument(row.document);
    return {
      id: row.id,
      workflowId: row.workflowId,
      revision: row.revision,
      contentHash: row.contentHash,
      document: row.document,
      mix: validation.mix,
      badge: validation.badge,
      createdAt: row.createdAt,
    };
  }

  private runView(row: WorkflowRun, viewerId?: string): WorkflowRunView {
    const state = row.state ?? { variables: {}, results: {}, takenEdges: [] };
    const gates = this.gateViewsOf(row, viewerId);
    return {
      id: row.id,
      workflowId: row.workflowId,
      workflowRevision: row.workflowRevision,
      status: row.status,
      input: row.input ?? "",
      output: row.output,
      pendingNodeId: row.pendingNodeId,
      pendingOptions: row.pendingOptions,
      ...(row.pendingNodeIds?.length
        ? { pendingNodeIds: [...row.pendingNodeIds] }
        : {}),
      error: row.error,
      results: Object.values(state.results ?? {}) as WorkflowBlockResult[],
      costByBlock: row.costByBlock ?? {},
      totalCost: row.totalCost ?? 0,
      totalTokens: row.totalTokens ?? 0,
      currency: row.currency ?? "USD",
      cause: row.cause ?? { kind: "person" },
      ...(state.variables && Object.keys(state.variables).length
        ? { variables: { ...state.variables } }
        : {}),
      ...(gates.length ? { gates } : {}),
      ...(row.draft ? { draft: true } : {}),
      ...(row.capUnknown ? { capUnknown: true } : {}),
      ...(this.activeRuns.get(row.id)?.pausing ? { pausing: true } : {}),
      startedAt: row.startedAt,
      updatedAt: row.updatedAt,
      finishedAt: row.finishedAt,
    };
  }

  /**
   * @description Gates of a run that wait right now, as a viewer sees them
   * @summary Each waiting gate carries its start, due time when the block has
   * a deadline, whether it is late, the approvals already given and whether the
   * viewer asking approved it (`mine`). A terminal or paused run has none.
   * @param {WorkflowRun} row - the run row.
   * @param {string} [viewerId] - who asks; the computer id when absent.
   * @returns {WorkflowGateView[]} one entry per waiting gate.
   */
  private gateViewsOf(row: WorkflowRun, viewerId?: string): WorkflowGateView[] {
    if (TERMINAL_STATUSES.has(row.status)) return [];
    const waiting = new Set(gateIdsOf(row));
    if (!waiting.size) return [];
    const viewer = viewerId?.trim() || COMPUTER_APPROVER.id;
    const views: WorkflowGateView[] = [];
    for (const nodeId of waiting) {
      const node = (row.document.nodes ?? []).find(
        (entry) => entry.id === nodeId
      );
      if (!node || node.kind !== "human") continue;
      const gate = row.state?.gates?.[nodeId];
      const result = row.state?.results?.[nodeId];
      const since =
        gate?.since ??
        (result as { startedAt?: number } | undefined)?.startedAt ??
        row.startedAt ??
        0;
      const config = gateOf(node);
      const due =
        gate?.due !== undefined
          ? gate.due
          : config.deadlineHours !== undefined
            ? gateDueAt(since, config.deadlineHours)
            : undefined;
      const approvals = (gate?.approvals ?? []).map((entry) => ({
        by: entry.by,
        name: entry.name,
        at: entry.at,
      }));
      views.push({
        nodeId,
        since,
        ...(due !== undefined ? { due } : {}),
        ...(gate?.late ? { late: true } : {}),
        approvals: approvals.map((entry) => ({
          name: entry.name,
          at: entry.at,
        })),
        needed: config.approvals,
        mine: approvals.some((entry) => entry.by === viewer),
      });
    }
    return views;
  }
}

export { validateWorkflowDocument };
export type {
  BlockMix,
  BlockMixBadge,
  WorkflowValidationIssue,
};
