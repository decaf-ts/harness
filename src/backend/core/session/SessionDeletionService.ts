import "reflect-metadata";
import type { Stats } from "node:fs";
import { lstat, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  HarnessError,
  SessionNotFoundError,
  asHarnessError,
} from "../../../shared/errors";
import {
  DELEGATED_SESSION_ORIGINS,
  type Session,
} from "../../../shared/session/models";
import {
  SESSION_CHANGE_CHANNEL,
  type EventBus,
} from "../events/EventBus";
import {
  AttachmentService,
  collectAttachmentIds,
} from "../attachment/AttachmentService";
import type { DeliverableService } from "../deliverables/DeliverableService";
import type { GoalService } from "../goal/GoalService";
import type { GoalRoundDriverService } from "../goal/GoalRoundDriverService";
import type { InteractionService } from "../interaction/InteractionService";
import type { PermissionPresetService } from "../interaction/PermissionPresetService";
import { SessionSecretService } from "../interaction/SessionSecretService";
import { ScheduleService } from "../schedule/ScheduleService";
import {
  WORKSPACE_SESSION_DELETED_CHANNEL,
  WorkspaceRegistry,
} from "../workspace/WorkspaceRegistry";
import { SessionLogService } from "./SessionLogService";
import type { SpillStore } from "../tools/SpillStore";
import type { SessionQueryService } from "./SessionQueryService";
import type { TurnTrackingService } from "./turnTracking";
import {
  sessionFolderName,
  sessionWorkingDirectory,
} from "./working-directory";

/** Choices of one delete request. */
export interface SessionDeletionOptions {
  /** Stop what runs for the conversation instead of refusing with `409`. */
  stopActivity?: boolean;
}

/** Answer of deleting one conversation for good. */
export interface SessionDeletionResult {
  /** Conversation requested. */
  sessionId: string;
  /** Conversations removed by this call, the requested one first. */
  removed: string[];
}

/** The part of the workspace settings service the deletion reads. */
interface WorkspaceSettingsStore {
  conversationsDeletable(): Promise<boolean>;
}

/** Owner of stored rows of one conversation in the core. */
interface SessionOwnerService {
  deleteSession?(sessionId: string, ...args: any[]): Promise<void>;
  forgetSession?(sessionId: string, ...args: any[]): Promise<void> | void;
  readonly adapterAlias?: string | undefined;
}

interface DeleteSummary {
  events: number;
  attachments: number;
  delegated: number;
  removed: string[];
}

const TURN_WAIT_MS = 10_000;
const TURN_POLL_MS = 50;
// ponytail: per-session in-flight map only; a cross-process delete is not serialized
const SETTING_REFUSAL =
  "Deleting conversations for good is off in the workspace settings";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

/**
 * @description One owner of a conversation that lives in the core
 * @interface CoreSessionOwners
 * @category Session
 */
interface CoreSessionOwners {
  interactions?: InteractionService;
  permissions?: PermissionPresetService;
  deliverables?: DeliverableService;
  schedules?: ScheduleService;
  secrets?: SessionSecretService;
  goals?: GoalService;
  goalDriver?: GoalRoundDriverService;
  turnTracking?: TurnTrackingService;
  query?: SessionQueryService;
  spill?: SpillStore;
}

/**
 * @description Delete a conversation for good, in one place
 * @summary The single decider of a conversation deletion. The operation runs
 * one conversation at a time per id (a second call for the same one waits for
 * the first and gets its answer): it reads the workspace setting, archives the
 * conversation through {@link WorkspaceRegistry.archiveSession} (stopping what
 * runs when asked, or refusing `409` with the activity), waits at most 10 s
 * for the turn to end and the append queue to drain, deletes the delegated
 * conversations from the leaves up, dispatches `workspace/session-deleted` to
 * the owners that keep plugin rows and calls the core owners, removes the safe
 * session folder and forgets the registry marks, then removes the events and
 * the row through {@link SessionLogService.deleteSession} and tells the pages.
 * The row goes last so a stop at any point leaves something a second delete
 * finds; a failure after the archive leaves the conversation archived so a
 * second delete finishes the work.
 * @class SessionDeletionService
 * @extends Service
 * @category Session
 */
