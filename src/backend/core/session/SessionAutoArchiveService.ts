import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { describeError } from "../../../shared/errors";
import { SESSION_UPDATES } from "../../../shared/session/info";
import { SchedulerLease } from "../schedule/schedulerLease";
import type { UpdateSourceService } from "../updates/UpdateSourceService";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import type { SessionLogService } from "./SessionLogService";

const DAY_MS = 86_400_000;
/** Time between two checks. */
export const AUTO_ARCHIVE_INTERVAL_MS = 3_600_000;
/** Wait before the first check: the pages that were open connect again first and say what they show. */
export const AUTO_ARCHIVE_FIRST_MS = 60_000;

/** What the workspace settings say. */
export interface AutoArchivePolicy {
  readonly enabled: boolean;
  /** Days without activity after which a conversation is old. */
  readonly days: number;
}

/** The part of the workspace settings service read here; the plugin that has it is never off. */
interface AutoArchiveSettings {
  autoArchivePolicy(): Promise<AutoArchivePolicy>;
}

/** When and where the checks run. */
export interface AutoArchiveOptions {
  /** Folder of the data root, for one owner among the servers that share it; none for data kept in memory. */
  readonly directory?: string;
  readonly firstMs?: number;
  readonly intervalMs?: number;
}

/**
 * @description Archives the conversations nobody used for some time
 * @summary The one owner of the rule. Each check reads the setting again, so a change needs no restart, and archives
 * through the workspace registry, which tells the open pages. It leaves out the pinned ones, the ones with something
 * running or a question waiting, and the ones a page shows. Nothing is deleted.
 * @class SessionAutoArchiveService
 * @extends Service
 * @category Session
 */
@service("harness-session-auto-archive")
export class SessionAutoArchiveService extends Service {
  private timer?: ReturnType<typeof setTimeout>;
  private lease?: SchedulerLease;
  private running?: Promise<unknown>;
  private stopped = false;
  private keep?: (
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ) => Promise<boolean>;

  constructor() {
    super();
  }

  /**
   * @description Give the rule that keeps a conversation out of the old ones
   * @summary One keeper at a time; `archiveOld` passes over a conversation
   * when it answers `true`. Disposing clears it when it is still the current one.
   * @param {function(string, ...MaybeContextualArg<any>[]): Promise<boolean>} keep - answers `true` to leave the conversation as it is.
   * @return {function(): void} stops asking `keep`.
   * @method
   * @memberOf SessionAutoArchiveService
   */
  useKeep(
    keep: (
      sessionId: string,
      ...args: MaybeContextualArg<any>
    ) => Promise<boolean>
  ): () => void {
    this.keep = keep;
    return () => {
      if (this.keep === keep) this.keep = undefined;
    };
  }

  /**
   * @description Starts the checks: one shortly after, then one at each interval
   * @param {AutoArchiveOptions} [options] - folder of the lease and times.
   * @param {...MaybeContextualArg} args - optional decaf context arguments, used by every check.
   * @return {function(): Promise<void>} stops them and waits for the one that runs.
   */
  start(
    { directory, firstMs = AUTO_ARCHIVE_FIRST_MS, intervalMs = AUTO_ARCHIVE_INTERVAL_MS }: AutoArchiveOptions = {},
    ...args: MaybeContextualArg<any>
  ): () => Promise<void> {
    this.stopped = false;
    this.lease = directory ? new SchedulerLease(directory, 3 * intervalMs, "auto-archive-lease-") : undefined;
    const next = (delay: number): void => {
      this.timer = setTimeout(() => {
        void this.check(...args).finally(() => {
          if (!this.stopped) next(intervalMs);
        });
      }, delay);
      this.timer.unref?.();
    };
    next(firstMs);
    return () => this.stop();
  }

  private async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running?.catch(() => undefined);
    await this.lease?.release().catch(() => undefined);
    this.lease = undefined;
  }

  /** One check of the timer: only the owner of the data root works, and a failure waits for the next one. */
  private check(...args: MaybeContextualArg<any>): Promise<void> {
    const running = this.runCheck(...args);
    this.running = running;
    return running.finally(() => {
      if (this.running === running) this.running = undefined;
    });
  }

  private async runCheck(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "check", true)).for(this.check);
    try {
      const policy = await Service.get<AutoArchiveSettings & Service>("harness-workspace-settings").autoArchivePolicy();
      if (!policy.enabled) return;
      if (this.lease && !(await this.lease.acquire())) return;
      if (this.stopped) {
        await this.lease?.release().catch(() => undefined);
        return;
      }
      await this.archiveOld(Date.now(), ...args);
    } catch (error: unknown) {
      log.warn(`The check of old conversations failed: ${describeError(error)}`);
    }
  }

  /**
   * @description Archives now what the setting says is old
   * @param {number} [now] - the moment the days are counted from.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<string[]>} the conversations archived, the oldest first; none while the setting is off.
   */
  async archiveOld(now = Date.now(), ...args: MaybeContextualArg<any>): Promise<string[]> {
    const { log } = (await this.logCtx(args, "archiveOld", true)).for(this.archiveOld);
    const { enabled, days } = await Service.get<AutoArchiveSettings & Service>("harness-workspace-settings").autoArchivePolicy();
    if (!enabled) return [];
    const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    const updates = Service.get<UpdateSourceService>("harness-update-sources");
    const archived: string[] = [];
    const before = now - days * DAY_MS;
    for (const sessionId of await Service.get<SessionLogService>("harness-sessions").idleSessions(before, ...args)) {
      if (this.stopped) break;
      if (updates.followed(SESSION_UPDATES).includes(sessionId)) continue;
      if (this.keep && (await this.keep(sessionId, ...args))) continue;
      try {
        if (await registry.archiveUnusedSession(sessionId, before, ...args)) archived.push(sessionId);
      } catch (error: unknown) {
        log.warn(`Could not archive the old conversation "${sessionId}": ${describeError(error)}`);
      }
    }
    if (archived.length) log.info(`Archived ${archived.length} conversation(s) with no activity for ${days} days`);
    return archived;
  }
}
