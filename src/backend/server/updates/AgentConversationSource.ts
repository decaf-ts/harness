import { HarnessError } from "../../../shared/errors";
import { AGENT_CONVERSATION_UPDATES } from "../../../shared/updates";
import type { EventBus } from "../../core/events/EventBus";
import { SESSION_LIVE_CHANNEL } from "../../core/session/liveState";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { TaskService } from "../../core/task/TaskService";
import type { WorkspaceRegistry } from "../../core/workspace/WorkspaceRegistry";

/**
 * @description The agents of one workspace as a source of updates
 * @summary An item is a workspace id: `check` refuses an unknown workspace with `404`. `open` calls
 * `changed()` when a task changes, when an agent profile changes, when the live state of a session
 * with `agentMain` changes, or when a conversation is deleted. The calls of one tick are joined into
 * one. It has the shape of the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class AgentConversationSource
 * @category Server
 */
export class AgentConversationSource {
  readonly name = AGENT_CONVERSATION_UPDATES;

  /**
   * @param {Pick<TaskService, "onChange">} tasks - the task service that announces its writes.
   * @param {Pick<AgentProfileService, "onChange">} profiles - the agent profiles that announce their writes.
   * @param {Pick<SessionLogService, "getSession" | "onSessionDeleted">} sessions - the conversation log.
   * @param {Pick<EventBus, "register">} bus - the event bus, for the live state of a conversation.
   * @param {Pick<WorkspaceRegistry, "get">} workspaces - the workspaces, to check the item.
   */
  constructor(
    private readonly tasks: Pick<TaskService, "onChange">,
    private readonly profiles: Pick<AgentProfileService, "onChange">,
    private readonly sessions: Pick<
      SessionLogService,
      "getSession" | "onSessionDeleted"
    >,
    private readonly bus: Pick<EventBus, "register">,
    private readonly workspaces: Pick<WorkspaceRegistry, "get">
  ) {}

  /**
   * @param {string} id - the workspace id.
   * @returns {Promise<void>} resolves for a known workspace.
   * @throws {HarnessError} 404 for an unknown workspace.
   */
  async check(id: string): Promise<void> {
    const workspace =
      typeof id === "string" && id.trim().length
        ? await this.workspaces.get(id.trim())
        : undefined;
    if (!workspace) {
      throw new HarnessError(
        `Unknown agent conversation item "${id}"`,
        "UpdateSourceError",
        404
      );
    }
  }

  /**
   * @param {string} _id - the workspace id.
   * @param {function(unknown=): Promise<void>} changed - called once per tick that has a change.
   * @returns {Promise<function(): void>} ends the subscriptions and any change still pending.
   */
  async open(
    _id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    let stopped = false;
    let pending = false;
    const announce = (): void => {
      if (stopped || pending) return;
      pending = true;
      queueMicrotask(() => {
        pending = false;
        if (!stopped) void changed();
      });
    };
    const stopTasks = this.tasks.onChange(announce);
    const stopProfiles = this.profiles.onChange(announce);
    const stopLive = this.bus.register<{ sessionId?: string }>(
      SESSION_LIVE_CHANNEL,
      "emit",
      (change) => {
        const sessionId = change?.sessionId;
        if (!sessionId) return;
        void this.sessions
          .getSession(sessionId)
          .then((session) => {
            if (session?.agentMain) announce();
          })
          .catch(() => undefined);
      }
    );
    const stopDeleted = this.sessions.onSessionDeleted(() => announce());
    return () => {
      stopped = true;
      stopTasks();
      stopProfiles();
      stopLive();
      stopDeleted();
    };
  }
}