@service("harness-session-deletion")
export class SessionDeletionService extends Service {
  private readonly inFlight = new Map<string, Promise<SessionDeletionResult>>();

  constructor() {
    super();
  }

  /**
   * @description Delete one conversation for good
   * @summary A second call for the same conversation while the first runs
   * waits for it and returns its answer.
   * @param {string} sessionId - conversation to delete.
   * @param {SessionDeletionOptions} [options] - whether to stop running work.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<SessionDeletionResult>} the requested id and every removed
   * conversation, requested one first.
   * @throws {HarnessError} `403` when the setting is off or cannot be read,
   * `404` when the conversation is unknown everywhere, `409` with the activity
   * when work runs and `stopActivity` is not given.
   * @method
   * @memberOf SessionDeletionService
   */
  async deleteSession(
    sessionId: string,
    options: SessionDeletionOptions = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<SessionDeletionResult> {
    const existing = this.inFlight.get(sessionId);
    if (existing) return existing;
    const trimmed =
      typeof sessionId === "string" ? sessionId.trim() : "";
    const sessions = trimmed
      ? this.service<SessionLogService>("harness-sessions")
      : undefined;
    const releaseDeleting = sessions?.markDeleting(trimmed) ?? (() => undefined);
    const run = this.runDelete(sessionId, options, ...args);
    this.inFlight.set(sessionId, run);
    try {
      return await run;
    } finally {
      releaseDeleting();
      if (this.inFlight.get(sessionId) === run) this.inFlight.delete(sessionId);
    }
  }

  private async runDelete(
    sessionId: string,
    options: SessionDeletionOptions,
    ...args: MaybeContextualArg<any>[]
  ): Promise<SessionDeletionResult> {
    const { log } = (await this.logCtx(args, "deleteSession", true)).for(
      this.deleteSession
    );
    if (!(await this.deletionAllowed())) {
      throw new HarnessError(SETTING_REFUSAL, "ConversationDeletionDisabledError", 403);
    }
    if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
      throw new SessionNotFoundError("A session id is required");
    }
    const id = sessionId.trim();
    const sessions = this.requireService<SessionLogService>("harness-sessions");
    const registry = this.requireService<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    let session: Session | undefined;
    try {
      session = await sessions.getSession(id, ...args);
    } catch (error: unknown) {
      if (!(error instanceof SessionNotFoundError)) throw error;
      session = undefined;
    }
    if (!session) {
      if (await registry.namesSession(id, ...args)) {
        await this.finishFromStepSeven(id, undefined, log, ...args);
        log.info("Deleted conversation", {
          sessionId: id,
          events: 0,
          attachments: 0,
          delegated: 0,
        });
        return { sessionId: id, removed: [id] };
      }
      throw new SessionNotFoundError(`Session "${id}" was not found`);
    }
    const summary = await this.deleteExisting(
      session,
      options.stopActivity === true,
      log,
      new Set([id]),
      ...args
    );
    return {
      sessionId: id,
      removed: [id, ...summary.removed],
    };
  }

