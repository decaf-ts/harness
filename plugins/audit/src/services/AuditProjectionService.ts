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
  AuditCategory,
  AuditDraft,
  AuditEntryView,
  AuditListFilter,
  AuditSeverity,
  EventBusLike,
} from "../contracts";
import { AuditError, AuditNotFoundError } from "../errors";
import {
  AuditEntry,
  matchesAuditFilter,
} from "../models/audit-entry.model";

const log = Logging.for("HarnessAuditProjection");

const SESSION_EVENT_CHANNEL = "session/event";
const WORKFLOW_RUN_CHANNEL = "workflow/run";
const TEAM_TASK_CHANGE_CHANNEL = "team/task/change";
const PLUGIN_CATALOG_CHANNEL = "plugin.catalog";
const WORKSPACE_REGISTRY_CHANNEL = "workspace/registry";
const AI_FALLBACK_CHANNEL = "ai/fallback";
const PERMISSION_PRESET_CHANNEL = "permission-presets/changed";
const SKILLS_CHANGE_CHANNEL = "skills/change";
const SYSTEM_PROMPT_CHANGE_CHANNEL = "system-prompt/change";
const GOAL_CHANGED_CHANNEL = "goal/changed";
const CHANGE_RECORDED_CHANNEL = "change/recorded";

const DEFAULT_MAX_ROWS = 10_000;
const PRUNE_EVERY = 64;

/**
 * @description Count summary for the audit rail badge
 * @interface AuditCount
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface AuditCount {
  /** Total entries matching the filter. */
  readonly total: number;
  /** Entries grouped by category. */
  readonly byCategory: Record<string, number>;
}

/**
 * @description Dependencies the projection service subscribes with
 * @interface AuditProjectionDeps
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface AuditProjectionDeps {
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
 * @description Reduce an arbitrary projected error to a bounded, non-sensitive label
 * @summary Never stores or echoes the raw, unbounded error text. It keeps only
 * the error name (or `name/code` when a machine-readable code is present) plus
 * the character length, so workflow failures cannot leak messages or stack
 * fragments into the persisted audit trail.
 * @param {unknown} value - the raw error, or anything the event carried.
 * @returns {string | undefined} the bounded label, or `undefined` when there is
 * no error.
 * @function boundedError
 * @category Plugins
 * @memberOf module:harness-audit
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
 * @description Resolve the configured retention cap for the audit trail
 * @summary Reads `HARNESS_AUDIT_MAX_ROWS`, falling back to
 * {@link DEFAULT_MAX_ROWS} when it is unset, non-numeric, or not positive. The
 * cap is enforced by {@link prune}.
 * @returns {number} the maximum number of persisted audit rows.
 * @function retentionLimit
 * @category Plugins
 * @memberOf module:harness-audit
 */
function retentionLimit(): number {
  const parsed = Number(process.env.HARNESS_AUDIT_MAX_ROWS);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_MAX_ROWS;
}

/**
 * @description Build the repository condition for an audit list/count filter
 * @summary Pushes category, action, session, and `at` range constraints into
 * the repository query so scans are bounded by equality/range predicates
 * instead of loading the whole trail. Returns `undefined` when the filter is
 * empty. The remaining in-memory {@link matchesAuditFilter} check stays as a
 * defensive backstop.
 * @param {AuditListFilter} filter - the requested filter.
 * @returns {Condition<AuditEntry> | undefined} the combined condition, or
 * `undefined` when nothing was requested.
 * @function auditCondition
 * @category Plugins
 * @memberOf module:harness-audit
 */
