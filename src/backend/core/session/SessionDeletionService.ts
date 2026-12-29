import "reflect-metadata";
import type { Stats } from "node:fs";
import { lstat, realpath, rm } from "node:fs/promises";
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
import type { DeletingSession } from "../workspace/models";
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
  /** Refuse with `409` when the conversation is no longer archived, such as one restored while a list was being deleted. */
  archivedOnly?: boolean;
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

/** The part of the logger the steps of a deletion use. */
interface DeletionLog {
  warn(message: string, meta?: object): void;
  info(message: string, meta?: object): void;
}

const TURN_WAIT_MS = 10_000;
const TURN_POLL_MS = 50;
const SETTING_REFUSAL =
  "Deleting conversations for good is off in the workspace settings";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isDelegated(session: Session): boolean {
  return DELEGATED_SESSION_ORIGINS.has(session.origin ?? "");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

/**
 * @description Delete a conversation for good, in one place
 * @summary The single decider of a conversation deletion, one at a time in the
 * process. It never guesses what to remove: it reads the workspace setting,
 * then establishes the conversations of the delete, the one asked for and its
 * delegated descendants by the parent their rows name. Each one is archived
 * through {@link WorkspaceRegistry.archiveSession} (stopping what runs when
 * asked, or refusing `409` with the activity), and its turn is waited for, at
 * most 10 s; meanwhile it can gain no child, fork or neighbour of its folder.
 *
 * {@link WorkspaceRegistry.recordDeletion} then stores exactly these ids, and
 * {@link SessionLogService.closeSession} refuses every later write for them.
 * Only after that is something removed, from the leaves up: what the core
 * owners keep, what the plugins keep (`workspace/session-deleted`), the session
 * folder, the events and the row, which goes last. The record, the archived
 * mark and the other marks leave together at the end. After a stop at any point
 * the conversation is archived, and the next delete of it goes on from the
 * record: a conversation without a row has nothing left but its marks, which
 * {@link SessionDeletionService.finishCutDeletions} removes at the next start.
 * @class SessionDeletionService
 * @extends Service
 * @category Session
 */
@service("harness-session-deletion")
export class SessionDeletionService extends Service {
  private readonly inFlight = new Map<string, Promise<SessionDeletionResult>>();
  // ponytail: one deletion at a time in the process; one by tree if many at once ever matter.
  // A second process on the same data root is not serialized.
  private turn: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Delete one conversation for good
   * @summary A second call for the same conversation while the first runs
   * waits for it and returns its answer. A conversation that the delete of its
   * parent removed while this call waited is answered as removed.
   * @param {string} sessionId - conversation to delete.
   * @param {SessionDeletionOptions} [options] - whether to stop running work.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<SessionDeletionResult>} the requested id and every removed
   * conversation, requested one first.
   * @throws {HarnessError} `403` when the setting is off or cannot be read,
   * `404` when the conversation is unknown and no delete of it is unfinished,
   * `409` with the activity when work runs and `stopActivity` is not given, or when
   * `archivedOnly` is given and the conversation is not archived any more.
   * @method
   * @memberOf SessionDeletionService
   */
  async deleteSession(
    sessionId: string,
    options: SessionDeletionOptions = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<SessionDeletionResult> {
    const id = typeof sessionId === "string" ? sessionId.trim() : "";
    const existing = this.inFlight.get(id);
    if (existing) return existing;
    const run = this.runDelete(id, options, ...args);
    this.inFlight.set(id, run);
    try {
      return await run;
    } finally {
      this.inFlight.delete(id);
    }
  }

  /**
   * @description Finish at the start the deletes that a stop cut after the last row left
   * @summary Only the marks of such a conversation are left, and no list shows it any more. An entry
   * of the record is finished only when its row is confirmed not found. One that still has a row waits
   * for the person to delete it again, and one that cannot be read stays as it is.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves also when an entry could not be finished.
   * @method
   * @memberOf SessionDeletionService
   */
  async finishCutDeletions(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "finishCutDeletions", true)).for(
      this.finishCutDeletions
    );
    const registry = this.registry();
    for (const { sessionId } of await registry.deletingSessions(...args)) {
      try {
        if (await this.rowOf(sessionId, ...args)) continue;
        await registry.forgetSession(sessionId, [], ...args);
        log.info("Finished a deletion that a stop had cut", { sessionId });
      } catch (error: unknown) {
        log.warn(`Could not finish the deletion of "${sessionId}"`, {
          sessionId,
          error: messageOf(error),
        });
      }
    }
  }

  private async runDelete(
    id: string,
    { stopActivity = false, archivedOnly = false }: SessionDeletionOptions,
    ...args: MaybeContextualArg<any>[]
  ): Promise<SessionDeletionResult> {
    const { log } = (await this.logCtx(args, "deleteSession", true)).for(
      this.deleteSession
    );
    if (!(await this.deletionAllowed())) {
      throw new HarnessError(SETTING_REFUSAL, "ConversationDeletionDisabledError", 403);
    }
    if (!id) throw new SessionNotFoundError("A session id is required");
    if (!(await this.isKnown(id, ...args))) {
      throw new SessionNotFoundError(`Session "${id}" was not found`);
    }
    const result = this.turn.then(async () => {
      // The delete of its parent may have removed it while this one waited.
      if (!(await this.isKnown(id, ...args))) return [id];
      if (archivedOnly && !(await this.isArchived(id, ...args))) {
        throw new HarnessError(`Session "${id}" is no longer archived`, "SessionNotArchivedError", 409);
      }
      return this.deleteTree(id, stopActivity, log, ...args);
    });
    this.turn = result.catch(() => undefined);
    return { sessionId: id, removed: await result };
  }

  /** Whether the conversation has a row, or a delete of it that did not finish. */
  private async isKnown(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<boolean> {
    if (await this.rowOf(id, ...args)) return true;
    const unfinished = await this.registry().deletingSessions(...args);
    return unfinished.some((entry) => entry.sessionId === id);
  }

  /** Whether the registry, or the row itself, says that the conversation is archived. */
  private async isArchived(id: string, ...args: MaybeContextualArg<any>[]): Promise<boolean> {
    if (await this.registry().isSessionArchived(id, ...args)) return true;
    return (await this.rowOf(id, ...args))?.status === "archived";
  }

  private async deleteTree(
    id: string,
    stopActivity: boolean,
    log: DeletionLog,
    ...args: MaybeContextualArg<any>[]
  ): Promise<string[]> {
    const sessions = this.sessions();
    const registry = this.registry();
    const releases: Array<() => void> = [];
    try {
      const tree = await this.establish(id, stopActivity, releases, ...args);
      const ids = tree.map((entry) => entry.sessionId);
      await registry.recordDeletion(tree, ...args);
      let events = 0;
      let attachments = 0;
      for (const current of ids) await sessions.closeSession(current, ...args);
      for (const current of [...ids].reverse()) {
        // The row is the last thing of a conversation to go: without one nothing else is left.
        const row = await this.rowOf(current, ...args);
        if (!row) continue;
        attachments += await this.removeOwners(current, log, ...args);
        await this.dispatchDeletedOwners(current, log, ...args);
        await this.removeSessionFolder(row, ...args);
        events += (await sessions.deleteSession(current, ...args)).events;
      }
      await registry.forgetSession(id, ids.slice(1), ...args);
      for (const current of ids) await this.announceDeleted(current, log, ...args);
      log.info("Deleted conversation", {
        sessionId: id,
        events,
        attachments,
        delegated: ids.length - 1,
      });
      return ids;
    } finally {
      for (const release of releases) release();
    }
  }

  /**
   * The conversation asked for and its delegated descendants, parents first. Each one is closed to
   * new children and stopped before its children are read, so the list is whole. A child comes from
   * its row, or from the record of a delete that a stop cut after the row left.
   */
  private async establish(
    id: string,
    stopActivity: boolean,
    releases: Array<() => void>,
    ...args: MaybeContextualArg<any>[]
  ): Promise<DeletingSession[]> {
    const sessions = this.sessions();
    const registry = this.registry();
    const unfinished = await registry.deletingSessions(...args);
    const root = await this.rowOf(id, ...args);
    // Kept for the delete of a parent that comes later; a fork is of nobody but itself.
    const parentSessionId = root
      ? isDelegated(root) && root.parentSessionId
      : unfinished.find((entry) => entry.sessionId === id)?.parentSessionId;
    const tree = new Map<string, DeletingSession>([
      [id, { sessionId: id, ...(parentSessionId ? { parentSessionId } : {}) }],
    ]);
    // A Map visits the entries added while it is read.
    for (const current of tree.keys()) {
      releases.push(await sessions.markDeleting(current));
      if (await this.rowOf(current, ...args)) {
        await registry.archiveSession(
          current,
          { stopActivity: stopActivity || current !== id },
          ...args
        );
        await this.waitForTurnToEnd(sessions, current, TURN_WAIT_MS, ...args);
      }
      const rows = await sessions.listSessions(...args);
      const children = [
        ...rows.filter(isDelegated),
        ...unfinished.filter(
          (entry) => !rows.some((row) => row.sessionId === entry.sessionId)
        ),
      ].filter((entry) => entry.parentSessionId === current);
      for (const { sessionId } of children) {
        if (tree.has(sessionId)) continue;
        tree.set(sessionId, { sessionId, parentSessionId: current });
      }
    }
    return [...tree.values()];
  }

  private async rowOf(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<Session | undefined> {
    try {
      return await this.sessions().getSession(id, ...args);
    } catch (error: unknown) {
      if (error instanceof SessionNotFoundError) return undefined;
      throw error;
    }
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

  /** Has every owner of the core remove what it keeps; the first that fails stops the delete. */
  private async removeOwners(
    id: string,
    log: DeletionLog,
    ...args: MaybeContextualArg<any>[]
  ): Promise<number> {
    let attachments = 0;
    const owners: Record<string, () => unknown> = {
      attachments: async () => {
        attachments = await this.removeAttachments(id, ...args);
      },
      spill: () =>
        this.service<SpillStore>("harness-spill-store")?.deleteSession(id, ...args),
      interactions: () =>
        this.readyService<InteractionService>("harness-interactions")
          ?.deleteSession(id, ...args),
      permission: () =>
        this.readyService<PermissionPresetService>("harness-permissions")
          ?.forgetSession(id, ...args),
      deliverables: () =>
        this.readyService<DeliverableService>("harness-deliverables")
          ?.deleteSession(id, ...args),
      schedules: () => this.scheduleService()?.deleteSession(id, ...args),
      secrets: () =>
        this.service<SessionSecretService>("harness-session-secrets")?.forget(id),
      goals: () => this.service<GoalService>("harness-goals")?.forgetSession(id),
      "goal-driver": () =>
        this.service<GoalRoundDriverService>("harness-goal-round-driver")
          ?.forgetSession(id),
      "turn-tracking": () =>
        this.service<TurnTrackingService>("harness-turn-tracking")
          ?.forgetSession(id),
      "session-query": () =>
        this.service<SessionQueryService>("harness-session-query")
          ?.forgetSession(id),
    };
    for (const [name, remove] of Object.entries(owners)) {
      try {
        await remove();
      } catch (error: unknown) {
        const message = `Session deletion: owner "${name}" failed for "${id}"`;
        log.warn(message, {
          sessionId: id,
          owner: name,
          error: messageOf(error),
        });
        throw asHarnessError(error, message, "SessionDeletionError");
      }
    }
    return attachments;
  }

  private async removeAttachments(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<number> {
    const attachments = this.readyService<AttachmentService>("harness-attachments");
    if (!attachments) return 0;
    const cited = await this.citedBy(id, ...args);
    // A row that cannot be read stops the delete: it may cite one of these.
    const rows = cited.size > 0 ? await this.sessions().listSessions(...args) : [];
    for (const row of rows) {
      if (row.sessionId === id) continue;
      let kept: Set<string>;
      try {
        kept = await this.citedBy(row.sessionId, ...args);
      } catch (error: unknown) {
        throw new HarnessError(
          `The delete of "${id}" stopped: conversation "${row.sessionId}" could not be read, and it may use the same attachments (${messageOf(error)})`,
          "SessionDeletionError"
        );
      }
      for (const attachmentId of kept) cited.delete(attachmentId);
    }
    let removed = 0;
    for (const attachmentId of cited) {
      if (await attachments.deleteUnscoped(attachmentId, ...args)) removed += 1;
    }
    await attachments.removeSessionView(id);
    return removed;
  }

  private async citedBy(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<Set<string>> {
    const cited = new Set<string>();
    for (const event of await this.sessions().history(id, ...args)) {
      collectAttachmentIds(event.payload, cited);
    }
    return cited;
  }

  private async dispatchDeletedOwners(
    sessionId: string,
    log: DeletionLog,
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

  private async announceDeleted(
    sessionId: string,
    log: DeletionLog,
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

  /** The canonical folder of the workspace of a conversation. */
  private async workspaceRootFor(
    session: Session,
    ...args: MaybeContextualArg<any>[]
  ): Promise<string | undefined> {
    const registry = this.registry();
    const workspaceId = session.workspaceId?.trim();
    if (workspaceId) {
      try {
        return await registry.requireRoot(workspaceId);
      } catch {
        // Fall through to the registry membership record.
      }
    }
    let root: string | undefined;
    try {
      const baseline = await registry.baseline(...args);
      root = baseline.items.find((row) =>
        row.sessionIds.includes(session.sessionId)
      )?.path;
    } catch {
      // A registry without workspaces gives no folder.
    }
    try {
      root ??= this.service<{
        settings?: () => { workspaceRoot?: string };
      }>("harness-tools")?.settings?.().workspaceRoot;
    } catch {
      // No configured tool root: nothing to remove.
    }
    if (!root) return undefined;
    return realpath(root).catch(() => resolve(root));
  }

  private async removeSessionFolder(
    session: Session,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const { sessionId } = session;
    const root = await this.workspaceRootFor(session, ...args);
    if (!root) return;
    const name = sessionFolderName(sessionId);
    if (!name || /^\.+$/.test(name)) return;
    // Two ids may give one folder name. None can be created while this one is marked.
    for (const row of await this.sessions().listSessions(...args)) {
      if (row.sessionId === sessionId) continue;
      if (sessionFolderName(row.sessionId) !== name) continue;
      const otherRoot = await this.workspaceRootFor(row, ...args);
      if (!otherRoot || otherRoot === root) return;
    }
    let current = root;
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
    await rm(sessionWorkingDirectory(sessionId, root), { recursive: true, force: true });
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

  private sessions(): SessionLogService {
    return this.requireService<SessionLogService>("harness-sessions");
  }

  private registry(): WorkspaceRegistry {
    return this.requireService<WorkspaceRegistry>("harness-workspace-registry");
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

  /** An owner that has its storage; one that never started keeps nothing. */
  private readyService<T extends { readonly adapterAlias?: string | undefined }>(
    key: string
  ): T | undefined {
    const found = this.service<T>(key);
    return found?.adapterAlias === undefined ? undefined : found;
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