  private async deleteExisting(
    session: Session,
    stopActivity: boolean,
    log: { warn: (message: string, meta?: object) => void; info: (message: string, meta?: object) => void; debug: (message: string) => void },
    visited: Set<string>,
    ...args: MaybeContextualArg<any>[]
  ): Promise<DeleteSummary> {
    const id = session.sessionId;
    const sessions = this.requireService<SessionLogService>("harness-sessions");
    const registry = this.requireService<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    await registry.archiveSession(id, { stopActivity }, ...args);
    await this.waitForTurnToEnd(sessions, id, TURN_WAIT_MS, ...args);

    let events = 0;
    let attachments = 0;
    let delegated = 0;
    const removed: string[] = [];

    let all: Session[] = [];
    try {
      all = await sessions.listSessions(...args);
    } catch (error: unknown) {
      if (!(error instanceof SessionNotFoundError)) throw error;
    }
    const children = all.filter(
      (row) =>
        row.parentSessionId === id &&
        DELEGATED_SESSION_ORIGINS.has(row.origin ?? "")
    );
    for (const child of children) {
      if (visited.has(child.sessionId)) continue;
      visited.add(child.sessionId);
      let childSummary: DeleteSummary;
      try {
        childSummary = await this.deleteExisting(
          child,
          true,
          log,
          visited,
          ...args
        );
      } catch (error: unknown) {
        let childExists = true;
        try {
          await sessions.getSession(child.sessionId, ...args);
        } catch (readError: unknown) {
          if (readError instanceof SessionNotFoundError) childExists = false;
          else throw readError;
        }
        if (childExists) throw error;
        if (await registry.namesSession(child.sessionId, ...args)) {
          await this.finishFromStepSeven(child.sessionId, undefined, log, ...args);
          delegated += 1;
          removed.push(child.sessionId);
        }
        continue;
      }
      events += childSummary.events;
      attachments += childSummary.attachments;
      delegated += 1 + childSummary.delegated;
      removed.push(child.sessionId, ...childSummary.removed);
    }

    const owned = await this.removeOwners(session, log, ...args);
    attachments += owned.attachments;

    await this.dispatchDeletedOwners(id, log, ...args);

    await this.removeSessionFolder(session, ...args);
    await registry.forgetSession(id, ...args);
    let deleted: { events: number };
    try {
      deleted = await sessions.deleteSession(id, ...args);
    } catch (error: unknown) {
      try {
        await registry.archiveSession(id, { stopActivity: false }, ...args);
      } catch (restoreError: unknown) {
        log.warn(
          `Could not leave session "${id}" archived after a failed delete`,
          { sessionId: id, error: messageOf(restoreError) }
        );
      }
      throw error;
    }
    events += deleted.events;
    await this.announceDeleted(id, log, ...args);
    log.info("Deleted conversation", {
      sessionId: id,
      events,
      attachments,
      delegated,
    });
    return { events, attachments, delegated, removed };
  }

  private async waitForTurnToEnd(
    sessions: SessionLogService,
    sessionId: string,
    budgetMs: number,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const agents = this.service<{ isBusy?: (id: string) => boolean }>(
      "harness-agents"
    );
    const running = (): boolean =>
      sessions.isTurnRunning(sessionId) || Boolean(agents?.isBusy?.(sessionId));
    const deadline = Date.now() + budgetMs;
    for (;;) {
      if (!running()) {
        try {
          await sessions.flush(sessionId, ...args);
        } catch (error: unknown) {
          if (!(error instanceof SessionNotFoundError)) throw error;
        }
        if (!running()) return;
      }
      const left = deadline - Date.now();
      if (left <= 0) return;
      await sleep(Math.min(TURN_POLL_MS, left));
    }
  }

  private async removeOwners(
    session: Session,
    log: { warn: (message: string, meta?: object) => void },
    ...args: MaybeContextualArg<any>[]
  ): Promise<{ attachments: number }> {
    const id = session.sessionId;
    let attachmentsRemoved = 0;
    const attachments = this.readyService<AttachmentService>("harness-attachments");
    if (attachments) {
      await this.runCoreOwner("attachments", id, log, async () => {
        const sessions = this.requireService<SessionLogService>("harness-sessions");
        const events = await sessions.history(id, ...args);
        const cited = new Set<string>();
        for (const event of events) collectAttachmentIds(event.payload, cited);
        if (cited.size > 0) {
          const elsewhere = await this.citedElsewhere(sessions, id, cited, ...args);
          for (const attachmentId of cited) {
            if (elsewhere.has(attachmentId)) continue;
            if (await attachments.deleteUnscoped(attachmentId, ...args)) {
              attachmentsRemoved += 1;
            }
          }
        }
        await attachments.removeSessionView(id);
      });
    }
    const core = this.coreOwners();
    if (core.spill) {
      await this.runCoreOwner("spill", id, log, () =>
        core.spill!.deleteSession(id, ...args)
      );
    }
    if (core.interactions) {
      await this.runCoreOwner("interactions", id, log, () =>
        core.interactions!.deleteSession!(id, ...args)
      );
    }
    if (core.permissions) {
      await this.runCoreOwner("permission", id, log, () =>
        Promise.resolve(core.permissions!.forgetSession!(id, ...args))
      );
    }
    if (core.deliverables) {
      await this.runCoreOwner("deliverables", id, log, () =>
        core.deliverables!.deleteSession!(id, ...args)
      );
    }
    if (core.schedules) {
      await this.runCoreOwner("schedules", id, log, () =>
        core.schedules!.deleteSession!(id, ...args)
      );
    }
    if (core.secrets) {
      await this.runCoreOwner("secrets", id, log, () => {
        core.secrets!.forget(id);
      });
    }
    if (core.goals) {
      await this.runCoreOwner("goals", id, log, () => {
        core.goals!.forgetSession(id);
      });
    }
    if (core.goalDriver) {
      await this.runCoreOwner("goal-driver", id, log, () => {
        core.goalDriver!.forgetSession(id);
      });
    }
    if (core.turnTracking) {
      await this.runCoreOwner("turn-tracking", id, log, () => {
        core.turnTracking!.forgetSession(id);
      });
    }
    if (core.query) {
      await this.runCoreOwner("session-query", id, log, () => {
        core.query!.forgetSession(id);
      });
    }
    return { attachments: attachmentsRemoved };
  }