function auditCondition(
  filter: AuditListFilter
): Condition<AuditEntry> | undefined {
  let condition: Condition<AuditEntry> | undefined;
  const add = (next: Condition<AuditEntry>) => {
    condition = condition ? condition.and(next) : next;
  };
  if (filter.category) {
    add(Condition.attr<AuditEntry>("category").eq(filter.category));
  }
  if (filter.action) {
    add(Condition.attr<AuditEntry>("action").eq(filter.action));
  }
  if (filter.sessionId) {
    add(Condition.attr<AuditEntry>("sessionId").eq(filter.sessionId));
  }
  if (filter.since !== undefined) {
    add(Condition.attr<AuditEntry>("at").gte(filter.since));
  }
  if (filter.until !== undefined) {
    add(Condition.attr<AuditEntry>("at").lte(filter.until));
  }
  return condition;
}

function sessionCategory(type: string): AuditCategory {
  if (type.startsWith("interaction/")) return "interaction";
  if (type.startsWith("permission/")) return "permission";
  return "session";
}

function sessionSummary(event: Record<string, any>): string {
  const type = str(event.type) ?? "session/event";
  const payload = record(event.payload) ?? {};
  switch (type) {
    case "session/created":
      return "Session created";
    case "session/updated":
      return "Session updated";
    case "turn/start":
      return "Turn started";
    case "turn/end":
      return `Turn ${str(payload.status) ?? "ended"}${
        payload.finishReason ? ` (${str(payload.finishReason)})` : ""
      }`;
    case "tool/call":
      return `Tool call ${str(record(payload.call)?.name) ?? ""}`.trim();
    case "tool/result":
      return `Tool result ${str(record(payload.result)?.name) ?? ""}`.trim();
    case "interaction/approval":
    case "interaction/question":
    case "interaction/decision":
    case "interaction/answer":
    case "interaction/cancelled": {
      const interaction = record(payload.interaction);
      return `${str(interaction?.kind) ?? "interaction"} ${
        str(interaction?.status) ?? "event"
      }`;
    }
    default:
      return type;
  }
}

function draftFromSessionEvent(value: unknown): AuditDraft | undefined {
  const event = record(value);
  if (!event) return undefined;
  const type = str(event.type);
  if (!type) return undefined;
  const sessionId = str(event.sessionId);
  const payload = record(event.payload) ?? {};
  const interaction = record(payload.interaction);
  const refId =
    str(interaction?.id) ??
    str(payload.turnId) ??
    str(record(payload.call)?.id);
  return {
    category: sessionCategory(type),
    action: type,
    summary: sessionSummary(event),
    ...(sessionId ? { sessionId } : {}),
    ...(refId ? { refId } : {}),
    details: {
      ...(typeof event.seq === "number" ? { seq: event.seq } : {}),
      ...(payload.status ? { status: payload.status } : {}),
      ...(payload.finishReason ? { finishReason: payload.finishReason } : {}),
    },
    at: typeof event.ts === "number" ? event.ts : Date.now(),
  };
}

/**
 * @description Classify a workflow run frame into an audit draft
 * @summary Failed runs are recorded at `error` severity and carry a bounded
 * {@link boundedError} label under `details.error` (never the raw error text);
 * completed runs are `success` and everything else is `info`.
 * @param {unknown} value - the workflow-run event payload.
 * @returns {AuditDraft | undefined} the draft, or `undefined` for a non-object.
 * @function draftFromWorkflowRun
 * @category Plugins
 * @memberOf module:harness-audit
 */
function draftFromWorkflowRun(value: unknown): AuditDraft | undefined {
  const payload = record(value);
  if (!payload) return undefined;
  const type = str(payload.type) ?? "workflow/run";
  const status = str(payload.status);
  const failed = status === "failed" || status === "error";
  const severity: AuditSeverity = failed
    ? "error"
    : status === "completed"
      ? "success"
      : "info";
  const workflowId = str(payload.workflowId);
  const runId = str(payload.runId);
  const error = boundedError(payload.error);
  return {
    category: "workflow",
    action: type,
    summary: `Workflow ${workflowId ?? "run"} ${status ?? type}`,
    ...(runId ? { refId: runId } : {}),
    severity,
    details: {
      ...(workflowId ? { workflowId } : {}),
      ...(runId ? { runId } : {}),
      ...(status ? { status } : {}),
      ...(error ? { error } : {}),
    },
    at: Date.now(),
  };
}

