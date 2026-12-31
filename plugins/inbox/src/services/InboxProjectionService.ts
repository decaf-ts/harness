import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Condition,
  ModelService,
  OrderDirection,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { Logging } from "@decaf-ts/logging";
import type {
  EventBusLike,
  InboxDraft,
  InboxItemView,
  InboxListFilter,
  InboxSeverity,
} from "../contracts";
import { InboxError, InboxNotFoundError } from "../errors";
import {
  InboxItem,
  matchesInboxFilter,
} from "../models/inbox-item.model";

const log = Logging.for("HarnessInboxProjection");

/** Core event channel carrying every durable session event. */
const SESSION_EVENT_CHANNEL = "session/event";
/** Core event channel carrying workflow run lifecycle frames. */
const WORKFLOW_RUN_CHANNEL = "workflow/run";
/** Core event channel carrying team task changes. */
const TEAM_TASK_CHANGE_CHANNEL = "team/task/change";
/** Core event channel dispatched before a conversation deleted for good leaves its log. */
const WORKSPACE_SESSION_DELETED_CHANNEL = "workspace/session-deleted";

const DEFAULT_MAX_ROWS = 5_000;
const PRUNE_EVERY = 64;

/**
 * @description Unread count summary for the rail badge
 * @interface InboxBadge
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export interface InboxBadge {
  /** Total unread items. */
  readonly unread: number;
  /** Unread items grouped by category. */
  readonly byCategory: Record<string, number>;
}

/**
 * @description Dependencies the projection service subscribes with
 * @interface InboxProjectionDeps
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export interface InboxProjectionDeps {
  /** The (plugin-scoped) event bus. */
  readonly bus: EventBusLike;
  /** Trailing decaf context for persistence calls. */
  readonly context?: unknown;
}