  private coreOwners(): CoreSessionOwners {
    return {
      interactions: this.readyService<InteractionService>("harness-interactions"),
      permissions: this.readyService<PermissionPresetService>("harness-permissions"),
      deliverables: this.readyService<DeliverableService>("harness-deliverables"),
      schedules: this.scheduleService(),
      secrets: this.service<SessionSecretService>("harness-session-secrets"),
      goals: this.service<GoalService>("harness-goals"),
      goalDriver: this.service<GoalRoundDriverService>("harness-goal-round-driver"),
      turnTracking: this.service<TurnTrackingService>("harness-turn-tracking"),
      query: this.service<SessionQueryService>("harness-session-query"),
      spill: this.service<SpillStore>("harness-spill-store"),
    };
  }

  private async citedElsewhere(
    sessions: SessionLogService,
    sessionId: string,
    cited: Set<string>,
    ...args: MaybeContextualArg<any>[]
  ): Promise<Set<string>> {
    const elsewhere = new Set<string>();
    const rows = await sessions.listSessions(...args);
    for (const row of rows) {
      if (row.sessionId === sessionId) continue;
      const history = await sessions.history(row.sessionId, ...args);
      const ids = new Set<string>();
      for (const event of history) {
        if (event.type !== "user/message") continue;
        collectAttachmentIds(event.payload, ids);
      }
      for (const id of ids) {
        if (cited.has(id)) elsewhere.add(id);
      }
    }
    return elsewhere;
  }

  private async runCoreOwner(
    name: string,
    sessionId: string,
    log: { warn: (message: string, meta?: object) => void },
    task: () => Promise<void> | void
  ): Promise<void> {
    try {
      await task();
    } catch (error: unknown) {
      log.warn(`Session deletion: owner "${name}" failed for "${sessionId}"`, {
        sessionId,
        owner: name,
        error: messageOf(error),
      });
      throw asHarnessError(
        error,
        `Session deletion: owner "${name}" failed for "${sessionId}"`,
        "SessionDeletionError"
      );
    }
  }

  private async dispatchDeletedOwners(
    sessionId: string,
    log: { warn: (message: string, meta?: object) => void },
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const bus = this.service<EventBus>("harness-event-bus");
    if (!bus) return;
    try {
      await bus.dispatch(
        WORKSPACE_SESSION_DELETED_CHANNEL,
        { sessionId },
        ...args
      );
    } catch (error: unknown) {
      log.warn(`Session deletion: a plugin owner failed for "${sessionId}"`, {
        sessionId,
        error: messageOf(error),
      });
    }
  }

  private async finishFromStepSeven(
    sessionId: string,
    session: Session | undefined,
    log: { warn: (message: string, meta?: object) => void; debug: (message: string) => void },
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const registry = this.requireService<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    await this.removeSessionFolderById(sessionId, session, ...args);
    await registry.forgetSession(sessionId, ...args);
    await this.announceDeleted(sessionId, log, ...args);
    log.debug(`Finished deleting session "${sessionId}"`);
  }