function draftFromTeamTaskChange(value: unknown): AuditDraft | undefined {
  const change = record(value);
  const task = record(change?.task);
  if (!task) return undefined;
  const status = str(task.status) ?? "changed";
  const subject = str(task.subject) ?? str(task.id) ?? "team task";
  return {
    category: "task",
    action: `team/task/${status}`,
    summary: `Team task ${status}: ${subject}`,
    ...(str(task.id) ? { refId: str(task.id) } : {}),
    details: {
      ...(str(task.teamId) ? { teamId: str(task.teamId) } : {}),
      ...(typeof task.revision === "number"
        ? { revision: task.revision }
        : {}),
      status,
    },
    at: Date.now(),
  };
}

function draftFromPluginCatalog(value: unknown): AuditDraft | undefined {
  const change = record(value);
  if (!change) return undefined;
  const rev = typeof change.rev === "number" ? change.rev : undefined;
  const ids = record(change.ids) ?? {};
  return {
    category: "plugin",
    action: "plugin.catalog.changed",
    summary: `Plugin catalog revision ${rev ?? "?"}`,
    details: {
      ...(rev !== undefined ? { rev } : {}),
      added: Array.isArray(ids.added) ? ids.added.length : 0,
      updated: Array.isArray(ids.updated) ? ids.updated.length : 0,
      removed: Array.isArray(ids.removed) ? ids.removed.length : 0,
    },
    at: Date.now(),
  };
}

function draftFromWorkspaceRegistry(value: unknown): AuditDraft | undefined {
  const frame = record(value);
  if (!frame) return undefined;
  const type = str(frame.type) ?? "change";
  const workspaceId =
    str(frame.workspaceId) ?? str(record(frame.workspace)?.workspaceId);
  return {
    category: "workspace",
    action: `workspace/${type}`,
    summary: `Workspace ${type}`,
    ...(workspaceId ? { refId: workspaceId } : {}),
    details: { type },
    at: Date.now(),
  };
}

function draftFromAiFallback(value: unknown): AuditDraft | undefined {
  const payload = record(value);
  if (!payload) return undefined;
  const from = record(payload.from);
  const to = record(payload.to);
  return {
    category: "ai",
    action: "ai/routing-fallback",
    summary: `Model routing fallback: ${str(from?.provider) ?? "?"}/${
      str(from?.model) ?? "?"
    } -> ${str(to?.provider) ?? "?"}/${str(to?.model) ?? "?"}`,
    severity: "warning",
    details: {
      ...(str(payload.reason) ? { reason: str(payload.reason) } : {}),
      ...(str(payload.requestedRole)
        ? { requestedRole: str(payload.requestedRole) }
        : {}),
      ...(str(payload.agentId) ? { agentId: str(payload.agentId) } : {}),
      ...(str(payload.blockId) ? { blockId: str(payload.blockId) } : {}),
    },
    at: typeof payload.at === "number" ? payload.at : Date.now(),
  };
}

function draftFromPermissionPreset(value: unknown): AuditDraft | undefined {
  const payload = record(value);
  if (!payload) return undefined;
  const preset = str(payload.preset);
  return {
    category: "permission",
    action: "permission/preset-changed",
    summary: `Permission preset set to ${preset ?? "?"}`,
    ...(str(payload.sessionId) ? { sessionId: str(payload.sessionId) } : {}),
    details: {
      ...(preset ? { preset } : {}),
      ...(str(payload.sandbox) ? { sandbox: str(payload.sandbox) } : {}),
      ...(str(payload.approval) ? { approval: str(payload.approval) } : {}),
    },
    at: Date.now(),
  };
}

