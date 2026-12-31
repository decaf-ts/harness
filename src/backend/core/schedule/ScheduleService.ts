import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import { randomUUID } from "node:crypto";
import {
  Adapter,
  DefaultTaskEngineConfig,
  ModelService,
  Repository,
  Service,
  TaskBuilder,
  TaskEventBus,
  TaskHandlerRegistry,
  TaskService,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  asHarnessError,
  HarnessError,
  SessionNotFoundError,
} from "../../../shared/errors";
import { ScheduleError } from "./errors";
import { ScheduleDeliveryHandler, setScheduleDeliveryRunner } from "./handler";
import {
  deliveryId,
  Schedule,
  ScheduleDelivery,
  targetOf,
  timingOf,
} from "./models";
import {
  latestOccurrenceAtOrBefore,
  nextOccurrence,
  normalizeTiming,
} from "./recurrence";
import {
  DEFAULT_SCHEDULE_POLL_INTERVAL_MS,
  DEFAULT_SCHEDULE_ALIAS,
  SCHEDULE_DELIVERY_CLASSIFICATION,
  type CreateScheduleRequest,
  type EditScheduleRequest,
  type ScheduleDeliveryResult,
  type ScheduleDeliveryFailure,
  type ScheduleServiceConfig,
  type ScheduleServiceDependencies,
  type ScheduleServiceSessionLog,
  type ScheduleStatus,
  type ScheduleTarget,
  type ScheduleTickOptions,
  type ScheduleTickResult,
  type ScheduleTiming,
  type ScheduleView,
  type ScheduleWorkflowRunner,
} from "./types";
import { resolvePersistenceRoot } from "../config";
import { asFsStore } from "../persistence/fsStore";
import { SchedulerLease } from "./schedulerLease";

// an owner silent for this long is dead
const MIN_LEASE_STALE_MS = 30_000;

// bounded retries of a delivery that failed before its message was stored
const MAX_DELIVERY_ATTEMPTS = 3;

const DEFAULT_CONFIG = {
  adapter: "fs" as const,
  watch: false,
  autoStart: false,
  pollIntervalMs: DEFAULT_SCHEDULE_POLL_INTERVAL_MS,
  taskPollMsIdle: 50,
  taskPollMsBusy: 25,
};

interface ResolvedScheduleConfig {
  adapter: "fs" | "ram";
  root: string;
  watch: boolean;
  autoStart: boolean;
  pollIntervalMs: number;
  taskPollMsIdle: number;
  taskPollMsBusy: number;
}

class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

function requireText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ScheduleError(
      `${field} must be a non-empty string`,
      "SCHEDULE_INVALID_ARGUMENT"
    );
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new ScheduleError(
      `${field} must be at most ${max} characters`,
      "SCHEDULE_INVALID_ARGUMENT"
    );
  }
  return trimmed;
}

function normalizeTarget(
  target: ScheduleTarget | undefined,
  creatingSessionId?: string
): ScheduleTarget {
  if (target === undefined) {
    return creatingSessionId
      ? { kind: "session", sessionId: creatingSessionId }
      : { kind: "new_once" };
  }
  if (!target || typeof target !== "object" || Array.isArray(target)) {
    throw new ScheduleError(
      "target must be an object with a kind",
      "SCHEDULE_INVALID_TARGET"
    );
  }
  switch (target.kind) {
    case "session": {
      if (
        typeof target.sessionId !== "string" ||
        target.sessionId.trim().length === 0
      ) {
        throw new ScheduleError(
          "a session target requires a non-empty sessionId",
          "SCHEDULE_INVALID_TARGET"
        );
      }
      return { kind: "session", sessionId: target.sessionId.trim() };
    }
    case "new_once":
      return { kind: "new_once" };
    case "new":
      return { kind: "new" };
    case "workflow": {
      if (
        typeof target.workflowId !== "string" ||
        target.workflowId.trim().length === 0
      ) {
        throw new ScheduleError(
          "a workflow target requires a non-empty workflowId",
          "SCHEDULE_INVALID_TARGET"
        );
      }
      return { kind: "workflow", workflowId: target.workflowId.trim() };
    }
    case "gate": {
      if (
        typeof target.runId !== "string" ||
        target.runId.trim().length === 0 ||
        typeof target.nodeId !== "string" ||
        target.nodeId.trim().length === 0
      ) {
        throw new ScheduleError(
          "a gate target requires a non-empty runId and nodeId",
          "SCHEDULE_INVALID_TARGET"
        );
      }
      return {
        kind: "gate",
        runId: target.runId.trim(),
        nodeId: target.nodeId.trim(),
      };
    }
    default:
      throw new ScheduleError(
        `target.kind must be one of session, new_once, new, workflow, gate; received "${String(
          (target as { kind?: unknown }).kind
        )}"`,
        "SCHEDULE_INVALID_TARGET"
      );
  }
}

function timingColumns(
  timing: ScheduleTiming
): Partial<Schedule> & Record<string, unknown> {
  const cleared: Record<string, unknown> = {
    expression: undefined,
    timeZone: undefined,
    timeOfDay: undefined,
    weekdays: [],
    everySeconds: undefined,
    startAt: undefined,
    at: undefined,
  };
  switch (timing.kind) {
    case "at":
      return { ...cleared, at: timing.at };
    case "every":
      return {
        ...cleared,
        everySeconds: timing.everySeconds,
        startAt: timing.startAt,
      };
    case "daily":
      return {
        ...cleared,
        timeOfDay: timing.time,
        timeZone: timing.timeZone,
      };
    case "weekly":
      return {
        ...cleared,
        timeOfDay: timing.time,
        timeZone: timing.timeZone,
        weekdays: [...timing.weekdays],
      };
    case "cron":
      return {
        ...cleared,
        expression: timing.expression,
        timeZone: timing.timeZone,
      };
    default:
      return cleared;
  }
}

