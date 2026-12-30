import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { TaskService } from "../task/TaskService";
import { SessionLogService } from "./SessionLogService";
import type { SessionEvent } from "../../../shared/session/models";

const GRAPH_TOOL_PREFIXES = ["team_", "pstack_"];
const GRAPH_TOOL_MARKERS = ["workflow", "team", "graph"];
const GRAPH_EVENT_PREFIXES = ["team/", "workflow/", "team.", "workflow."];

/**
 * @description Graph-involvement signal for one chat session
 * @summary `involved` is the aggregate decision the client uses to show or
 * hide the graph panel; the per-surface booleans and id arrays explain why the
 * signal became positive.
 * @interface SessionGraphSignal
 * @category Session
 */
export interface SessionGraphSignal {
  /** Session the signal was computed for. */
  sessionId: string;
  /** True when any workflow, agent-team, or task surface is involved. */
  involved: boolean;
  /** True when a workflow tool call, workflow event, or task named a workflow. */
  workflows: boolean;
  /** True when an agent-team tool call or team event was recorded. */
  agentTeams: boolean;
  /** True when a board task names the session. */
  tasks: boolean;
  /** Human-readable causes, such as `tool:team_create` or `task:session`. */
  reasons: string[];
  /** Ids of the board tasks that name the session. */
  taskIds: string[];
  /** Workflow ids referenced by tool arguments or tasks. */
  workflowIds: string[];
  /** Team ids referenced by tool arguments. */
  teamIds: string[];
}

/**
 * @description Extract the tool name from a `tool/call` session event.
 * @summary Reads the name from `payload.call.name`, `payload.name`, or
 * `payload.tool`; non-tool events and blank names return `undefined`.
 * @param {SessionEvent} event - session event to inspect.
 * @returns {(string|undefined)} the trimmed tool name, when present.
 * @function toolName
 * @private
 */
function toolName(event: SessionEvent): string | undefined {
  if (event.type !== "tool/call") return undefined;
  const payload = event.payload as Record<string, any> | undefined;
  const call = payload?.call as Record<string, any> | undefined;
  const name = call?.name ?? payload?.name ?? payload?.tool;
  return typeof name === "string" && name.trim().length > 0
    ? name.trim()
    : undefined;
}

/**
 * @description Classify a tool name as workflow or agent-team graph tooling.
 * @summary Matches reserved tool prefixes and markers for workflow, team, and
 * graph operations; unrelated tool names return `undefined`.
 * @param {string} name - tool name from a `tool/call` event.
 * @returns {(string|undefined)} `"workflow"` or `"team"` for graph tools.
 * @function graphTool
 * @private
 */
function graphTool(name: string): "workflow" | "team" | undefined {
  const normalized = name.toLowerCase();
  if (GRAPH_TOOL_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return "team";
  }
  if (normalized.includes("workflow")) return "workflow";
  if (
    normalized.startsWith("team") ||
    normalized.includes("agent_team") ||
    normalized.includes("agent-team")
  ) {
    return "team";
  }
  if (GRAPH_TOOL_MARKERS.some((marker) => normalized.includes(marker))) {
    return "workflow";
  }
  return undefined;
}

/**
 * @description Report whether a session event type belongs to graph tooling.
 * @summary Matches the workflow and team event-type prefixes case-insensitively.
 * @param {string} type - session event type.
 * @returns {boolean} `true` for workflow/team graph event types.
 * @function graphEvent
 * @private
 */
function graphEvent(type: string): boolean {
  const normalized = type.toLowerCase();
  return GRAPH_EVENT_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * @description Server-side graph-involvement signal for a chat session
 * @summary A normal conversation calls no workflow or agent-team tooling and
 * owns no tasks, so the client can hide the graph panel. The signal becomes
 * positive when the session log records a workflow/team tool call or event, or
 * when a board task names the session (and therefore may itself be routed to a
 * workflow). The scan is read-only and never mutates the append-only log.
 * @class SessionGraphInvolvementService
 * @extends Service
 * @category Session
 */
@service("harness-session-graph")
export class SessionGraphInvolvementService extends Service {
  /** Session log supplying the append-only events inspected for graph involvement. */
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  constructor() {
    super();
  }

  /**
   * @description Look up the optional board task service.
   * @summary Returns `undefined` when the task service is not registered in the
   * current process, so the graph signal still works without the task surface.
   * @returns {(TaskService|undefined)} the task service, when available.
   * @private
   */
  private tasksService(): TaskService | undefined {
    try {
      return Service.get<TaskService>("harness-tasks");
    } catch {
      return undefined;
    }
  }

  /**
   * @description Inspect one session for workflow, team, or task-graph involvement
   * @summary Scans the append-only session log for workflow/team tool calls and
   * events, collects referenced workflow and team ids, and checks board tasks
   * whose `sessionId` matches for task-graph involvement. Read-only; the log is
   * never mutated.
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionGraphSignal>} the signal plus the ids that caused it.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   */
  async inspect(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionGraphSignal> {
    const { log } = (await this.logCtx(args, "inspect", true)).for(
      this.inspect
    );
    const reasons = new Set<string>();
    const workflowIds = new Set<string>();
    const teamIds = new Set<string>();
    const taskIds = new Set<string>();
    let workflows = false;
    let agentTeams = false;
    let tasks = false;

    const events = await this.sessions.history(sessionId, ...args);
    for (const event of events) {
      if (graphEvent(event.type)) {
        if (event.type.startsWith("workflow")) workflows = true;
        if (event.type.startsWith("team")) agentTeams = true;
        reasons.add(`event:${event.type}`);
      }
      const name = toolName(event);
      if (!name) continue;
      const kind = graphTool(name);
      if (!kind) continue;
      if (kind === "workflow") workflows = true;
      if (kind === "team") agentTeams = true;
      reasons.add(`tool:${name}`);
      const payload = event.payload as Record<string, any> | undefined;
      const callArgs = payload?.call?.arguments ?? payload?.arguments;
      if (callArgs && typeof callArgs === "object") {
        const candidate =
          (callArgs as Record<string, any>).workflowId ??
          (callArgs as Record<string, any>).workflow_id;
        if (typeof candidate === "string" && candidate.length > 0) {
          workflowIds.add(candidate);
        }
        const team = (callArgs as Record<string, any>).teamId;
        if (typeof team === "string" && team.length > 0) teamIds.add(team);
      }
    }

    const service = this.tasksService();
    if (service) {
      try {
        const rows = await service.list({}, ...args);
        for (const row of rows) {
          if (row.sessionId !== sessionId) continue;
          tasks = true;
          taskIds.add(row.id);
          if (row.workflowId) {
            workflows = true;
            workflowIds.add(row.workflowId);
          }
        }
        if (tasks) reasons.add("task:session");
      } catch (error: unknown) {
        log.warn(
          `Could not read tasks while computing the graph signal for session "${sessionId}"`,
          error
        );
      }
    }

    const involved = workflows || agentTeams || tasks;
    log.debug(`Graph signal for session "${sessionId}"`, {
      involved,
      workflows,
      agentTeams,
      tasks,
    });
    return {
      sessionId,
      involved,
      workflows,
      agentTeams,
      tasks,
      reasons: [...reasons],
      taskIds: [...taskIds],
      workflowIds: [...workflowIds],
      teamIds: [...teamIds],
    };
  }
}