function draftFromSkillsChange(value: unknown): AuditDraft | undefined {
  const payload = record(value);
  if (!payload) return undefined;
  const revision =
    typeof payload.revision === "number" ? payload.revision : undefined;
  return {
    category: "skills",
    action: "skills/changed",
    summary: `Skill catalog revision ${revision ?? "?"}`,
    details: {
      ...(revision !== undefined ? { revision } : {}),
      providers: Array.isArray(payload.providers) ? payload.providers.length : 0,
    },
    at: Date.now(),
  };
}

function draftFromSystemPromptChange(): AuditDraft {
  return {
    category: "prompt",
    action: "system-prompt/changed",
    summary: "System prompt changed",
    at: Date.now(),
  };
}

function draftFromChange(value: unknown): AuditDraft | undefined {
  const payload = record(value);
  if (!payload) return undefined;
  const subject = str(payload.subject) ?? "project";
  const action = str(payload.action) ?? "changed";
  const fields = new Set<string>();
  for (const part of [record(payload.before), record(payload.after)]) {
    if (!part) continue;
    for (const key of Object.keys(part)) fields.add(key);
  }
  return {
    category: "change",
    action: `${subject}/${action}`,
    summary: `${subject} ${action}`,
    ...(str(payload.by) ? { actor: str(payload.by) } : {}),
    ...(str(payload.subjectId) ? { refId: str(payload.subjectId) } : {}),
    details: { fields: [...fields] },
    at: typeof payload.at === "number" ? payload.at : Date.now(),
  };
}

function draftFromGoalChanged(value: unknown): AuditDraft | undefined {
  const payload = record(value);
  if (!payload) return undefined;
  const operation = str(payload.operation) ?? "changed";
  const ref = record(payload.ref);
  const goal = record(payload.goal);
  return {
    category: "goal",
    action: `goal/${operation}`,
    summary: `Goal ${operation}${str(goal?.title) ? `: ${str(goal?.title)}` : ""}`,
    ...(str(payload.sessionId) ? { sessionId: str(payload.sessionId) } : {}),
    ...(str(ref?.id) ? { refId: str(ref?.id) } : {}),
    details: { operation },
    at: Date.now(),
  };
}

/**
 * @description Projects core events into an append-only audit trail
 * @summary Registered as `harness-audit-projection`. The bundle calls
 * {@link attach} with the plugin-scoped event bus; every subscription is a
 * reversible effect. Handlers never throw into the core dispatch — a projection
 * failure is logged and swallowed. The service only appends rows; reads back
 * the `/audit` controller and there is no update/delete path here.
 * @class AuditProjectionService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { AuditProjectionService } from "@decaf-ts/harness-audit";
 *
 * const audit = Service.get<AuditProjectionService>("harness-audit-projection");
 * console.log((await audit.count()).total);
 * ```
 */
@service("harness-audit-projection")
export class AuditProjectionService extends Service {
  private persistence?: ModelService<AuditEntry>;
  private disposers: Array<() => void> = [];
  private inFlight = new Set<Promise<void>>();
  private defaultContext?: unknown;
  private appends = 0;

  constructor() {
    super();
  }