function firstRunAt(
  timing: ScheduleTiming,
  now: number
): number | undefined {
  return (
    nextOccurrence(timing, now) ?? latestOccurrenceAtOrBefore(timing, now)
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isArchivedRefusal(error: unknown): boolean {
  return (
    error instanceof ScheduleError && error.reason === "SCHEDULE_TARGET_ARCHIVED"
  );
}

function isNotReady(error: unknown): boolean {
  return error instanceof ScheduleError && error.reason === "SCHEDULE_NOT_READY";
}

function renderScheduledMessage(
  title: string,
  prompt: string,
  occurrenceAt: number,
  timing: ScheduleTiming
): string {
  const zone =
    timing.kind === "daily" ||
    timing.kind === "weekly" ||
    timing.kind === "cron"
      ? ` (${timing.timeZone})`
      : "";
  return [
    "<scheduled_task>",
    `Title: ${JSON.stringify(title)}`,
    `Scheduled occurrence: ${new Date(occurrenceAt).toISOString()}${zone}`,
    "",
    prompt,
    "</scheduled_task>",
  ].join("\n");
}

/**
 * Durable, host-wide schedule domain over the generic `@decaf-ts/core` task
 * engine.
 *
 * CRUD and recurrence evaluation live here; each due occurrence is executed as
 * one `schedule/deliver` core task. {@link completeDelivery} delivers the
 * instruction to the target session exactly once per occurrence: it skips a
 * busy or archived target without holding the worker, re-checks the row and
 * permission boundary through the turn's `inputGuard`, starts the scheduled
 * turn when an agent loop is registered, and acknowledges once its
 * `user/message` is durable. Without an agent loop it only appends that
 * `user/message`. The service keeps only in-process bookkeeping (`inFlight`,
 * bounded failure attempts) because the durable schedule row is the source of
 * truth after a restart.
 */
export class ScheduleService extends Service {
  private static active?: ScheduleService;

  private config: ScheduleServiceConfig = {};
  private deps: ScheduleServiceDependencies = {};
  private nowRef: () => number = Date.now;
  private defaultTimeZone?: string;
  private pollIntervalMs = DEFAULT_SCHEDULE_POLL_INTERVAL_MS;
  private adapter?: Adapter<any, any, any, any>;
  private ownsAdapter = false;
  private schedules?: ModelService<Schedule>;
  private deliveries?: ModelService<ScheduleDelivery>;
  private taskSvc?: TaskService<Adapter<any, any, any, any>>;
  private initializing?: Promise<void>;
  private timer?: ReturnType<typeof setInterval>;
  private lease?: SchedulerLease;
  private disposed = false;
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly inFlight = new Set<string>();
  private readonly attempts = new Map<string, number>();
  private readonly exhausted = new Set<string>();

  constructor() {
    super();
  }

  /** Return the service instance currently bound to the delivery task. */
  static current(): ScheduleService {
    if (!ScheduleService.active) {
      throw new ScheduleError(
        "no active schedule service is bound",
        "SCHEDULE_NOT_READY"
      );
    }
    return ScheduleService.active;
  }

  initialize(
    deps: ScheduleServiceDependencies = {},
    config: ScheduleServiceConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => Promise<void> {
    void args;
    this.disposed = false;
    this.deps = { ...this.deps, ...deps };
    this.config = { ...this.config, ...config };
    this.nowRef = config.now ?? this.nowRef;
    this.defaultTimeZone = config.defaultTimeZone ?? this.defaultTimeZone;
    if (config.pollIntervalMs !== undefined) {
      if (
        !Number.isSafeInteger(config.pollIntervalMs) ||
        config.pollIntervalMs < 1
      ) {
        throw new ScheduleError(
          "pollIntervalMs must be a positive safe integer",
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      this.pollIntervalMs = config.pollIntervalMs;
    }
    this.stop();
    this.releasePersistence();
    ScheduleService.active = this;
    setScheduleDeliveryRunner((scheduleId, occurrenceAt) =>
      this.completeDelivery(scheduleId, occurrenceAt)
    );
    if (this.config.autoStart) {
      void this.ensureReady().catch(() => undefined);
    }
    return () => this.dispose();
  }

  /**
   * @description Give the schedule service the runner of workflow targets
   * @summary Called by the server once the workflow triggers are initialized;
   * until then an occurrence of a `workflow` target stays due.
   * @param {ScheduleWorkflowRunner} runner - receives each due workflow occurrence.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {function(): void} removes the runner when it is still this one.
   * @category Schedule
   */
  useWorkflows(
    runner: ScheduleWorkflowRunner,
    ...args: MaybeContextualArg<any>
  ): () => void {
    void args;
    this.deps = { ...this.deps, workflows: runner };
    return () => {
      if (this.deps.workflows === runner) {
        this.deps = { ...this.deps, workflows: undefined };
      }
    };
  }

  /** Adapter alias, once persistence has been built. */
  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  /** How long a lease of another process looks alive after its last renewal. */
  get leaseStaleMs(): number {
    return Math.max(MIN_LEASE_STALE_MS, 3 * this.pollIntervalMs);
  }

  /**
   * @description Whether this server owns the data root of the schedules now
   * @summary The same answer `deliverDue` reads: the scheduler lease is taken or
   * renewed, and is true with no lease. Another server on the same data root
   * keeps it until it goes stale or gives it up.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} true when this server may work on the data root.
   * @category Schedule
   */
  async ownsData(...args: MaybeContextualArg<any>): Promise<boolean> {
    const { log } = (await this.logCtx(args, "ownsData", true)).for(
      this.ownsData
    );
    await this.ensureReady();
    const owner = this.lease ? await this.lease.acquire() : true;
    log.debug(`Schedule data root owned=${owner}`);
    return owner;
  }

  async create(
    request: CreateScheduleRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleView> {
    await this.ensureReady();
    const now = this.now();
    const title = requireText(request?.title, "title", 120);
    const prompt = requireText(request?.prompt, "prompt", 16_384);
    const timing = normalizeTiming(request?.timing, now, this.defaultTimeZone);
    const target = normalizeTarget(request?.target);
    const id = request?.id === undefined ? `schedule-${randomUUID()}` : requireText(request.id, "id", 256);
    const lastOccurrenceAt =
      timing.kind === "at" ? undefined : latestOccurrenceAtOrBefore(timing, now);
    const scheduledAt = firstRunAt(timing, now);
    const row = new Schedule({
      id,
      revision: 1,
      title,
      prompt,
      kind: timing.kind,
      status: "active",
      targetKind: target.kind,
      deliveredCount: 0,
      createdAt: now,
      updatedAt: now,
      ...timingColumns(timing),
      ...(scheduledAt === undefined ? {} : { scheduledAt }),
      ...(lastOccurrenceAt === undefined ? {} : { lastOccurrenceAt }),
      ...(target.kind === "session"
        ? { targetSessionId: target.sessionId }
        : {}),
      ...(target.kind === "workflow" ? { workflowId: target.workflowId } : {}),
      ...(target.kind === "gate"
        ? { gateRunId: target.runId, gateNodeId: target.nodeId }
        : {}),
      ...(request.createdBySessionId
        ? { createdBySessionId: request.createdBySessionId }
        : {}),
    });
    await this.assertNotWider(row.createdBySessionId, row.targetSessionId);
    await this.assertNotArchived(
      row.targetKind === "session" ? row.targetSessionId : undefined
    );
    if (row.targetKind === "session") {
      await this.assertTargetKnown(row.targetSessionId, ...args);
    }
    try {
      const created = await this.schedules!.create(row, ...args);
      return this.view(created);
    } catch (error: unknown) {
      throw asHarnessError(error, `Failed to create schedule "${id}"`);
    }
  }

  async get(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleView> {
    const row = await this.requireRow(id, ...args);
    return this.view(row);
  }

  /**
   * @description List schedules, optionally filtered by activity or status
   * @summary Rows of a workflow target are left out unless `workflows` is true;
   * rows of a gate target are never listed.
   * @param {object} [filters] - `active`, `status`, `limit`, `offset`, and `workflows` to include workflow rows.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ScheduleView[]>} the matching schedule views, oldest first.
   * @category Schedule
   */
  async list(
    filters: {
      active?: boolean;
      status?: ScheduleStatus;
      workflows?: boolean;
      limit?: number;
      offset?: number;
    } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleView[]> {
    const rows = await this.loadAll(...args);
    let filtered = rows.filter((row) => row.targetKind !== "gate");
    if (!filters.workflows) {
      filtered = filtered.filter((row) => row.targetKind !== "workflow");
    }
    if (filters.active !== undefined) {
      filtered = filtered.filter(
        (row) => (row.status === "active") === filters.active
      );
    }
    if (filters.status !== undefined) {
      filtered = filtered.filter((row) => row.status === filters.status);
    }
    filtered = filtered.sort((left, right) => left.createdAt - right.createdAt);
    const offset = Math.max(0, Math.trunc(filters.offset ?? 0));
    const limit =
      filters.limit === undefined
        ? filtered.length
        : Math.max(0, Math.trunc(filters.limit));
    return filtered.slice(offset, offset + limit).map((row) => this.view(row));
  }

  async edit(
    id: string,
    request: EditScheduleRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleView> {
    const now = this.now();
    return this.enqueue(`edit:${id}`, async () => {
      const row = await this.requireRow(id, ...args);
      if (
        request?.title === undefined &&
        request?.prompt === undefined &&
        request?.timing === undefined &&
        request?.target === undefined
      ) {
        throw new ScheduleError(
          "schedule edit requires title, prompt, timing, or target",
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      // The editing session now authors what the scheduled session runs.
      if (request.createdBySessionId) {
        row.createdBySessionId = request.createdBySessionId;
      }
      if (request.title !== undefined) {
        row.title = requireText(request.title, "title", 120);
      }
      if (request.prompt !== undefined) {
        row.prompt = requireText(request.prompt, "prompt", 16_384);
      }
      if (request.timing !== undefined) {
        const timing = normalizeTiming(
          request.timing,
          now,
          this.defaultTimeZone
        );
        Object.assign(row, timingColumns(timing));
        row.kind = timing.kind;
        row.lastOccurrenceAt =
          timing.kind === "at"
            ? undefined
            : latestOccurrenceAtOrBefore(timing, now);
        row.scheduledAt = firstRunAt(timing, now);
        row.pendingSessionId = undefined;
      }
      if (request.target !== undefined) {
        const target = normalizeTarget(request.target);
        row.targetKind = target.kind;
        row.targetSessionId =
          target.kind === "session" ? target.sessionId : undefined;
        row.workflowId =
          target.kind === "workflow" ? target.workflowId : undefined;
        row.gateRunId = target.kind === "gate" ? target.runId : undefined;
        row.gateNodeId = target.kind === "gate" ? target.nodeId : undefined;
        row.pendingSessionId = undefined;
      }
      await this.assertNotWider(row.createdBySessionId, row.targetSessionId);
      await this.assertNotArchived(
        row.targetKind === "session" || row.targetKind === "new_once"
          ? row.targetSessionId
          : undefined
      );
      if (row.targetKind === "session") {
        await this.assertTargetKnown(row.targetSessionId, ...args);
      }
      row.revision += 1;
      row.updatedAt = now;
      const updated = await this.schedules!.update(row, ...args);
      this.clearAttempts(id);
      return this.view(updated);
    });
  }

  async pause(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleView> {
    return this.enqueue(`edit:${id}`, async () => {
      const row = await this.requireRow(id, ...args);
      if (row.status === "ended") {
        throw new ScheduleError(
          `schedule "${id}" has ended and cannot be paused`,
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      row.status = "paused";
      row.revision += 1;
      row.updatedAt = this.now();
      const updated = await this.schedules!.update(row, ...args);
      this.clearAttempts(id);
      return this.view(updated);
    });
  }

  async resume(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleView> {
    return this.enqueue(`edit:${id}`, async () => {
      const row = await this.requireRow(id, ...args);
      if (row.status === "ended") {
        throw new ScheduleError(
          `schedule "${id}" has ended and cannot be resumed`,
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      const now = this.now();
      const timing = timingOf(row);
      const latest = latestOccurrenceAtOrBefore(timing, now);
      if (
        latest !== undefined &&
        (row.lastOccurrenceAt === undefined ||
          latest > row.lastOccurrenceAt)
      ) {
        row.lastOccurrenceAt = latest;
      }
      row.status = "active";
      row.scheduledAt = firstRunAt(timing, now);
      row.lastError = undefined;
      await this.assertNotArchived(
        row.targetKind === "session" || row.targetKind === "new_once"
          ? row.targetSessionId
          : undefined
      );
      if (row.targetKind === "session") {
        await this.assertTargetKnown(row.targetSessionId, ...args);
      }
      row.revision += 1;
      row.updatedAt = now;
      const updated = await this.schedules!.update(row, ...args);
      this.clearAttempts(id);
      return this.view(updated);
    });
  }

  async delete(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    return this.enqueue(`edit:${id}`, async () => {
      await this.requireRow(id, ...args);
      try {
        await this.schedules!.delete(id, ...args);
      } catch (error: unknown) {
        if (error instanceof NotFoundError) return;
        throw asHarnessError(error, `Failed to delete schedule "${id}"`);
      }
      this.clearAttempts(id);
    });
  }

  /**
   * @description Remove the schedules and deliveries of a deleted conversation
   * @summary Deletes every schedule that targets the conversation (its
   * `targetSessionId` or `pendingSessionId`) and every delivery addressed to
   * it or made by one of those schedules. Schedules it created for another
   * target stay.
   * @param {string} sessionId - conversation that was deleted.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @method
   * @memberOf ScheduleService
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    await this.ensureReady();
    const schedules = await this.loadAll(...args);
    const targeted = schedules.filter(
      (row) =>
        row.targetSessionId === sessionId ||
        row.pendingSessionId === sessionId
    );
    const removedSchedules = new Set<string>();
    for (const row of targeted) {
      try {
        await this.schedules!.delete(row.id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
      removedSchedules.add(row.id);
      this.clearAttempts(row.id);
    }
    await asFsStore(this.adapter)?.hydrateTable(
      Model.tableName(ScheduleDelivery)
    );
    const deliveries = (await this.deliveries!
      .select()
      .execute(...args)) as ScheduleDelivery[];
    for (const delivery of deliveries) {
      if (
        delivery.sessionId !== sessionId &&
        !removedSchedules.has(delivery.scheduleId)
      ) {
        continue;
      }
      try {
        await this.deliveries!.delete(delivery.id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
  }

  /**
   * Deliver every schedule whose latest occurrence has not been delivered.
   *
   * One pass delivers at most one occurrence per schedule; a recurring schedule
   * that missed many occurrences during downtime delivers only its latest missed
   * occurrence once, then advances to the next future occurrence. Only the
   * owner of the data root's scheduler lease delivers; elsewhere the pass is
   * empty.
   */
  async deliverDue(
    now: number = this.now(),
    options: ScheduleTickOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleTickResult> {
    await this.ensureReady();
    const owner = this.lease ? await this.lease.acquire() : true;
    const rows = owner ? await this.loadAll(...args) : [];
    const result: ScheduleTickResult = {
      due: 0,
      delivered: 0,
      skipped: 0,
      failed: 0,
      results: [],
      failures: [],
    };
    for (const row of rows) {
      if (row.status !== "active") continue;
      let timing: ScheduleTiming;
      try {
        timing = timingOf(row);
      } catch {
        continue;
      }
      const latest = latestOccurrenceAtOrBefore(timing, now);
      if (latest === undefined) continue;
      if (
        row.lastOccurrenceAt !== undefined &&
        latest <= row.lastOccurrenceAt
      ) {
        continue;
      }
      const key = `${row.id}:${latest}`;
      if (this.exhausted.has(key) || this.inFlight.has(key)) continue;
      this.inFlight.add(key);
      result.due += 1;
      const delivered = (value: ScheduleDeliveryResult | undefined): void => {
        this.inFlight.delete(key);
        if (value === undefined) {
          result.skipped += 1;
          return;
        }
        this.attempts.delete(key);
        result.delivered += 1;
        result.results.push(value);
      };
      const failed = async (
        error: unknown,
        record: boolean
      ): Promise<void> => {
        result.failed += 1;
        result.failures.push({
          scheduleId: row.id,
          occurrenceAt: latest,
          message: messageOf(error),
        });
        if (!isArchivedRefusal(error) && !isNotReady(error)) this.noteFailure(key);
        try {
          if (record && !isNotReady(error)) {
            await this.recordDeliveryFailure(row.id, latest, error, ...args);
          }
        } finally {
          this.inFlight.delete(key);
        }
      };
      if (options.await) {
        try {
          delivered(await this.runDeliveryTask(row.id, latest, ...args));
        } catch (error: unknown) {
          await failed(error, true);
        }
      } else {
        void this.runDeliveryTask(row.id, latest, ...args).then(
          (value) => delivered(value),
          (error: unknown) => {
            void failed(error, true);
          }
        );
      }
    }
    return result;
  }

  /** Start the background runtime loop when persistence is ready. */
  start(): void {
    if (this.disposed) return;
    if (this.timer) return;
    if (!this.schedules) return;
    this.timer = setInterval(() => {
      void this.deliverDue(this.now(), { await: false }).catch(() => undefined);
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  /** Stop the background runtime loop. */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /**
   * Deliver one occurrence through the core task engine.
   *
   * This is the task handler entry point. It is serialized per schedule, skips
   * already-delivered occurrences, leaves a busy target due without holding the
   * worker, re-checks the row and permission boundary when the turn starts,
   * stores the instruction once in the target session, and advances only the
   * delivery fields of the durable schedule row.
   */
  async completeDelivery(
    scheduleId: string,
    occurrenceAt: number,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleDeliveryResult | undefined> {
    await this.ensureReady();
    return this.enqueue(`deliver:${scheduleId}`, async () => {
      const row = await this.readCurrentRow(scheduleId, ...args);
      if (!row || row.status !== "active") return undefined;
      if (
        row.lastOccurrenceAt !== undefined &&
        occurrenceAt <= row.lastOccurrenceAt
      ) {
        return undefined;
      }
      const receiptId = deliveryId(scheduleId, occurrenceAt);
      if (await this.hasReceipt(receiptId, ...args)) return undefined;
      const now = this.now();
      const timing = timingOf(row);
      const target = targetOf(row);
      if (target.kind === "workflow") {
        const runner = this.deps.workflows;
        if (!runner) {
          throw new ScheduleError(
            "schedule service has no workflow runner to deliver to",
            "SCHEDULE_NOT_READY"
          );
        }
        await runner.due({
          workflowId: target.workflowId,
          scheduleId,
          occurrenceAt,
        });
        return this.commitDelivery(
          row,
          scheduleId,
          occurrenceAt,
          now,
          `workflow:${target.workflowId}`,
          `schedule:${scheduleId}:${occurrenceAt}`,
          ...args
        );
      }
      if (target.kind === "gate") {
        const runner = this.deps.workflows;
        if (!runner?.gateDue) {
          throw new ScheduleError(
            "schedule service has no workflow runner to deliver to",
            "SCHEDULE_NOT_READY"
          );
        }
        await runner.gateDue({
          runId: target.runId,
          nodeId: target.nodeId,
          occurrenceAt,
        });
        return this.commitDelivery(
          row,
          scheduleId,
          occurrenceAt,
          now,
          `gate:${target.runId}`,
          `schedule:${scheduleId}:${occurrenceAt}`,
          ...args
        );
      }
      const sessionId = await this.resolveDeliverySession(
        row,
        target,
        now,
        ...args
      );
      await this.assertNotArchived(sessionId);
      if (target.kind === "session") {
        await this.assertTargetKnown(sessionId, ...args);
      }
      // Modes change after a schedule is written, so delivery checks again.
      await this.assertNotWider(row.createdBySessionId, sessionId);
      const messageId = `schedule-message-${scheduleId}-${occurrenceAt}`;
      if (await this.findStoredMessage(sessionId, messageId, ...args)) {
        // The occurrence was already stored (for example by a crashed pass):
        // acknowledge it without starting a second turn.
        return this.commitDelivery(
          row,
          scheduleId,
          occurrenceAt,
          now,
          sessionId,
          messageId,
          ...args
        );
      }
      if (await this.sessionBusy(sessionId)) return undefined;
      const message = {
        id: messageId,
        role: "user" as const,
        content: renderScheduledMessage(
          row.title,
          row.prompt,
          occurrenceAt,
          timing
        ),
        source: { kind: "schedule", scheduleId, occurrenceAt },
      };
      if (this.deps.agents) {
        const stored = await this.runScheduledTurn(
          scheduleId,
          occurrenceAt,
          sessionId,
          row,
          message,
          ...args
        );
        if (!stored) return undefined;
      } else {
        await this.sessions().append(
          sessionId,
          "user/message",
          message,
          ...args
        );
      }
      return this.commitDelivery(
        row,
        scheduleId,
        occurrenceAt,
        now,
        sessionId,
        messageId,
        ...args
      );
    });
  }

  /**
   * Start the scheduled turn and report whether its message reached the log.
   *
   * The row and permission boundary are checked again through `inputGuard`
   * when the turn starts. A failure before the message is stored falls back to
   * storing the message directly (after the same checks), so a model that
   * cannot start leaves the occurrence delivered as before.
   */
  private async runScheduledTurn(
    scheduleId: string,
    occurrenceAt: number,
    sessionId: string,
    snapshot: Schedule,
    message: { id: string; role: "user"; content: string; source: any },
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const agents = this.deps.agents;
    if (!agents) return true;
    const guardState = { evaluated: false, allowed: true, rejected: false };
    let guardError: unknown;
    let turnError: unknown;
    let settled = false;
    let resolveCommit!: () => void;
    let rejectCommit!: (error: unknown) => void;
    const committed = new Promise<void>((resolve, reject) => {
      resolveCommit = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      rejectCommit = (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      };
    });
    const turn = agents.runTurn(
      sessionId,
      { content: message.content, id: message.id, message },
      {
        onInputCommitted: resolveCommit,
        inputGuard: async () => {
          guardState.evaluated = true;
          try {
            const allowed = await this.deliveryAllowed(
              scheduleId,
              occurrenceAt,
              sessionId,
              snapshot,
              ...args
            );
            guardState.allowed = allowed;
            if (!allowed) guardState.rejected = true;
            return allowed;
          } catch (error: unknown) {
            guardState.rejected = true;
            guardError = error;
            throw error;
          }
        },
      },
      ...args
    );
    void turn.then(
      () =>
        rejectCommit(
          new ScheduleError(
            `schedule turn for "${scheduleId}" ended before storing its message`,
            "SCHEDULE_DELIVERY_FAILED"
          )
        ),
      (error: unknown) => {
        turnError = error;
        rejectCommit(error);
      }
    );
    try {
      await committed;
      return true;
    } catch {
      if (guardState.rejected) {
        if (guardError !== undefined) throw guardError;
        return false;
      }
      if (turnError === undefined) return false;
      const allowed = await this.deliveryAllowed(
        scheduleId,
        occurrenceAt,
        sessionId,
        snapshot,
        ...args
      );
      if (!allowed) return false;
      if (!(await this.findStoredMessage(sessionId, message.id, ...args))) {
        await this.sessions().append(
          sessionId,
          "user/message",
          message,
          ...args
        );
      }
      return true;
    }
  }

  /**
   * Advance only the delivery fields of the durable row, merging into the
   * latest stored value so a concurrent pause, edit or delete is preserved.
   */
  private async commitDelivery(
    snapshot: Schedule,
    scheduleId: string,
    occurrenceAt: number,
    now: number,
    sessionId: string,
    messageId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleDeliveryResult> {
    const fresh = await this.readCurrentRow(scheduleId, ...args);
    if (fresh) {
      const unchanged = fresh.revision === snapshot.revision;
      fresh.lastOccurrenceAt = occurrenceAt;
      fresh.lastDeliveredAt = now;
      fresh.deliveredCount = (fresh.deliveredCount ?? 0) + 1;
      fresh.lastError = undefined;
      fresh.revision += 1;
      fresh.updatedAt = now;
      if (fresh.pendingSessionId === sessionId) {
        fresh.pendingSessionId = undefined;
      }
      if (unchanged) {
        if (fresh.targetKind !== "workflow" && fresh.targetKind !== "gate") {
          fresh.targetSessionId = sessionId;
        }
        if (fresh.status === "active") {
          const freshTiming = timingOf(fresh);
          if (freshTiming.kind === "at") {
            fresh.status = "ended";
            fresh.scheduledAt = undefined;
          } else {
            fresh.scheduledAt = nextOccurrence(freshTiming, now);
          }
        }
      }
      await this.schedules!.update(fresh, ...args);
    }
    await this.recordReceipt(
      deliveryId(scheduleId, occurrenceAt),
      scheduleId,
      occurrenceAt,
      now,
      sessionId,
      messageId,
      ...args
    );
    this.clearAttempts(scheduleId);
    return {
      scheduleId,
      occurrenceAt,
      deliveredAt: now,
      sessionId,
      messageId,
    };
  }

  /** Re-read the row and check every condition that a waiting delivery may have lost. */
  private async deliveryAllowed(
    scheduleId: string,
    occurrenceAt: number,
    sessionId: string,
    snapshot: Schedule,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const fresh = await this.readCurrentRow(scheduleId, ...args);
    if (!fresh || fresh.status !== "active") return false;
    if (
      fresh.lastOccurrenceAt !== undefined &&
      occurrenceAt <= fresh.lastOccurrenceAt
    ) {
      return false;
    }
    if (fresh.revision !== snapshot.revision) return false;
    if (fresh.targetKind !== snapshot.targetKind) return false;
    if (
      fresh.targetKind === "session" &&
      fresh.targetSessionId !== sessionId
    ) {
      return false;
    }
    await this.assertNotArchived(sessionId);
    if (fresh.targetKind === "session") {
      await this.assertTargetKnown(sessionId, ...args);
    }
    await this.assertNotWider(fresh.createdBySessionId, sessionId);
    return true;
  }

  private async readCurrentRow(
    scheduleId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Schedule | undefined> {
    await this.reloadSchedules();
    try {
      return await this.schedules!.read(scheduleId, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw asHarnessError(
        error,
        `Failed to read schedule "${scheduleId}"`
      );
    }
  }

  private async hasReceipt(
    receiptId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    try {
      await this.deliveries!.read(receiptId, ...args);
      return true;
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return false;
      throw asHarnessError(
        error,
        `Failed to read delivery receipt "${receiptId}"`
      );
    }
  }

  private async findStoredMessage(
    sessionId: string,
    messageId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (typeof this.deps.sessions?.history !== "function") return false;
    try {
      const events = await this.deps.sessions.history(sessionId, ...args);
      return events.some(
        (event) =>
          event.type === "user/message" &&
          event.payload?.["id"] === messageId
      );
    } catch {
      return false;
    }
  }

  private async sessionBusy(sessionId: string): Promise<boolean> {
    try {
      if (this.deps.agents?.isBusy) {
        return Boolean(await this.deps.agents.isBusy(sessionId));
      }
      return this.deps.sessions?.isTurnRunning?.(sessionId) ?? false;
    } catch {
      return false;
    }
  }

  /** Tear down task execution, the runtime loop and owned adapters. */
  async dispose(): Promise<void> {
    this.stop();
    this.disposed = true;
    await this.lease?.release().catch(() => undefined);
    this.inFlight.clear();
    this.attempts.clear();
    this.exhausted.clear();
    this.queues.clear();
    const inFlight = this.initializing;
    if (inFlight) {
      try {
        await inFlight;
      } catch {
        // A failed initialization has nothing to tear down.
      }
    }
    const taskSvc = this.taskSvc;
    this.taskSvc = undefined;
    if (taskSvc) {
      try {
        await taskSvc.shutdown();
      } catch {
        // Best-effort shutdown; the adapter is still released below.
      }
    }
    if (ScheduleService.active === this) {
      ScheduleService.active = undefined;
      setScheduleDeliveryRunner(undefined);
    }
    this.releasePersistence();
  }

  private async runDeliveryTask(
    scheduleId: string,
    occurrenceAt: number,
    ...args: MaybeContextualArg<any>
  ): Promise<ScheduleDeliveryResult | undefined> {
    void args;
    const task = new TaskBuilder()
      .setClassification(SCHEDULE_DELIVERY_CLASSIFICATION)
      .setName(`deliver ${scheduleId}`)
      .setInput({ scheduleId, occurrenceAt })
      .setLock(`schedule:${scheduleId}`)
      .setMaxAttempts(1)
      .build();
    const { tracker } = await this.taskService().push(task, true);
    return (await tracker.resolve()) as ScheduleDeliveryResult | undefined;
  }

  /**
   * @description Refuse a schedule a session writes into a wider conversation
   * @param {string} [creator] - session whose tool call wrote the schedule.
   * @param {string} [target] - conversation the instruction goes to.
   * @return {Promise<void>}
   * @throws {ScheduleError} `SCHEDULE_TARGET_WIDER` (403).
   */
  private async assertNotWider(
    creator: string | undefined,
    target: string | undefined
  ): Promise<void> {
    if (!creator || !target || creator === target) return;
    if (await this.deps.widerThan?.(target, creator)) {
      throw new ScheduleError(
        `conversation "${target}" allows more than the one that wrote the schedule`,
        "SCHEDULE_TARGET_WIDER"
      );
    }
  }

  /**
   * @description Refuse a schedule whose target conversation is archived
   * @param {string} [sessionId] - conversation the instruction would reach.
   * @return {Promise<void>}
   * @throws {ScheduleError} `SCHEDULE_TARGET_ARCHIVED` (409).
   */
  private async assertNotArchived(sessionId: string | undefined): Promise<void> {
    if (!sessionId) return;
    let archived: boolean;
    try {
      archived = Boolean(await this.deps.isArchived?.(sessionId));
    } catch {
      archived = false;
    }
    if (archived) {
      throw new ScheduleError(
        `conversation "${sessionId}" is archived`,
        "SCHEDULE_TARGET_ARCHIVED"
      );
    }
  }

  /**
   * @description Refuse a schedule whose target conversation does not exist
   * @summary `create`, `edit`, `resume` and delivery call this for a `session`
   * target, so a schedule never reaches a missing or deleted conversation and
   * no delivery can open one.
   * @param {string} [sessionId] - conversation the instruction would reach.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @throws {SessionNotFoundError} `404` when the session row is missing.
   */
  private async assertTargetKnown(
    sessionId: string | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    if (!sessionId) return;
    const getSession = this.deps.sessions?.getSession;
    if (typeof getSession !== "function") return;
    try {
      const session = await getSession.call(
        this.deps.sessions,
        sessionId,
        ...args
      );
      if (session?.room) {
        throw new HarnessError(
          "A room answers through its agents: name one with @.",
          "RoomTurnError",
          409
        );
      }
    } catch (error: unknown) {
      if (error instanceof HarnessError) throw error;
      if (error instanceof NotFoundError) {
        throw new SessionNotFoundError(`Session "${sessionId}" was not found`);
      }
      throw error;
    }
  }

  private noteFailure(key: string): void {
    const attempts = (this.attempts.get(key) ?? 0) + 1;
    this.attempts.set(key, attempts);
    if (attempts >= MAX_DELIVERY_ATTEMPTS) this.exhausted.add(key);
  }

  private clearAttempts(scheduleId: string): void {
    const prefix = `${scheduleId}:`;
    for (const key of [...this.attempts.keys()]) {
      if (key.startsWith(prefix)) this.attempts.delete(key);
    }
    for (const key of [...this.exhausted]) {
      if (key.startsWith(prefix)) this.exhausted.delete(key);
    }
  }

  private async resolveDeliverySession(
    row: Schedule,
    target: ScheduleTarget,
    _now: number,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    switch (target.kind) {
      case "session":
        return target.sessionId;
      case "new_once": {
        const sessionId =
          row.targetSessionId ??
          (await this.reserveDeliverySession(row, "targetSessionId", ...args));
        return this.ensureDeliverySession(row, sessionId, ...args);
      }
      case "new": {
        const sessionId =
          row.pendingSessionId ??
          (await this.reserveDeliverySession(row, "pendingSessionId", ...args));
        return this.ensureDeliverySession(row, sessionId, ...args);
      }
      default:
        throw new ScheduleError(
          `schedule "${row.id}" has an invalid target`,
          "SCHEDULE_INVALID_TARGET"
        );
    }
  }

  /** Persist the Session identity of an unfinished creation before creating it. */
  private async reserveDeliverySession(
    row: Schedule,
    field: "targetSessionId" | "pendingSessionId",
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const sessionId = randomUUID();
    const fresh = (await this.readCurrentRow(row.id, ...args)) ?? row;
    fresh[field] = sessionId;
    fresh.revision += 1;
    fresh.updatedAt = this.now();
    await this.schedules!.update(fresh, ...args);
    row.revision = fresh.revision;
    row.updatedAt = fresh.updatedAt;
    row[field] = sessionId;
    return sessionId;
  }

  /** Create the reserved Session only when it does not exist yet. */
  private async ensureDeliverySession(
    row: Schedule,
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const sessions = this.sessions();
    if (typeof sessions.getSession === "function") {
      try {
        await sessions.getSession(sessionId, ...args);
        return sessionId;
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
    const session = await sessions.createSession(
      {
        sessionId,
        title: `Scheduled: ${row.title}`,
        ...(row.createdBySessionId
          ? { parentSessionId: row.createdBySessionId, origin: "schedule" }
          : {}),
      },
      ...args
    );
    return session.sessionId;
  }

  private async recordReceipt(
    receiptId: string,
    scheduleId: string,
    occurrenceAt: number,
    deliveredAt: number,
    sessionId: string,
    messageId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.deliveries!.create(
        new ScheduleDelivery({
          id: receiptId,
          scheduleId,
          occurrenceAt,
          deliveredAt,
          sessionId,
          messageId,
        }),
        ...args
      );
    } catch {
      // Receipts are history only; the schedule row is the dedup authority.
    }
  }

  private async recordDeliveryFailure(
    scheduleId: string,
    occurrenceAt: number,
    error: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    void occurrenceAt;
    try {
      const row = await this.readCurrentRow(scheduleId, ...args);
      if (!row) return;
      row.lastError = messageOf(error);
      row.revision += 1;
      row.updatedAt = this.now();
      await this.schedules!.update(row, ...args);
    } catch {
      // The schedule may have been deleted while its task was in flight.
    }
  }

  private view(row: Schedule): ScheduleView {
    const current = row.status === "ended" ? undefined : row.scheduledAt;
    return {
      id: row.id,
      revision: row.revision,
      title: row.title,
      prompt: row.prompt,
      kind: row.kind,
      status: row.status,
      active: row.status === "active",
      timing: timingOf(row),
      ...(current === undefined ? {} : { nextRunAt: current }),
      target: targetOf(row),
      ...(row.targetSessionId === undefined
        ? {}
        : { targetSessionId: row.targetSessionId }),
      ...(row.lastOccurrenceAt === undefined
        ? {}
        : { lastOccurrenceAt: row.lastOccurrenceAt }),
      ...(row.lastDeliveredAt === undefined
        ? {}
        : { lastDeliveredAt: row.lastDeliveredAt }),
      deliveredCount: row.deliveredCount ?? 0,
      ...(row.lastError === undefined ? {} : { lastError: row.lastError }),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async requireRow(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Schedule> {
    await this.ensureReady();
    await this.reloadSchedules();
    try {
      return await this.schedules!.read(id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new ScheduleError(
          `schedule "${id}" not found`,
          "SCHEDULE_NOT_FOUND"
        );
      }
      throw asHarnessError(error, `Failed to read schedule "${id}"`);
    }
  }

  // schedules created or changed by another process on the same data root
  private async reloadSchedules(): Promise<void> {
    await asFsStore(this.adapter)?.hydrateTable(Model.tableName(Schedule));
  }

  private async loadAll(
    ...args: MaybeContextualArg<any>
  ): Promise<Schedule[]> {
    await this.ensureReady();
    await this.reloadSchedules();
    return (await this.schedules!.select().execute(...args)) as Schedule[];
  }

  private enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const result = previous.then(task, task);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(key, tail);
    void tail.finally(() => {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    });
    return result;
  }

  private now(): number {
    return this.nowRef();
  }

  private sessions(): ScheduleServiceSessionLog {
    if (!this.deps.sessions) {
      throw new ScheduleError(
        "schedule service requires a session log to deliver",
        "SCHEDULE_NOT_READY"
      );
    }
    return this.deps.sessions;
  }

  private taskService(): TaskService<Adapter<any, any, any, any>> {
    if (!this.taskSvc) {
      throw new ScheduleError(
        "schedule task engine is not ready",
        "SCHEDULE_NOT_READY"
      );
    }
    return this.taskSvc;
  }

  private ensureReady(): Promise<void> {
    if (this.schedules && this.deliveries && this.taskSvc) {
      return Promise.resolve();
    }
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error) => {
        this.initializing = undefined;
        throw error;
      });
    }
    return this.initializing;
  }

  private async buildPersistence(): Promise<void> {
    const config = {
      ...DEFAULT_CONFIG,
      ...this.config,
      root: this.config.root ?? resolvePersistenceRoot(),
    } as ResolvedScheduleConfig;
    if (config.adapter !== "fs" && config.adapter !== "ram") {
      throw new ScheduleError(
        `Unsupported schedule adapter "${config.adapter}"; expected "fs" or "ram"`,
        "SCHEDULE_INVALID_ARGUMENT"
      );
    }
    const alias = this.config.alias ?? DEFAULT_SCHEDULE_ALIAS;
    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(alias) as
        | Adapter<any, any, any, any>
        | undefined;
    } catch {
      adapter = undefined;
    }
    // A booted adapter keeps its own flavour unless one was asked for.
    if (adapter && this.config.adapter && adapter.flavour !== config.adapter) {
      throw new ScheduleError(
        `Adapter alias "${alias}" is already bound to flavour "${adapter.flavour}", not "${config.adapter}"`,
        "SCHEDULE_INVALID_ARGUMENT"
      );
    }
    if (!adapter) {
      adapter = await this.createAdapter(config, alias);
      this.ownsAdapter = true;
    }
    await adapter.initialize();
    if (adapter.flavour === "fs") rehydrateAdapterDates(adapter);
    this.adapter = adapter;
    const store = asFsStore(adapter);
    this.lease =
      store &&
      new SchedulerLease(store.getStoragePath(), this.leaseStaleMs);

    const scheduleRepository = Repository.forModel<Schedule, Repo<Schedule>>(
      Schedule,
      adapter.alias
    );
    const deliveryRepository = Repository.forModel<
      ScheduleDelivery,
      Repo<ScheduleDelivery>
    >(ScheduleDelivery, adapter.alias);
    this.schedules = new AdapterBoundModelService(Schedule, scheduleRepository);
    this.deliveries = new AdapterBoundModelService(
      ScheduleDelivery,
      deliveryRepository
    );

    const registry = new TaskHandlerRegistry();
    registry.register(new ScheduleDeliveryHandler());
    const bus = new TaskEventBus();
    const taskService = new TaskService();
    await taskService.boot({
      ...DefaultTaskEngineConfig,
      adapter,
      registry,
      bus,
      workerId: `${alias}:worker`,
      concurrency: 1,
      pollMsIdle: config.taskPollMsIdle,
      pollMsBusy: config.taskPollMsBusy,
      autoShutdown: { enabled: false },
    } as any);
    this.taskSvc = taskService;

    if (config.autoStart) this.start();
  }

  private async createAdapter(
    config: ResolvedScheduleConfig,
    alias: string
  ): Promise<Adapter<any, any, any, any>> {
    if (config.adapter === "ram") {
      const { RamAdapter } = await import("@decaf-ts/core/ram");
      const adapter = new RamAdapter({ user: "harness" }, alias);
      await adapter.initialize();
      return adapter;
    }
    const { HarnessFilesystemAdapter } = await import(
      "../persistence/HarnessFilesystemAdapter"
    );
    const adapter = new HarnessFilesystemAdapter(
      {
        user: "harness",
        rootDir: config.root,
        watch: config.watch,
      },
      alias
    );
    await adapter.initialize();
    return adapter;
  }

  private releasePersistence(): void {
    // a lease left behind is taken over once it goes stale
    void this.lease?.release().catch(() => undefined);
    this.lease = undefined;
    if (this.adapter && this.ownsAdapter) {
      Adapter.unregister(this.adapter.alias);
    }
    this.adapter = undefined;
    this.ownsAdapter = false;
    this.schedules = undefined;
    this.deliveries = undefined;
    this.initializing = undefined;
  }
}

export type { ScheduleDeliveryFailure };
