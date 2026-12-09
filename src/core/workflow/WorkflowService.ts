import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import { normalizeVersion, updateIfVersion } from "./resume-cas";
import type { LlmServiceLike } from "../agent/AgentLoopService";
import type { EventBus } from "../events/EventBus";
import { HarnessError } from "../errors";
import {
  WorkflowError,
  WorkflowNotFoundError,
  WorkflowRunError,
  WorkflowRunNotFoundError,
  WorkflowValidationError,
  WorkflowVersionNotFoundError,
} from "./errors";
import { Workflow, WorkflowRun, WorkflowVersion } from "./models";
import {
  executeWorkflow,
  type WorkflowAgentSelection,
  type WorkflowCommandHandler,
  type WorkflowCostSink,
  type WorkflowExecutionResult,
} from "./executor";
import { validateWorkflowDocument } from "./validation";
import type {
  BlockMix,
  BlockMixBadge,
  CreateWorkflowRequest,
  ResumeWorkflowRunRequest,
  RunWorkflowRequest,
  UpdateWorkflowRequest,
  WorkflowBlockResult,
  WorkflowDocument,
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
}

const TERMINAL_STATUSES: ReadonlySet<WorkflowRunStatus> = new Set([
  "succeeded",
  "failed",
  "blocked",
  "cancelled",
]);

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

  constructor() {
    super();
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
   * @param {string} id - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>} resolves when removed.
   * @category Workflow
   */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.row(id, ...args);
    await this.workflows().delete(id, ...args);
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
   * stamps `publishedRevision`/`contentHash` on the workflow.
   * @param {string} id - the workflow id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowVersionView>} the published version.
   * @category Workflow
   */
  async publish(
    id: string,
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
   * update — including the resume claim — observes the same token.
   * @param {string} id - the workflow id.
   * @param {RunWorkflowRequest} [request] - run input, variables, and overrides.
   * @param {WorkflowRunOverrides} [overrides] - collaborator overrides.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the resulting run.
   * @category Workflow
   */
  async run(
    id: string,
    request: RunWorkflowRequest = {},
    overrides: WorkflowRunOverrides = {},
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const workflow = await this.row(id, ...args);
    const validation = validateWorkflowDocument(workflow.document);
    if (!validation.valid) {
      throw new WorkflowValidationError(
        `Workflow "${id}" is invalid and cannot run`,
        validation.issues
      );
    }
    const now = Date.now();
    const row = new WorkflowRun({
      id: randomUUID(),
      workflowId: id,
      workflowRevision: workflow.publishedRevision ?? workflow.revision ?? 0,
      status: "running",
      input: typeof request.input === "string" ? request.input : "",
      document: workflow.document,
      state: {
        variables: { ...(request.variables ?? {}) },
        results: {},
        takenEdges: [],
      },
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
    const created = await this.runs().create(row, ...args);
    return this.execute(created, request, overrides, {}, ...args);
  }

  /**
   * @description Resume a run paused at a human gate with a decision.
   * @summary Enforces single-winner resume semantics. The run is first observed
   * to still be waiting on a specific pending node and `version` — either
   * `awaiting_human` or a `running` run whose lease has expired; a per-run lock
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
   * advances the run; any other decision leaves it `blocked`.
   * @param {string} runId - the run id.
   * @param {ResumeWorkflowRunRequest} request - the gate decision.
   * @param {WorkflowRunOverrides} [overrides] - collaborator overrides.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowRunView>} the updated run.
   * @throws {WorkflowRunNotFoundError} when no run has that id.
   * @throws {WorkflowRunError} when the run is not waiting on a human decision,
   * its lease has not expired, or the claim lost the version compare-and-swap to
   * another resume.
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
    const waiting =
      observed.status === "awaiting_human" || resumeLeaseExpired(observed);
    if (!waiting || !observed.pendingNodeId) {
      throw new WorkflowRunError(
        `Run "${key}" is not waiting on a human decision`
      );
    }
    const observedNodeId = observed.pendingNodeId;
    const observedVersion = normalizeVersion(observed.version);
    return this.withRunLock(key, async () => {
      const run = await this.runRow(key, ...args);
      const nodeId = run.pendingNodeId;
      const reclaimable = resumeLeaseExpired(run);
      if (
        !nodeId ||
        nodeId !== observedNodeId ||
        normalizeVersion(run.version) !== observedVersion ||
        !(run.status === "awaiting_human" || reclaimable)
      ) {
        throw new WorkflowRunError(
          `Run "${key}" was already resumed by another caller`
        );
      }
      const decision = requiredText(request?.decision, "decision", 200);
      const claimedAt = Date.now();
      const claimed = new WorkflowRun({
        ...run,
        status: "running",
        version: observedVersion + 1,
        claimedAt,
        updatedAt: claimedAt,
      });
      let running: WorkflowRun;
      try {
        // The adapter performs the compare-and-swap against authoritative state
        // under its per-table (cross-process, for `fs`) lock: it re-reads the
        // persisted version and rejects the write when it moved, so exactly one
        // caller wins. A rejected claim means another caller already resumed.
        running = await updateIfVersion(
          this.runs(),
          claimed,
          observedVersion,
          ...args
        );
      } catch (error) {
        if (isVersionConflict(error)) {
          throw new WorkflowRunError(
            `Run "${key}" was already resumed by another caller`
          );
        }
        throw error;
      }
      const approvals = { [nodeId]: decision };
      return this.execute(running, {}, overrides, approvals, ...args);
    });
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

  private async execute(
    run: WorkflowRun,
    request: RunWorkflowRequest,
    overrides: WorkflowRunOverrides,
    approvals: Record<string, string>,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRunView> {
    const llm = overrides.llm ?? (await this.defaultLlm());
    const cost = overrides.cost ?? tryService<WorkflowCostSink>("harness-cost");
    const agentService = tryService<{
      resolveAgent?: (id: string) => WorkflowAgentSelection | undefined;
      loadAgentSelection?: (
        id: string
      ) => Promise<WorkflowAgentSelection | undefined>;
    }>("harness-agent-profiles");
    const resolvedAgents = new Map<string, WorkflowAgentSelection>();
    if (!overrides.resolveAgent && agentService?.loadAgentSelection) {
      const agentIds = new Set(
        (run.document.nodes ?? [])
          .filter((node) => node.kind === "agent" && node.agentId)
          .map((node) => node.agentId as string)
      );
      for (const agentId of agentIds) {
        const selection = await agentService.loadAgentSelection(agentId);
        if (selection) resolvedAgents.set(agentId, selection);
      }
    }
    const resolveAgent =
      overrides.resolveAgent ??
      ((agentId: string) =>
        resolvedAgents.get(agentId) ?? agentService?.resolveAgent?.(agentId));
    const bus = tryService<EventBus>("harness-event-bus");
    const emit = (type: string, payload: Record<string, any>): void => {
      if (!bus) return;
      void bus
        .dispatch("workflow/run", {
          type,
          runId: run.id,
          workflowId: run.workflowId,
          ...payload,
        })
        .catch(() => undefined);
    };

    emit("workflow/run-start", { status: run.status });
    let execution: WorkflowExecutionResult;
    try {
      execution = await executeWorkflow(run.document, {
        input: run.input,
        variables: run.state?.variables ?? {},
        prior: run.state,
        approvals,
        provider: request.provider ?? run.provider,
        model: request.model ?? run.model,
        projectId: run.projectId,
        runId: run.id,
        agentProfileId: run.agentProfileId,
        llm,
        cost,
        commands: overrides.commands,
        resolveAgent,
        emit,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const failed = new WorkflowRun({
        ...run,
        status: "failed",
        error: message,
        updatedAt: Date.now(),
        finishedAt: Date.now(),
      });
      await this.runs().update(failed, ...args);
      emit("workflow/run-end", { status: "failed", error: message });
      throw error instanceof HarnessError ? error : new WorkflowRunError(message);
    }

    const finished = TERMINAL_STATUSES.has(execution.status);
    const next = new WorkflowRun({
      ...run,
      status: execution.status,
      output: execution.output,
      pendingNodeId: execution.pendingNodeId,
      pendingOptions: execution.pendingOptions,
      error: execution.error,
      state: execution.state,
      blockResults: Object.values(execution.state.results).map((result) => ({
        nodeId: result.nodeId,
        kind: result.kind,
        status: result.status,
        output: result.output,
        branch: result.branch,
        error: result.error,
      })),
      costByBlock: execution.costByBlock,
      totalCost: execution.totalCost,
      totalTokens: execution.totalTokens,
      currency: execution.currency,
      updatedAt: Date.now(),
      ...(finished ? { finishedAt: Date.now() } : {}),
    });
    await this.runs().update(next, ...args);
    emit("workflow/run-end", {
      status: next.status,
      totalCost: next.totalCost,
    });
    return this.runView(next);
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

  private runView(row: WorkflowRun): WorkflowRunView {
    const state = row.state ?? { variables: {}, results: {}, takenEdges: [] };
    return {
      id: row.id,
      workflowId: row.workflowId,
      workflowRevision: row.workflowRevision,
      status: row.status,
      input: row.input ?? "",
      output: row.output,
      pendingNodeId: row.pendingNodeId,
      pendingOptions: row.pendingOptions,
      error: row.error,
      results: Object.values(state.results ?? {}) as WorkflowBlockResult[],
      costByBlock: row.costByBlock ?? {},
      totalCost: row.totalCost ?? 0,
      totalTokens: row.totalTokens ?? 0,
      currency: row.currency ?? "USD",
      startedAt: row.startedAt,
      updatedAt: row.updatedAt,
      finishedAt: row.finishedAt,
    };
  }
}

export { validateWorkflowDocument };
export type {
  BlockMix,
  BlockMixBadge,
  WorkflowValidationIssue,
};
