import type { MaybeContextualArg } from "@decaf-ts/core";
import { SESSION_TASKS_UPDATES } from "../../../shared/session/info";
import type { SessionLogService } from "../session/SessionLogService";
import type { SubagentService } from "../subagent/SubagentService";
import type { HarnessJobService } from "../tools/builtin/job.service";

/**
 * @description The services the task source reads
 * @summary The job registry tells of the commands of one owner and the subagent
 * service tells of every change of its running children.
 * @interface SessionTaskSourceDependencies
 * @category Core
 */
export interface SessionTaskSourceDependencies {
  /** Proves the conversation exists before a page listens. */
  sessions: Pick<SessionLogService, "getSession"> &
    Partial<Pick<SessionLogService, "onSessionDeleted">>;
  /** Subscribes to the job events of one owner. */
  jobs: Pick<HarnessJobService, "subscribe">;
  /** Notified with the affected session ids when a subagent starts, is continued, is stopped or ends. */
  subagents: Pick<SubagentService, "onChange">;
}

/**
 * @description The background tasks of a conversation as a source of updates
 * @summary An item is a conversation id. `check` refuses an unknown conversation;
 * `open` listens to the job events of that owner, ignoring the `output` and
 * `progress` events, and to changes of running subagents whose parent chain
 * contains that conversation. When the conversation is deleted for good,
 * `changed` is called so the page reads again, gets `404` and stops, as one it
 * may not see. It has the shape of the `UpdateSource` of
 * `@decaf-ts/harness/shared`.
 * @class SessionTaskSource
 * @category Core
 */
export class SessionTaskSource {
  readonly name = SESSION_TASKS_UPDATES;
  private readonly args: MaybeContextualArg<any>;

  /**
   * @param {SessionTaskSourceDependencies} deps - the session log, job service and subagent service.
   * @param {...MaybeContextualArg} args - decaf context given to the session log.
   */
  constructor(
    private readonly deps: SessionTaskSourceDependencies,
    ...args: MaybeContextualArg<any>
  ) {
    this.args = args;
  }

  /**
   * @param {string} id - the conversation id.
   * @returns {Promise<void>} resolves for a known conversation.
   * @throws {HarnessError} `SessionNotFoundError` (404) for an unknown conversation.
   */
  async check(id: string): Promise<void> {
    await this.deps.sessions.getSession(id, ...this.args);
  }

  /**
   * @param {string} id - the conversation id.
   * @param {function(): void} changed - called when the task list of the conversation changes.
   * @returns {Promise<function(): void>} closes both listeners.
   */
  async open(id: string, changed: () => void): Promise<() => void> {
    const stopJobs = await this.deps.jobs.subscribe({ owner: id }, (event) => {
      if (event.type === "output" || event.type === "progress") return;
      changed();
    });
    const stopAgents = this.deps.subagents.onChange((conversations) => {
      if (!conversations.includes(id)) return;
      changed();
    });
    const stopDeleted = this.deps.sessions.onSessionDeleted?.((deleted) => {
      if (deleted === id) changed();
    });
    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      stopJobs();
      stopAgents();
      stopDeleted?.();
    };
  }
}