function record(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object"
    ? (value as Record<string, any>)
    : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * @description Reduce a workflow-run error to a bounded, non-sensitive body
 * @summary Used only for failed runs. It keeps the error name (or `name/code`
 * when a machine-readable code is present) plus the character length, so the
 * raw, unbounded error text never lands in the persisted inbox item.
 * @param {unknown} value - the raw error, or anything the event carried.
 * @returns {string | undefined} the bounded label, or `undefined` when there is
 * no error.
 * @function boundedError
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function boundedError(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const meta = record(value);
  const name =
    value instanceof Error
      ? value.name
      : (str(meta?.name) ?? "Error");
  const code = meta?.code;
  const label = code === undefined ? name : `${name}/${String(code)}`;
  return `${label} (${String(value).length} chars)`;
}

/**
 * @description Resolve the configured retention cap for the inbox
 * @summary Reads `HARNESS_INBOX_MAX_ROWS`, falling back to
 * {@link DEFAULT_MAX_ROWS} when it is unset, non-numeric, or not positive. The
 * cap is enforced by {@link prune}.
 * @returns {number} the maximum number of persisted inbox rows.
 * @function retentionLimit
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function retentionLimit(): number {
  const parsed = Number(process.env.HARNESS_INBOX_MAX_ROWS);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_MAX_ROWS;
}

/**
 * @description Build the repository condition for an inbox list filter
 * @summary Pushes the status, category, kind, and session equality constraints
 * into the repository query so scans are bounded instead of loading every row.
 * Returns `undefined` when the filter is empty. The remaining in-memory
 * {@link matchesInboxFilter} check stays as a defensive backstop.
 * @param {InboxListFilter} filter - the requested filter.
 * @returns {Condition<InboxItem> | undefined} the combined condition, or
 * `undefined` when nothing was requested.
 * @function inboxCondition
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function inboxCondition(
  filter: InboxListFilter
): Condition<InboxItem> | undefined {
  let condition: Condition<InboxItem> | undefined;
  const add = (next: Condition<InboxItem>) => {
    condition = condition ? condition.and(next) : next;
  };
  if (filter.status) {
    add(Condition.attr<InboxItem>("status").eq(filter.status));
  }
  if (filter.category) {
    add(Condition.attr<InboxItem>("category").eq(filter.category));
  }
  if (filter.kind) {
    add(Condition.attr<InboxItem>("kind").eq(filter.kind));
  }
  if (filter.sessionId) {
    add(Condition.attr<InboxItem>("sessionId").eq(filter.sessionId));
  }
  return condition;
}

function draftFromSessionEvent(value: unknown): InboxDraft | undefined {
  const event = record(value);
  if (!event) return undefined;
  const type = str(event.type);
  const sessionId = str(event.sessionId);
  const payload = record(event.payload);

  if (type === "interaction/approval" || type === "interaction/question") {
    const interaction = record(payload?.interaction);
    if (!interaction) return undefined;
    const interactionId = str(interaction.id);
    const approval = type === "interaction/approval";
    const questions = Array.isArray(payload?.interaction?.payload?.questions)
      ? (payload.interaction.payload.questions as Array<Record<string, any>>)
      : [];
    const firstQuestion = str(questions[0]?.question);
    return {
      kind: type,
      title: approval ? "Approval requested" : "Question pending",
      body: approval
        ? str(interaction.payload?.summary) ?? str(interaction.reason)
        : firstQuestion,
      severity: "warning",
      category: "interaction",
      ...(sessionId ? { sessionId } : {}),
      ...(interactionId ? { refId: interactionId } : {}),
      occurredAt: typeof event.ts === "number" ? event.ts : Date.now(),
    };
  }

  if (type === "turn/end") {
    const status = str(payload?.status);
    const finishReason = str(payload?.finishReason);
    if (status === "cancelled") {
      return {
        kind: "turn/cancelled",
        title: "Turn cancelled",
        severity: "info",
        category: "session",
        ...(sessionId ? { sessionId } : {}),
        occurredAt: typeof event.ts === "number" ? event.ts : Date.now(),
      };
    }
    if (finishReason === "max-tokens" || finishReason === "max-steps") {
      return {
        kind: "turn/max-tokens",
        title: "Turn stopped at the token limit",
        body: "The model hit its token budget before finishing.",
        severity: "warning",
        category: "session",
        ...(sessionId ? { sessionId } : {}),
        occurredAt: typeof event.ts === "number" ? event.ts : Date.now(),
      };
    }
  }

  return undefined;
}

function resolvedRefFromSessionEvent(value: unknown): string | undefined {
  const event = record(value);
  if (!event) return undefined;
  const type = str(event.type);
  if (
    type !== "interaction/decision" &&
    type !== "interaction/answer" &&
    type !== "interaction/cancelled"
  ) {
    return undefined;
  }
  return str(record(event.payload?.interaction)?.id);
}

/**
 * @description Project a workflow run frame into an inbox draft
 * @summary `workflow/run-end` frames are projected (a failed run stores the
 * bounded {@link boundedError} label as `body`, never the raw error text; a
 * non-failed run uses the workflow id when present) and `workflow/gate-late`
 * frames become a warning "Workflow gate waiting" with the block label as
 * `body` and the run as `refId`.
 * @param {unknown} value - the workflow-run event payload.
 * @returns {InboxDraft | undefined} the draft, or `undefined` when the frame is
 * not a run-end or is not an object.
 * @function draftFromWorkflowRun
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function draftFromWorkflowRun(value: unknown): InboxDraft | undefined {
  const payload = record(value);
  if (!payload) return undefined;
  if (payload.type === "workflow/gate-late") {
    const runId = str(payload.runId);
    return {
      kind: "workflow/gate-late",
      title: "Workflow gate waiting",
      body: str(payload.label) ?? str(payload.nodeId),
      severity: "warning",
      category: "workflow",
      ...(runId ? { refId: runId } : {}),
      occurredAt: Date.now(),
    };
  }
  if (payload.type !== "workflow/run-end") return undefined;
  const status = str(payload.status);
  const runId = str(payload.runId);
  const workflowId = str(payload.workflowId);
  const failed = status === "failed" || status === "error";
  const error = boundedError(payload.error);
  const severity: InboxSeverity = failed
    ? "error"
    : status === "completed"
      ? "success"
      : "info";
  return {
    kind: `workflow/${status ?? "run-end"}`,
    title: failed ? "Workflow run failed" : `Workflow run ${status ?? "ended"}`,
    body: failed
      ? (error ?? "Workflow run failed")
      : workflowId
        ? `Workflow ${workflowId}`
        : undefined,
    severity,
    category: "workflow",
    ...(runId ? { refId: runId } : {}),
    occurredAt: Date.now(),
  };
}

function draftFromTeamTaskChange(value: unknown): InboxDraft | undefined {
  const change = record(value);
  const task = record(change?.task);
  if (!task) return undefined;
  const status = str(task.status);
  if (status !== "pending" && status !== "completed") return undefined;
  const taskId = str(task.id);
  const subject = str(task.subject) ?? taskId ?? "Team task";
  return {
    kind: `team/task/${status}`,
    title:
      status === "pending"
        ? `Team task available: ${subject}`
        : `Team task completed: ${subject}`,
    severity: status === "completed" ? "success" : "info",
    category: "task",
    ...(taskId ? { refId: taskId } : {}),
    occurredAt: Date.now(),
  };
}

/**
 * @description Projects core events into the persisted inbox and answers reads
 * @summary Registered as `harness-inbox-projection`. The bundle calls
 * {@link attach} with the plugin-scoped event bus; every subscription is a
 * reversible effect. Event handlers never throw into the core dispatch — a
 * projection failure is logged and swallowed so the source session/workflow is
 * unaffected. Reads (`list`, `get`, `unreadCount`) and reversible writes
 * (`markRead`, `markUnread`, `markAllRead`) back the `/inbox` controller.
 * @class InboxProjectionService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { InboxProjectionService } from "@decaf-ts/harness-inbox";
 *
 * const inbox = Service.get<InboxProjectionService>("harness-inbox-projection");
 * console.log((await inbox.unreadCount()).unread);
 * ```
 */
@service("harness-inbox-projection")
export class InboxProjectionService extends Service {
  private persistence?: ModelService<InboxItem>;
  private disposers: Array<() => void> = [];
  private defaultContext?: unknown;
  private appends = 0;

  constructor() {
    super();
  }

  /**
   * @description Subscribe the projection to the core event channels
   * @summary Idempotent: a second call first detaches the previous
   * subscriptions. Each channel registration is a reversible effect managed by
   * the caller. Handlers project session, workflow-run, and team-task frames
   * into the inbox and mark matching items read when an interaction resolves.
   * @param {InboxProjectionDeps} deps - the bus and trailing context.
   * @returns {void}
   */
  attach(deps: InboxProjectionDeps): void {
    this.detach();
    this.defaultContext = deps.context;
    const bind = (
      channel: string,
      handler: (payload: unknown) => Promise<void>,
      description: string,
      mode: "emit" | "parallel" = "emit"
    ) => {
      try {
        const dispose = deps.bus.register(
          channel,
          mode,
          async (payload: unknown) => {
            try {
              await handler(payload);
            } catch (error: unknown) {
              log.warn(`Inbox projection failed for "${channel}"`, {
                error: error instanceof Error ? error.message : String(error),
              });
            }
          },
          deps.context,
          { description }
        );
        this.disposers.push(dispose);
      } catch (error: unknown) {
        log.warn(`Inbox could not subscribe to "${channel}"`, {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };

    bind(
      SESSION_EVENT_CHANNEL,
      async (payload) => {
        const draft = draftFromSessionEvent(payload);
        if (draft) await this.ingest(draft);
        const ref = resolvedRefFromSessionEvent(payload);
        if (ref) await this.resolveRef(ref);
      },
      "Projects session questions and approvals into inbox items and marks resolved items read."
    );
    bind(
      WORKFLOW_RUN_CHANNEL,
      async (payload) => {
        const frame = record(payload);
        if (frame?.type === "workflow/run-end") {
          const runId = str(frame.runId);
          if (runId) await this.resolveRef(runId);
        }
        const draft = draftFromWorkflowRun(payload);
        if (draft) await this.ingest(draft);
      },
      "Projects workflow run frames into inbox items and marks a run's late-gate warning read when the run ends."
    );
    bind(
      TEAM_TASK_CHANGE_CHANNEL,
      async (payload) => {
        const draft = draftFromTeamTaskChange(payload);
        if (draft) await this.ingest(draft);
      },
      "Projects pending and completed team tasks into inbox items."
    );
    bind(
      WORKSPACE_SESSION_DELETED_CHANNEL,
      async (payload) => {
        const sessionId = str(record(payload)?.sessionId);
        if (!sessionId) return;
        try {
          await this.deleteSession(sessionId);
        } catch (error: unknown) {
          log.warn("inbox: could not remove the items of a deleted conversation", {
            sessionId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      },
      "Removes the inbox items of a deleted conversation.",
      "parallel"
    );
    log.info("Inbox projection attached", {
      channels: this.disposers.length,
    });
  }

  /**
   * @description Unwind every event subscription
   * @summary Disposers run in reverse registration order; a failing disposer is
   * logged and does not stop the remaining unwinds.
   * @returns {void}
   */
  detach(): void {
    const disposers = this.disposers;
    this.disposers = [];
    for (const dispose of disposers.reverse()) {
      try {
        dispose();
      } catch (error: unknown) {
        log.warn("Failed to unwind an inbox subscription", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * @description Remove every inbox item of a deleted conversation
   * @param {string} sessionId - conversation that was deleted.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<void>}
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    const rows = (await this.repo()
      .select()
      .where(Condition.attr<InboxItem>("sessionId").eq(sessionId))
      .execute(...this.args(args))) as InboxItem[];
    for (const row of rows) {
      try {
        await this.repo().delete(row.id, ...this.args(args));
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
  }

  /**
   * @description List inbox items, newest first
   * @summary Pushes the filter ({@link inboxCondition}), `occurredAt`-descending
   * order, and the `limit` into the repository query so the scan is bounded,
   * then applies {@link matchesInboxFilter} as a defensive in-memory backstop.
   * @param {InboxListFilter} [filter] - optional filter.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<InboxItemView[]>} the matching items.
   */
  async list(
    filter: InboxListFilter = {},
    ...args: MaybeContextualArg<any>
  ): Promise<InboxItemView[]> {
    const { log: logger } = (await this.logCtx(args, "list", true)).for(
      this.list
    );
    const limit =
      typeof filter.limit === "number" && filter.limit > 0
        ? Math.floor(filter.limit)
        : undefined;
    const condition = inboxCondition(filter);
    const selected = this.repo().select();
    const filtered = condition ? selected.where(condition) : selected;
    const ordered = filtered.orderBy("occurredAt", OrderDirection.DSC);
    const bounded = limit !== undefined ? ordered.limit(limit) : ordered;
    const rows = (await bounded.execute(...this.args(args))) as InboxItem[];
    const views = rows
      .filter((row) => matchesInboxFilter(row, filter))
      .map((row) => row.toView());
    logger.debug(`Listed ${views.length} inbox item(s)`);
    return views;
  }

  /**
   * @description Read one inbox item
   * @param {string} id - the item id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<InboxItemView>} the item.
   * @throws {InboxNotFoundError} when the item does not exist.
   */
  async get(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<InboxItemView> {
    const row = await this.requireRow(id, ...args);
    return row.toView();
  }

  /**
   * @description Mark one item read
   * @param {string} id - the item id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<InboxItemView>} the updated item.
   */
  async markRead(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<InboxItemView> {
    return this.setStatus(id, "read", ...args);
  }

  /**
   * @description Mark one item unread (reverses {@link markRead})
   * @param {string} id - the item id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<InboxItemView>} the updated item.
   */
  async markUnread(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<InboxItemView> {
    return this.setStatus(id, "unread", ...args);
  }

  /**
   * @description Mark every unread item read
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<{ updated: number }>} the number of items changed.
   */
  async markAllRead(
    ...args: MaybeContextualArg<any>
  ): Promise<{ updated: number }> {
    const rows = (await this.repo()
      .select()
      .where(Condition.attr<InboxItem>("status").eq("unread"))
      .execute(...this.args(args))) as InboxItem[];
    const unread = rows.filter((row) => row.status === "unread");
    for (const row of unread) {
      row.status = "read";
      row.readAt = Date.now();
      await this.repo().update(row, ...this.args(args));
    }
    return { updated: unread.length };
  }

  /**
   * @description Count unread items for the rail badge
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<InboxBadge>} the unread count and per-category split.
   */
  async unreadCount(...args: MaybeContextualArg<any>): Promise<InboxBadge> {
    const rows = (await this.repo()
      .select()
      .where(Condition.attr<InboxItem>("status").eq("unread"))
      .execute(...this.args(args))) as InboxItem[];
    const unread = rows.filter((row) => row.status === "unread");
    const byCategory: Record<string, number> = {};
    for (const row of unread) {
      byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;
    }
    return { unread: unread.length, byCategory };
  }

  /**
   * @description Persist one projected item as unread
   * @param {InboxDraft} draft - the projection draft to store.
   * @returns {Promise<void>} resolves once the row is created.
   * @throws {InboxError} when the persistence write fails.
   */
  private async ingest(draft: InboxDraft): Promise<void> {
    const row = new InboxItem({
      id: randomUUID(),
      kind: draft.kind,
      title: draft.title,
      ...(draft.body !== undefined ? { body: draft.body } : {}),
      severity: draft.severity,
      status: "unread",
      category: draft.category,
      ...(draft.sessionId !== undefined ? { sessionId: draft.sessionId } : {}),
      ...(draft.refId !== undefined ? { refId: draft.refId } : {}),
      occurredAt: draft.occurredAt ?? Date.now(),
    });
    try {
      await this.repo().create(row, ...this.args([]));
    } catch (error: unknown) {
      throw new InboxError(
        error,
        "InboxProjectionWriteError",
        500
      );
    }
    this.appends += 1;
    if (this.appends % PRUNE_EVERY === 0) await this.prune();
  }

  /**
   * @description Trim the inbox back to the configured retention cap
   * @summary Runs every {@link PRUNE_EVERY} appends. When the row count exceeds
   * {@link retentionLimit}, it selects the oldest rows (ascending `occurredAt`,
   * bounded to the overflow) and deletes them, keeping at most
   * `HARNESS_INBOX_MAX_ROWS` rows. Failures are logged and swallowed so a prune
   * error never blocks the ingest path.
   * @returns {Promise<void>} resolves once the inbox is within the cap.
   * @memberOf module:harness-inbox
   */
  private async prune(): Promise<void> {
    const cap = retentionLimit();
    try {
      const total = (await this.repo()
        .repo.count()
        .execute(...this.args([]))) as number;
      if (total <= cap) return;
      const oldest = (await this.repo()
        .repo.select()
        .orderBy("occurredAt", OrderDirection.ASC)
        .limit(total - cap)
        .execute(...this.args([]))) as InboxItem[];
      for (const row of oldest) {
        await this.repo().delete(row.id, ...this.args([]));
      }
      log.debug(`Pruned ${oldest.length} inbox item(s) beyond ${cap}`);
    } catch (error: unknown) {
      log.warn("Inbox retention prune failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * @description Mark every open item with the same correlation id read
   * @param {string} refId - the correlation id that was resolved.
   * @returns {Promise<void>} resolves once matching rows are updated.
   */
  private async resolveRef(refId: string): Promise<void> {
    const rows = (await this.repo()
      .select()
      .where(Condition.attr<InboxItem>("refId").eq(refId))
      .execute(...this.args([]))) as InboxItem[];
    const open = rows.filter(
      (row) => row.refId === refId && row.status === "unread"
    );
    for (const row of open) {
      row.status = "read";
      row.readAt = Date.now();
      await this.repo().update(row, ...this.args([]));
    }
  }

  /**
   * @description Apply a read/unread transition to one item
   * @param {string} id - the item id.
   * @param {('read'|'unread')} status - the target state.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<InboxItemView>} the updated item.
   */
  private async setStatus(
    id: string,
    status: "read" | "unread",
    ...args: MaybeContextualArg<any>
  ): Promise<InboxItemView> {
    const row = await this.requireRow(id, ...args);
    if (row.status === status) return row.toView();
    row.status = status;
    if (status === "read") row.readAt = Date.now();
    else row.readAt = undefined;
    const repository =
      status === "unread"
        ? this.repo().override({ mergeForUpdate: false })
        : this.repo();
    const updated = await repository.update(row, ...this.args(args));
    return updated.toView();
  }

  /**
   * @description Load one item or raise the plugin's not-found error
   * @param {string} id - the item id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<InboxItem>} the persisted row.
   * @throws {InboxNotFoundError} when the row does not exist.
   */
  private async requireRow(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<InboxItem> {
    try {
      return await this.repo().read(id, ...this.args(args));
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new InboxNotFoundError(`Inbox item "${id}" was not found`);
      }
      throw new InboxError(error, "InboxReadError", 500);
    }
  }

  /**
   * @description Lazily resolve the model service used for persistence
   * @returns {ModelService<InboxItem>} the inbox item model service.
   */
  private repo(): ModelService<InboxItem> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        InboxItem,
        ModelService<InboxItem>
      >(InboxItem);
    }
    return this.persistence;
  }

  /**
   * @description Fall back to the attach-time context when no explicit one is passed
   * @param {MaybeContextualArg[]} args - the explicit contextual arguments.
   * @returns {any[]} the arguments to forward to persistence calls.
   */
  private args(args: MaybeContextualArg<any>[]): any[] {
    if (args.length) return args;
    return this.defaultContext === undefined ? [] : [this.defaultContext];
  }
}