  /**
   * @description Subscribe the projection to the core event channels
   * @summary Idempotent: a second call first detaches the previous
   * subscriptions. Each of the eleven channel registrations is a reversible effect
   * managed by the caller; sessions, workflows, team tasks, plugin catalog,
   * workspace registry, AI fallback, permission presets, skills, system prompt,
   * goal changes and change records each map to an audit classifier.
   * @param {AuditProjectionDeps} deps - the bus and trailing context.
   * @returns {void}
   */
  attach(deps: AuditProjectionDeps): void {
    this.detach();
    this.defaultContext = deps.context;
    const bind = (
      channel: string,
      classify: (payload: unknown) => AuditDraft | undefined,
      description: string
    ) => {
      try {
        const dispose = deps.bus.register(
          channel,
          "emit",
          async (payload: unknown) => {
            const task = (async () => {
              try {
                const draft = classify(payload);
                if (draft) await this.append(draft);
              } catch (error: unknown) {
                log.warn(`Audit projection failed for "${channel}"`, {
                  error: error instanceof Error ? error.message : String(error),
                });
              }
            })();
            this.inFlight.add(task);
            try {
              await task;
            } finally {
              this.inFlight.delete(task);
            }
          },
          deps.context,
          { description }
        );
        this.disposers.push(dispose);
      } catch (error: unknown) {
        log.warn(`Audit could not subscribe to "${channel}"`, {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };

    bind(
      SESSION_EVENT_CHANNEL,
      draftFromSessionEvent,
      "Projects durable session events into the append-only audit trail."
    );
    bind(
      WORKFLOW_RUN_CHANNEL,
      draftFromWorkflowRun,
      "Projects workflow run frames into the append-only audit trail."
    );
    bind(
      TEAM_TASK_CHANGE_CHANNEL,
      draftFromTeamTaskChange,
      "Projects team task changes into the append-only audit trail."
    );
    bind(
      PLUGIN_CATALOG_CHANNEL,
      draftFromPluginCatalog,
      "Records plugin catalog revisions in the audit trail."
    );
    bind(
      WORKSPACE_REGISTRY_CHANNEL,
      draftFromWorkspaceRegistry,
      "Records workspace registry changes in the audit trail."
    );
    bind(
      AI_FALLBACK_CHANNEL,
      draftFromAiFallback,
      "Records AI provider fallback events in the audit trail."
    );
    bind(
      PERMISSION_PRESET_CHANNEL,
      draftFromPermissionPreset,
      "Records permission preset changes in the audit trail."
    );
    bind(
      SKILLS_CHANGE_CHANNEL,
      draftFromSkillsChange,
      "Records skill catalog changes in the audit trail."
    );
    bind(
      SYSTEM_PROMPT_CHANGE_CHANNEL,
      () => draftFromSystemPromptChange(),
      "Records system prompt changes in the audit trail."
    );
    bind(
      GOAL_CHANGED_CHANNEL,
      draftFromGoalChanged,
      "Records goal changes in the audit trail."
    );
    bind(
      CHANGE_RECORDED_CHANNEL,
      draftFromChange,
      "Records project and budget changes in the audit trail."
    );
    log.info("Audit projection attached", {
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
        log.warn("Failed to unwind an audit subscription", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * @description Wait until the audit appends already in flight are written
   * @summary The unsubscribe of {@link detach} does not stop an append that
   * started before it; the bundle's effect awaits this drain so a closing
   * server does not leave an audit write behind.
   * @returns {Promise<void>} resolves when no append is in flight.
   */
  async drain(): Promise<void> {
    while (this.inFlight.size) {
      await Promise.allSettled([...this.inFlight]);
    }
  }

  /**
   * @description List audit entries, newest first
   * @summary Pushes the filter ({@link auditCondition}), `at`-descending order,
   * and the `limit` into the repository query so the scan is bounded, then
   * applies {@link matchesAuditFilter} as a defensive in-memory backstop.
   * @param {AuditListFilter} [filter] - optional filter.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<AuditEntryView[]>} the matching entries.
   */
  async list(
    filter: AuditListFilter = {},
    ...args: MaybeContextualArg<any>
  ): Promise<AuditEntryView[]> {
    const { log: logger } = (await this.logCtx(args, "list", true)).for(
      this.list
    );
    const limit =
      typeof filter.limit === "number" && filter.limit > 0
        ? Math.floor(filter.limit)
        : undefined;
    const condition = auditCondition(filter);
    const selected = this.repo().select();
    const filtered = condition ? selected.where(condition) : selected;
    const ordered = filtered.orderBy("at", OrderDirection.DSC);
    const bounded = limit !== undefined ? ordered.limit(limit) : ordered;
    const rows = (await bounded.execute(...this.args(args))) as AuditEntry[];
    const views = rows
      .filter((row) => matchesAuditFilter(row, filter))
      .map((row) => row.toView());
    logger.debug(`Listed ${views.length} audit entry(s)`);
    return views;
  }

  /**
   * @description Read one audit entry
   * @param {string} id - the entry id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<AuditEntryView>} the entry.
   * @throws {AuditNotFoundError} when the entry does not exist.
   */
  async get(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AuditEntryView> {
    try {
      const row = await this.repo().read(id, ...this.args(args));
      return row.toView();
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new AuditNotFoundError(`Audit entry "${id}" was not found`);
      }
      throw new AuditError(error, "AuditReadError", 500);
    }
  }

  /**
   * @description Count audit entries for the rail badge
   * @param {AuditListFilter} [filter] - optional filter.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @returns {Promise<AuditCount>} the total and per-category split.
   */
  async count(
    filter: AuditListFilter = {},
    ...args: MaybeContextualArg<any>
  ): Promise<AuditCount> {
    const condition = auditCondition(filter);
    const selected = this.repo().select();
    const filtered = condition ? selected.where(condition) : selected;
    const rows = (await filtered.execute(...this.args(args))) as AuditEntry[];
    const matching = rows.filter((row) => matchesAuditFilter(row, filter));
    const byCategory: Record<string, number> = {};
    for (const row of matching) {
      byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;
    }
    return { total: matching.length, byCategory };
  }

  /**
   * @description Append one projected entry to the trail
   * @param {AuditDraft} draft - the projection draft to store.
   * @returns {Promise<void>} resolves once the row is created.
   * @throws {AuditError} when the persistence write fails.
   */
  private async append(draft: AuditDraft): Promise<void> {
    const row = new AuditEntry({
      id: randomUUID(),
      at: draft.at ?? Date.now(),
      category: draft.category,
      action: draft.action,
      summary: draft.summary,
      ...(draft.actor !== undefined ? { actor: draft.actor } : {}),
      ...(draft.sessionId !== undefined ? { sessionId: draft.sessionId } : {}),
      ...(draft.refId !== undefined ? { refId: draft.refId } : {}),
      ...(draft.severity !== undefined ? { severity: draft.severity } : {}),
      ...(draft.details !== undefined ? { details: draft.details } : {}),
    });
    try {
      await this.repo().create(row, ...this.args([]));
    } catch (error: unknown) {
      throw new AuditError(error, "AuditProjectionWriteError", 500);
    }
    this.appends += 1;
    if (this.appends % PRUNE_EVERY === 0) await this.prune();
  }

  /**
   * @description Trim the audit trail back to the configured retention cap
   * @summary Runs every {@link PRUNE_EVERY} appends. When the row count exceeds
   * {@link retentionLimit}, it selects the oldest rows (ascending `at`, bounded
   * to the overflow) and deletes them, keeping at most `HARNESS_AUDIT_MAX_ROWS`
   * rows. Failures are logged and swallowed so a prune error never blocks the
   * append path.
   * @returns {Promise<void>} resolves once the trail is within the cap.
   * @memberOf module:harness-audit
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
        .orderBy("at", OrderDirection.ASC)
        .limit(total - cap)
        .execute(...this.args([]))) as AuditEntry[];
      for (const row of oldest) {
        await this.repo().delete(row.id, ...this.args([]));
      }
      log.debug(`Pruned ${oldest.length} audit entry(s) beyond ${cap}`);
    } catch (error: unknown) {
      log.warn("Audit retention prune failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * @description Lazily resolve the model service used for persistence
   * @returns {ModelService<AuditEntry>} the audit entry model service.
   */
  private repo(): ModelService<AuditEntry> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        AuditEntry,
        ModelService<AuditEntry>
      >(AuditEntry);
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