  private async announceDeleted(
    sessionId: string,
    log: { warn: (message: string, meta?: object) => void },
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const bus = this.service<EventBus>("harness-event-bus");
    if (!bus) return;
    try {
      await bus.dispatch(
        SESSION_CHANGE_CHANNEL,
        { type: "deleted", sessionId },
        ...args
      );
    } catch (error: unknown) {
      log.warn(`Could not announce the deletion of "${sessionId}"`, {
        sessionId,
        error: messageOf(error),
      });
    }
  }

  private async workspaceRootFor(
    session: Session | undefined,
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<string | undefined> {
    const registry = this.requireService<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    const workspaceId = session?.workspaceId?.trim();
    if (workspaceId) {
      try {
        return await registry.requireRoot(workspaceId);
      } catch {
        // Fall through to the registry membership record.
      }
    }
    try {
      const baseline = await registry.baseline(...args);
      const item = baseline.items.find((row) =>
        row.sessionIds.includes(sessionId)
      );
      if (item?.path) {
        try {
          return await registry.requireRoot(item.workspaceId);
        } catch {
          return item.path;
        }
      }
    } catch {
      // A registry without workspaces gives no folder.
    }
    const tools = this.service<{
      settings?: () => { workspaceRoot?: string };
    }>("harness-tools");
    try {
      const configured = tools?.settings?.().workspaceRoot;
      if (typeof configured === "string" && configured.length > 0) {
        return configured;
      }
    } catch {
      // No configured tool root: nothing to remove.
    }
    return undefined;
  }

  private async removeSessionFolder(
    session: Session,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    await this.removeSessionFolderById(session.sessionId, session, ...args);
  }

  private async removeSessionFolderById(
    sessionId: string,
    session: Session | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const root = await this.workspaceRootFor(session, sessionId, ...args);
    if (!root) return;
    const name = sessionFolderName(sessionId);
    if (!name || /^\.+$/.test(name)) return;
    const resolvedRoot = resolve(root);
    const folder = resolve(sessionWorkingDirectory(sessionId, resolvedRoot));
    const sessions = this.requireService<SessionLogService>("harness-sessions");
    const all = await sessions.listSessions(...args);
    for (const row of all) {
      if (row.sessionId === sessionId) continue;
      if (sessionFolderName(row.sessionId) !== name) continue;
      const otherRoot = await this.workspaceRootFor(row, row.sessionId, ...args);
      if (!otherRoot || resolve(otherRoot) === resolvedRoot) return;
    }
    let current = resolvedRoot;
    let last: Stats | undefined;
    for (const part of [".harness", "sessions", name]) {
      current = join(current, part);
      try {
        last = await lstat(current);
      } catch (error: unknown) {
        const code = (error as NodeJS.ErrnoException)?.code;
        if (code === "ENOENT" || code === "ENOTDIR") return;
        throw error;
      }
      if (last.isSymbolicLink()) return;
    }
    if (!last?.isDirectory()) return;
    await rm(folder, { recursive: true, force: true });
  }

  private async deletionAllowed(): Promise<boolean> {
    try {
      const settings = Service.get<WorkspaceSettingsStore & Service>(
        "harness-workspace-settings"
      );
      return (await settings.conversationsDeletable()) === true;
    } catch {
      return false;
    }
  }

  private requireService<T>(key: string): T {
    const found = this.service<T>(key);
    if (!found) {
      throw new HarnessError(
        `Service "${key}" is not available`,
        "SessionDeletionUnavailableError",
        503
      );
    }
    return found;
  }

  private service<T>(key: string): T | undefined {
    try {
      return Service.get<T & Service>(key) as T | undefined;
    } catch {
      return undefined;
    }
  }

  private readyService<T extends SessionOwnerService>(key: string): T | undefined {
    const found = this.service<T>(key);
    if (!found) return undefined;
    const alias = (found as unknown as { adapterAlias?: string }).adapterAlias;
    if (alias === undefined) return undefined;
    return found;
  }

  /** The schedule service is bound to its task handler rather than a service key. */
  private scheduleService(): ScheduleService | undefined {
    try {
      const active = ScheduleService.current();
      if (active?.adapterAlias) return active;
    } catch {
      // No active schedule service in this process.
    }
    return this.readyService<ScheduleService>("harness-schedule");
  }
}
