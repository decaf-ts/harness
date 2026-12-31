import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  OrderDirection,
  PagingError,
  Repository,
  Service,
  service,
  type Condition,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { AgentLoopService } from "../../core/agent/AgentLoopService";
import { LlmSelector } from "../../core/llm/LlmSelector";
import { HarnessError, SessionNotFoundError, asHarnessError } from "../../../shared/errors";
import { SessionLogService } from "../../core/session/SessionLogService";
import {
  SessionDeletionService,
  type SessionDeletionResult,
} from "../../core/session/SessionDeletionService";
import { SessionTitleService } from "../../core/session/titles";
import { TurnTrackingService } from "../../core/session/turnTracking";
import {
  SessionGraphInvolvementService,
  type SessionGraphSignal,
} from "../../core/session/graphInvolvement";
import type { GoalService } from "../../core/goal/GoalService";
import type { ProjectService } from "../../core/project/ProjectService";
import { ProjectPausedError } from "../../core/project/errors";
import type { WorkspaceRegistry } from "../../core/workspace/WorkspaceRegistry";
import type { AgentHierarchyService } from "../../core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import { AgentProfileNotFoundError } from "../../core/studio/errors";
import type { PermissionPresetService } from "../../core/interaction/PermissionPresetService";
import type { InteractionService } from "../../core/interaction/InteractionService";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import { agentActivity } from "../../core/task/agentActivity";
import type { TaskService } from "../../core/task/TaskService";
import { TASK_KINDS, type TaskView } from "../../core/task/types";
import type { AgentConversationRow } from "../../../shared/agents/types";
import { withApprovalWaiting } from "../controllers/approval-waiting";
import {
  DELEGATED_SESSION_ORIGINS,
  ROOM_DEFAULT_TITLE,
  Session,
  SessionEvent,
  type LlmMessage,
  type SessionStatus,
} from "../../../shared/session/models";
import type { AttachmentService } from "../../core/attachment/AttachmentService";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { ILastUsedModels } from "../../../shared/session/lastUsed";
import { LastUsedModel } from "../models/LastUsedModel";
import type { GoalRef, GoalView } from "../../../shared/goal";
import {
  SESSION_NO_WORKSPACE,
  SESSION_PAGE_MAX,
  type ArchivedGroup,
  type SessionLineage,
  type SessionListPage,
  type SessionPage,
  type SessionPageFilter,
} from "../../../shared/session/page";

/**
 * @description Input accepted by `POST /sessions`
 * @summary Every field is optional; omitted fields fall back to the resolved
 * default model/provider and an unscoped session. `projectId` and
 * `workspaceId` are mutually exclusive, and a supplied scope must exist. The
 * agent of a conversation, its parent and its origin are written by the server
 * alone and are not fields of this body.
 * @interface CreateSessionBody
 * @category Server
 */
export interface CreateSessionBody {
  /** Pre-assigned session id; a random id is generated when omitted. */
  sessionId?: string;
  /** Session title. */
  title?: string;
  /** Model id the session runs; defaults to the resolved default model. */
  model?: string;
  /** Provider id backing {@link model}; defaults to the resolved provider. */
  provider?: string;
  /** Context project the session belongs to, when scoped to a project. */
  projectId?: string;
  /** Context workspace the session belongs to, when scoped to a workspace. */
  workspaceId?: string;
  /** Session-specific settings; omitted when the session has none. */
  settings?: Record<string, any>;
  /** Lifecycle status; defaults to `"active"`. */
  status?: SessionStatus;
}

/**
 * @description Request accepted by `POST /orchestrations`
 * @summary Opens the conversation of the lead of a team, or answers the one
 * that exists for the same session and team.
 * @interface CreateOrchestrationBody
 * @category Server
 */
export interface CreateOrchestrationBody {
  sessionId?: string;
  workspaceId: string;
  teamId: string;
  worktrees?: boolean;
  title?: string;
}

/**
 * @description Request accepted by `POST /agent-conversations`
 * @summary Opens the main conversation of one agent in one workspace, or
 * answers the one that exists.
 * @interface OpenAgentConversationBody
 * @category Server
 */
export interface OpenAgentConversationBody {
  agentId: string;
  workspaceId: string;
}

/**
 * @description Request accepted by `POST /rooms`
 * @summary Opens a room: a conversation of the person with several agents, empty until a message names one.
 * @interface CreateRoomBody
 * @category Server
 */
export interface CreateRoomBody {
  /** Workspace the room belongs to. */
  workspaceId: string;
  /** Title of 1 to 200 characters; `New room` when absent. */
  title?: string;
}

/**
 * @description Request accepted by `PATCH /rooms/:id`
 * @summary Agents to add and take out, and who answers when nobody is named. Applied in the order
 * `add`, `remove`, `lead`.
 * @interface UpdateRoomBody
 * @category Server
 */
export interface UpdateRoomBody {
  /** Agent profile ids to bring into the room. */
  add?: string[];
  /** Agent profile ids to take out of the room. */
  remove?: string[];
  /** Agent profile id that answers when nobody is named, or `null` to clear it. */
  lead?: string | null;
}

/**
 * @description Context fields of a session
 * @summary `scope` is the discriminant: a session belongs to one project, one
 * workspace, or neither, and only the matching id is returned.
 * @interface SessionContextView
 * @category Server
 */
export interface SessionContextView {
  /** Session the context belongs to. */
  sessionId: string;
  /** Which context kind the session has: `project`, `workspace`, or `none`. */
  scope: "project" | "workspace" | "none";
  /** Project id when {@link scope} is `project`. */
  projectId?: string;
  /** Workspace id when {@link scope} is `workspace`. */
  workspaceId?: string;
}

/**
 * @description Request accepted by `POST /sessions/:id/context`
 * @summary A session is scoped to a project, a workspace, or nothing; supply at
 * most one non-empty field. A `null` or empty value clears that part of the
 * scope, and a supplied id must reference an existing record. When switching
 * from one scope kind to the other, clear the previous field in the same
 * request so both are not set at once.
 * @interface SetSessionContextBody
 * @category Server
 */
export interface SetSessionContextBody {
  /** Project to scope the session to, or `null`/empty to clear it. */
  projectId?: string | null;
  /** Workspace to scope the session to, or `null`/empty to clear it. */
  workspaceId?: string | null;
}

/**
 * @description Request accepted by `PATCH /sessions/:id`
 * @summary The raw title is cleaned and normalized by {@link SessionTitleService}.
 * @interface RenameSessionBody
 * @category Server
 */
export interface RenameSessionBody {
  /** New title; an empty or non-string value is refused with `400`. */
  title?: unknown;
}

/**
 * @description Result of renaming a session
 * @interface RenameSessionView
 * @category Server
 */
export interface RenameSessionView {
  /** Session that was renamed. */
  sessionId: string;
  /** Title as kept after normalization. */
  title: string;
}

/**
 * @description Request accepted by `POST /sessions/:id/fork`
 * @summary `messageId` names a durable `assistant/message` or `user/message`
 * event of the source session; when omitted the fork ends after the last
 * finished turn. `title` optionally overrides the child title.
 * @interface ForkSessionBody
 * @category Server
 */
export interface ForkSessionBody {
  /** Durable id of the message event to fork at; omitted forks after the last `turn/end`. */
  messageId?: string;
  /** Optional child title; defaults to the source title. */
  title?: string;
}

/**
 * @description Result of a session fork route request
 * @interface ForkSessionView
 * @category Server
 */
export interface ForkSessionView {
  /** Child session the fork created. */
  sessionId: string;
  /** Source session, left active and listed. */
  sourceSessionId: string;
  /** Inclusive durable boundary seq copied into the child. */
  boundarySeq: number;
}

/**
 * @description Result of enqueuing a user message
 * @interface EnqueuedMessage
 * @category Server
 */
export interface EnqueuedMessage {
  sessionId: string;
  accepted: boolean;
  queuedAt: number;
  /** Id of the user message; the `turn/start` of its turn carries it as `inputId`. */
  messageId: string;
}

/**
 * @description What a session does now, as `GET /sessions/:id` tells it
 * @interface SessionActivity
 * @category Server
 */
export interface SessionActivity {
  /** Whether a turn of the session runs in this process. */
  running: boolean;
  /** Ids of the accepted messages whose turn has not settled, running or queued. */
  pendingMessages: string[];
}

/**
 * @description Result of a request to cancel a session turn
 * @summary `cancelled` is `true` when the call aborted a running turn or removed
 * a queued message, and `false` when there was nothing to cancel.
 * @interface CancelTurnResult
 * @category Server
 */
export interface CancelTurnResult {
  /** Session addressed by the cancel request. */
  sessionId: string;
  /** Whether a turn was aborted or a queued message removed. */
  cancelled: boolean;
}

/**
 * @description Compare-and-set reference of a goal mutation request
 * @interface GoalRefBody
 * @category Server
 */
export interface GoalRefBody {
  id?: string;
  revision?: number;
}

/**
 * @description Body of a goal objective edit request
 * @interface GoalEditBody
 * @category Server
 */
export interface GoalEditBody extends GoalRefBody {
  objective?: string;
}

/** Text as a pattern that finds it in any case: the query of the adapters takes no flags. */
function anyCase(text: string): string {
  return [...text]
    .map((char) => {
      const [lower, upper] = [char.toLowerCase(), char.toUpperCase()];
      return lower !== upper && lower.length === 1 && upper.length === 1
        ? `[${lower}${upper}]`
        : char.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    })
    .join("");
}

/** A whole number written with decimal digits from a query parameter, between 1 and `max`. */
function pageNumber(value: unknown, name: string, max: number, absent: number): number {
  if (value === undefined || value === "") return absent;
  const text = String(value);
  if (!/^\d+$/.test(text)) {
    throw new HarnessError(`"${name}" must be a whole number from 1 to ${max}`, "ValidationError", 400);
  }
  const number = Number(text);
  if (Number.isInteger(number) && number >= 1 && number <= max) return number;
  throw new HarnessError(`"${name}" must be a whole number from 1 to ${max}`, "ValidationError", 400);
}

/**
 * @description Server-side session facade
 * @summary Controllers never touch the log or the agent loop directly; this
 * service owns session creation, reads, event history, and message
 * enqueuing. `sendMessage` starts an agent turn in the background and returns
 * immediately so the HTTP request can complete while SSE frames stream.
 * Turns are serialized per session to keep the append-only log ordered.
 * @class SessionsApiService
 * @category Server
 */
@service("harness-session-api")
export class SessionsApiService extends Service {
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  @service("harness-session-title")
  protected titles!: SessionTitleService;

  @service("harness-session-deletion")
  protected deletion!: SessionDeletionService;

  @service("harness-agents")
  protected agents!: AgentLoopService;

  @service("harness-llm")
  protected llm!: LlmSelector;

  @service("harness-turn-tracking")
  protected tracking!: TurnTrackingService;

  @service("harness-session-graph")
  protected graphSignalService!: SessionGraphInvolvementService;

  private readonly queues = new Map<string, Promise<void>>();
  private readonly orchestrationQueues = new Map<string, Promise<void>>();
  private readonly agentConversationQueues = new Map<string, Promise<unknown>>();
  private readonly failures = new Map<string, string>();
  /** Running and queued turns by the id of their message. */
  private readonly turns = new Map<
    string,
    { sessionId: string; controller: AbortController }
  >();

  constructor() {
    super();
  }

  /**
   * @description Look up the project service used to validate project scopes.
   * @returns {ProjectService} the registered project service.
   * @private
   */
  private projects(): ProjectService {
    return Service.get<ProjectService>("harness-projects");
  }

  /** Available attachment storage, or `undefined` when the boot disabled it. */
  private attachments(): AttachmentService | undefined {
    try {
      return Service.get<AttachmentService>("harness-attachments");
    } catch {
      return undefined;
    }
  }

  /**
   * @description Look up the workspace registry used to validate workspace scopes.
   * @returns {WorkspaceRegistry} the registered workspace registry.
   * @private
   */
  private workspaces(): WorkspaceRegistry {
    return Service.get<WorkspaceRegistry>("harness-workspace-registry");
  }

  /** The goal service of the live runtime. */
  private goals(): GoalService {
    return Service.get<GoalService>("harness-goals");
  }

  /**
   * @description Best-effort attach a workspace-scoped session to its workspace
   * @summary Does nothing for a session without a workspace; a failure is
   * logged and never undoes the session that was already created.
   * @param {Session} session - the created or forked session.
   * @param {object} log - the scoped logger.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<void>} resolves once the attach was attempted.
   * @private
   */
  private async attachToWorkspace(
    session: Session,
    log: { warn: (message: string, error?: any) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!session.workspaceId) return;
    try {
      await this.workspaces().attachSession(
        session.workspaceId,
        session.sessionId,
        ...args
      );
    } catch (error: unknown) {
      log.warn(
        `Session "${session.sessionId}" was created but could not be attached to workspace "${session.workspaceId}"`,
        error
      );
    }
  }

  /**
   * @description Validate and normalize a session's project/workspace context
   * @summary A session is scoped to a project, a workspace, or nothing; both at
   * once is rejected. A supplied project or workspace must exist.
   * @param {SetSessionContextBody} context - the requested context.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Object>} the normalized context with optional
   * `projectId` and `workspaceId`.
   * @throws {HarnessError} `ValidationError` when both scopes are supplied, or
   * `NotFoundError` when a supplied workspace does not exist; project lookup
   * errors propagate unchanged.
   * @method
   */
  async resolveContext(
    context: SetSessionContextBody,
    ...args: MaybeContextualArg<any>
  ): Promise<{ projectId?: string; workspaceId?: string }> {
    if (!context || typeof context !== "object") {
      throw new HarnessError("A session context is required", "ValidationError", 400);
    }
    const projectId =
      typeof context.projectId === "string" && context.projectId.trim().length
        ? context.projectId.trim()
        : undefined;
    const workspaceId =
      typeof context.workspaceId === "string" &&
      context.workspaceId.trim().length
        ? context.workspaceId.trim()
        : undefined;
    if (projectId && workspaceId) {
      throw new HarnessError(
        "A session is scoped to a project, a workspace, or nothing; it cannot have both",
        "ValidationError",
        400
      );
    }
    if (projectId) await this.projects().get(projectId, ...args);
    if (workspaceId) {
      const workspace = await this.workspaces().get(workspaceId, ...args);
      if (!workspace) {
        throw new HarnessError(
          `Workspace "${workspaceId}" was not found`,
          "NotFoundError",
          404
        );
      }
    }
    return {
      ...(projectId ? { projectId } : {}),
      ...(workspaceId ? { workspaceId } : {}),
    };
  }

  /**
   * @description Create a durable session
   * @summary Validates the optional project/workspace scope, resolves the
   * requested or active default model and provider through the LLM selector,
   * persists them on the session, and best-effort attaches a workspace-scoped
   * session to its workspace. Only the fields of {@link CreateSessionBody} are
   * read. An agent is never taken from here: a run or a call opens its
   * conversation inside the server, and `PermissionPresetService.startAgent`
   * settles the mode, never wider than the conversation that called it.
   * @param {CreateSessionBody} input - optional session attributes.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session>} the persisted session.
   * @throws {HarnessError} `400` when the body names an agent or a revision.
   * @throws {Error} when both scopes are supplied or a scope target does not exist.
   * @method
   * @memberOf SessionsApiService
   */
  async create(
    input: CreateSessionBody = {},
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    if ("agentProfileId" in input || "agentRevision" in input) {
      throw new HarnessError(
        "A conversation of an agent is opened by a run or a call of the agent, not by this route",
        "ValidationError",
        400
      );
    }
    const context = await this.resolveContext(
      {
        projectId: input.projectId,
        workspaceId: input.workspaceId,
      },
      ...args
    );
    const wanted = this.llm.replacedSelection({
      provider: input.provider,
      model: input.model,
    });
    const resolved = this.llm.resolveSelection({
      ...(wanted.provider ? { provider: wanted.provider } : {}),
      ...(wanted.model ? { model: wanted.model } : {}),
    });
    const model = wanted.model && wanted.model.length > 0 ? wanted.model : resolved.model;
    const provider =
      wanted.provider && wanted.provider.length > 0
        ? wanted.provider
        : resolved.provider;
    const session = await this.sessions.createSession(
      {
        sessionId: input.sessionId,
        title: input.title,
        settings: input.settings,
        status: input.status,
        model,
        provider,
        ...context,
      },
      ...args
    );
    await this.attachToWorkspace(session, log, ...args);
    log.info(`Created harness session "${session.sessionId}"`);
    return session;
  }

  /**
   * @description Open the conversation of the lead of a team, or answer the one in use
   * @summary Reads the team with the rules of the hierarchy (unknown team `404`),
   * the workspace through the session context (unknown workspace `404`), the lead
   * agent and its human check when its mode is wider than the default. A session
   * id already open for the same team is answered as it is; one of another team,
   * or without `orchestration`, is refused with `409`. Two calls at once with the
   * same session id run one after the other. The `worktrees` default comes from the
   * settings of the task flow.
   * @param {CreateOrchestrationBody} input - session id, workspace, team and optional choices.
   * @param {function(): Promise<unknown>} [approve] - the human check of the person who asks.
   * @param {...MaybeContextualArg<any>} args - request-scoped decaf context.
   * @returns {Promise<Session>} the orchestration conversation.
   * @throws {HarnessError} `400` for a malformed body, `404` for an unknown team or workspace, `409` when the session is in use.
   * @method
   */
  async createOrchestration(
    input: CreateOrchestrationBody,
    approve?: () => Promise<unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "createOrchestration", true)).for(
      this.createOrchestration
    );
    if (!input || typeof input !== "object") {
      throw new HarnessError("A request is required", "ValidationError", 400);
    }
    const workspaceId =
      typeof input.workspaceId === "string" ? input.workspaceId.trim() : "";
    if (!workspaceId.length) {
      throw new HarnessError(
        "workspaceId must be a non-empty string",
        "ValidationError",
        400
      );
    }
    const teamId = typeof input.teamId === "string" ? input.teamId.trim() : "";
    if (!teamId.length) {
      throw new HarnessError(
        "teamId must be a non-empty string",
        "ValidationError",
        400
      );
    }
    let sessionId: string | undefined;
    if (input.sessionId !== undefined) {
      if (typeof input.sessionId !== "string" || !input.sessionId.trim().length) {
        throw new HarnessError(
          "sessionId must be a non-empty string",
          "ValidationError",
          400
        );
      }
      sessionId = input.sessionId.trim();
    }
    if (input.worktrees !== undefined && typeof input.worktrees !== "boolean") {
      throw new HarnessError(
        "worktrees must be a boolean",
        "ValidationError",
        400
      );
    }
    if (input.title !== undefined && typeof input.title !== "string") {
      throw new HarnessError("title must be a string", "ValidationError", 400);
    }
    const normalized: CreateOrchestrationBody = {
      ...(sessionId ? { sessionId } : {}),
      workspaceId,
      teamId,
      ...(input.worktrees !== undefined ? { worktrees: input.worktrees } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
    };
    const key = sessionId ?? randomUUID();
    const session = await this.enqueueOrchestration(key, async () => {
      const hierarchies = Service.get<AgentHierarchyService>(
        "harness-agent-hierarchies"
      );
      const rules = await hierarchies.rulesOf(teamId, ...args);
      const context = await this.resolveContext({ workspaceId }, ...args);
      if (sessionId) {
        const existing = await this.sessions
          .getSession(sessionId, ...args)
          .catch((error: unknown) => {
            if (error instanceof SessionNotFoundError) return undefined;
            throw error;
          });
        if (existing) {
          if (existing.orchestration?.teamId === teamId) return existing;
          throw new HarnessError(
            "This conversation is already in use",
            "SessionInUseError",
            409
          );
        }
      }
      const profiles = Service.get<AgentProfileService>(
        "harness-agent-profiles"
      );
      const runtime = await profiles.runtimeForRun(
        rules.leadAgentId,
        undefined,
        ...args
      );
      if (approve) {
        const permissions = Service.get<PermissionPresetService>(
          "harness-permissions"
        );
        await permissions.approveAgentStart(runtime.approvalMode, approve);
      }
      const settings = Service.get<TaskFlowService>(
        "harness-task-flow"
      ).settings();
      const created = await this.sessions.createSession(
        {
          ...(sessionId ? { sessionId } : {}),
          ...(normalized.title !== undefined
            ? { title: normalized.title }
            : {}),
          workspaceId: context.workspaceId,
          agentProfileId: rules.leadAgentId,
          ...(runtime.revision !== undefined
            ? { agentRevision: runtime.revision }
            : {}),
          provider: runtime.route.provider || undefined,
          model: runtime.route.model ?? "",
          orchestration: {
            teamId,
            worktrees: normalized.worktrees ?? settings.worktrees,
          },
          status: "active",
        },
        ...args
      );
      await this.attachToWorkspace(created, log, ...args);
      log.info(`Opened the orchestration conversation "${created.sessionId}"`, {
        teamId,
      });
      return created;
    });
    return session;
  }

  private enqueueOrchestration<T>(
    key: string,
    work: () => Promise<T>
  ): Promise<T> {
    const previous = this.orchestrationQueues.get(key) ?? Promise.resolve();
    const result = previous.then(work, work);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.orchestrationQueues.set(key, tail);
    void tail.then(() => {
      if (this.orchestrationQueues.get(key) === tail) {
        this.orchestrationQueues.delete(key);
      }
    });
    return result;
  }

  /**
   * @description Open the main conversation of one agent in one workspace, or answer the one that exists
   * @summary One at a time for each agent and workspace. Both fields are texts of 1 to 200 characters;
   * the workspace and the agent must exist (`404`). The newest main conversation of that agent in that
   * workspace that is not archived is answered; an older one archived in the workspace registry (or on
   * its row by a rewind, which never comes back) follows: the newest archived one is unarchived and
   * answered. With none, the agent's runtime is resolved, its wider mode takes the human check, and a
   * conversation marked `agentMain` is created and attached to the workspace. The check comes before
   * the creation, so a refusal makes nothing.
   * @param {OpenAgentConversationBody} input - the agent and the workspace.
   * @param {function(): Promise<unknown>} approve - the human check of the person who asks.
   * @param {...MaybeContextualArg<any>} args - request-scoped decaf context.
   * @returns {Promise<Session>} the main conversation.
   * @throws {HarnessError} `400` for a malformed field, `404` for an unknown workspace or agent.
   * @method
   */
  async openAgentConversation(
    input: OpenAgentConversationBody,
    approve: () => Promise<unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "openAgentConversation", true)).for(
      this.openAgentConversation
    );
    const agentId = agentConversationField(input, "agentId");
    const workspaceId = agentConversationField(input, "workspaceId");
    return this.enqueueAgentConversation(`${agentId}|${workspaceId}`, async () => {
      const context = await this.resolveContext({ workspaceId }, ...args);
      const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
      await profiles.getStored(agentId, ...args);
      const candidates = (await this.sessions.listSessions(...args)).filter(
        (session) =>
          session.agentMain === true &&
          session.agentProfileId === agentId &&
          session.workspaceId === context.workspaceId &&
          session.status !== "archived"
      );
      const workspaces = this.workspaces();
      const live: Session[] = [];
      const archived: Session[] = [];
      for (const candidate of candidates) {
        if (await workspaces.isSessionArchived(candidate.sessionId, ...args)) {
          archived.push(candidate);
        } else {
          live.push(candidate);
        }
      }
      const newest = (rows: Session[]): Session | undefined =>
        [...rows].sort(
          (left, right) =>
            new Date(right.createdAt).getTime() -
            new Date(left.createdAt).getTime()
        )[0];
      const found = newest(live);
      if (found) return found;
      const restore = newest(archived);
      if (restore) {
        await workspaces.unarchiveSession(restore.sessionId, ...args);
        return this.sessions.getSession(restore.sessionId, ...args);
      }
      const runtime = await profiles.runtimeForRun(agentId, undefined, ...args);
      const permissions = Service.get<PermissionPresetService>(
        "harness-permissions"
      );
      await permissions.approveAgentStart(runtime.approvalMode, approve);
      const created = await this.sessions.createSession(
        {
          title: runtime.name,
          workspaceId: context.workspaceId,
          agentProfileId: agentId,
          agentRevision: runtime.revision,
          provider: runtime.route.provider || undefined,
          model: runtime.route.model,
          agentMain: true,
          status: "active",
        },
        ...args
      );
      await this.attachToWorkspace(created, log, ...args);
      log.info(`Opened the agent conversation "${created.sessionId}"`, {
        agentId,
      });
      return created;
    });
  }

  /**
   * @description Open an empty room: a conversation of the person with several agents
   * @summary The workspace must exist (`404`); the title is 1 to 200 characters after trim,
   * else `400`, and `New room` when absent. The room starts with no agent and no model of its own.
   * @param {CreateRoomBody} input - workspace and optional title.
   * @param {...MaybeContextualArg<any>} args - request-scoped decaf context.
   * @returns {Promise<Session>} the room conversation.
   * @throws {HarnessError} `400` for a malformed body, `404` for an unknown workspace.
   * @method
   */
  async createRoom(
    input: CreateRoomBody,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "createRoom", true)).for(
      this.createRoom
    );
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new HarnessError("A request is required", "ValidationError", 400);
    }
    const workspaceId =
      typeof input.workspaceId === "string" ? input.workspaceId.trim() : "";
    if (!workspaceId.length) {
      throw new HarnessError(
        "workspaceId must be a non-empty string",
        "ValidationError",
        400
      );
    }
    let title = ROOM_DEFAULT_TITLE;
    if (input.title !== undefined) {
      if (typeof input.title !== "string") {
        throw new HarnessError("title must be a string", "ValidationError", 400);
      }
      const trimmed = input.title.trim();
      if (!trimmed.length || trimmed.length > 200) {
        throw new HarnessError(
          "title must have 1 to 200 characters",
          "ValidationError",
          400
        );
      }
      title = trimmed;
    }
    const context = await this.resolveContext({ workspaceId }, ...args);
    const created = await this.sessions.createSession(
      {
        title,
        workspaceId: context.workspaceId,
        room: { members: [] },
        status: "active",
      },
      ...args
    );
    await this.attachToWorkspace(created, log, ...args);
    log.info(`Opened a room "${created.sessionId}"`);
    return created;
  }

  /**
   * @description Change the agents of a room and who answers when nobody is named
   * @summary Applied in the order `add`, `remove`, `lead`. The session must be a room, else `404`;
   * an agent added must exist, else `404`; a room has at most 12 agents, else `400`; a lead not in
   * the room after the change gives `400`. Taking out the lead clears it. An agent taken out while
   * answering ends its answer and is called no more.
   * @param {string} id - the room conversation.
   * @param {UpdateRoomBody} patch - agents to add and take out, and the lead.
   * @param {...MaybeContextualArg<any>} args - request-scoped decaf context.
   * @returns {Promise<Session>} the updated room.
   * @throws {HarnessError} `400` for a malformed patch, `404` for an unknown room or agent.
   * @method
   */
  async updateRoom(
    id: string,
    patch: UpdateRoomBody,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "updateRoom", true)).for(
      this.updateRoom
    );
    const roomId = typeof id === "string" ? id.trim() : "";
    if (!roomId.length) {
      throw new HarnessError("A room id is required", "ValidationError", 400);
    }
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw new HarnessError("A room patch is required", "ValidationError", 400);
    }
    const keys = Object.keys(patch);
    const unknown = keys.filter(
      (key) => key !== "add" && key !== "remove" && key !== "lead"
    );
    if (unknown.length > 0) {
      throw new HarnessError(
        `Unknown room field(s): ${unknown.join(", ")}`,
        "ValidationError",
        400
      );
    }
    const listOf = (
      value: unknown,
      name: string
    ): string[] | undefined => {
      if (value === undefined) return undefined;
      if (
        !Array.isArray(value) ||
        value.some(
          (item) => typeof item !== "string" || !item.trim().length
        )
      ) {
        throw new HarnessError(
          `${name} must be a list of agent ids`,
          "ValidationError",
          400
        );
      }
      return value.map((item: string) => item.trim());
    };
    const add = listOf(patch.add, "add");
    const remove = listOf(patch.remove, "remove");
    if (
      patch.lead !== undefined &&
      patch.lead !== null &&
      (typeof patch.lead !== "string" || !patch.lead.trim().length)
    ) {
      throw new HarnessError(
        "lead must be an agent id or null",
        "ValidationError",
        400
      );
    }
    const session = await this.sessions.getSession(roomId, ...args);
    if (!session.room) {
      throw new HarnessError(
        "This conversation is not a room",
        "RoomNotFoundError",
        404
      );
    }
    if (add?.length) {
      const profiles = Service.get<AgentProfileService>(
        "harness-agent-profiles"
      );
      for (const agentId of add) {
        try {
          await profiles.getStored(agentId, ...args);
        } catch (error: unknown) {
          if (error instanceof AgentProfileNotFoundError) {
            throw new HarnessError(
              `Agent "${agentId}" was not found`,
              "NotFoundError",
              404
            );
          }
          throw error;
        }
      }
    }
    let members = [...session.room.members];
    for (const agentId of add ?? []) {
      if (!members.includes(agentId)) members.push(agentId);
    }
    const removed: string[] = [];
    for (const agentId of remove ?? []) {
      if (members.includes(agentId)) {
        members = members.filter((member) => member !== agentId);
        removed.push(agentId);
      }
    }
    if (members.length > 12) {
      throw new HarnessError(
        "A room has at most 12 agents.",
        "RoomLimitError",
        400
      );
    }
    let lead = session.room.lead;
    if (removed.includes(lead ?? "")) lead = undefined;
    if (patch.lead === null) {
      lead = undefined;
    } else if (patch.lead !== undefined) {
      const wanted = patch.lead.trim();
      if (!members.includes(wanted)) {
        throw new HarnessError(
          "The lead must be in the room",
          "ValidationError",
          400
        );
      }
      lead = wanted;
    }
    const updated = await this.sessions.updateSession(
      roomId,
      { room: { members, ...(lead ? { lead } : {}) } },
      ...args
    );
    if (removed.length > 0) {
      try {
        await Service.get<TaskFlowService>("harness-task-flow").roomAgentRemoved(
          roomId,
          removed,
          ...args
        );
      } catch (error: unknown) {
        log.warn(`Could not end the answer of a removed agent of "${roomId}"`, {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    log.info(`Updated room "${roomId}"`, { members: members.length });
    return updated;
  }

  private enqueueAgentConversation<T>(
    key: string,
    work: () => Promise<T>
  ): Promise<T> {
    const previous = this.agentConversationQueues.get(key) ?? Promise.resolve();
    const result = previous.then(work, work);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.agentConversationQueues.set(key, tail);
    void tail.then(() => {
      if (this.agentConversationQueues.get(key) === tail) {
        this.agentConversationQueues.delete(key);
      }
    });
    return result;
  }

  /**
   * @description Every agent of the library, by name, with what it does now in one workspace
   * @summary One reading of the profiles, of the sessions and of the tasks of the workspace. The
   * state follows {@link agentActivity}: the main conversation running, a task working or waiting,
   * a question or an approval pending. The title of the newest task in play is `on`; the main
   * conversation answered is the newest one of that agent in that workspace that is not archived.
   * @param {string} workspaceId - the workspace.
   * @param {...MaybeContextualArg<any>} args - request-scoped decaf context.
   * @returns {Promise<AgentConversationRow[]>} one row for each agent, sorted by name and then by id.
   * @throws {HarnessError} `400` without a workspace id, `404` for an unknown workspace.
   * @method
   */
  async agentConversations(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentConversationRow[]> {
    const { log } = (await this.logCtx(args, "agentConversations", true)).for(
      this.agentConversations
    );
    const workspace =
      typeof workspaceId === "string" ? workspaceId.trim() : "";
    if (!workspace.length) {
      throw new HarnessError(
        "workspaceId is required",
        "ValidationError",
        400
      );
    }
    await this.resolveContext({ workspaceId: workspace }, ...args);
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const tasks = Service.get<TaskService>("harness-tasks");
    const [views, sessions, rawTasks] = await Promise.all([
      profiles.list(...args),
      this.sessions.listSessions(...args),
      tasks.list(
        {
          workspaceId: workspace,
          kinds: TASK_KINDS.filter((kind) => kind !== "list"),
        },
        ...args
      ),
    ]);
    const listed: TaskView[] = await Promise.all(
      rawTasks.map((task) => withApprovalWaiting(task))
    );
    const archived = new Set(await this.workspaces().archivedSessions(...args));
    const mainOf = new Map<string, Session>();
    for (const session of sessions) {
      if (
        !session.agentMain ||
        !session.agentProfileId ||
        session.workspaceId !== workspace ||
        session.status === "archived" ||
        archived.has(session.sessionId)
      ) {
        continue;
      }
      const current = mainOf.get(session.agentProfileId);
      if (
        !current ||
        new Date(session.createdAt).getTime() >
          new Date(current.createdAt).getTime()
      ) {
        mainOf.set(session.agentProfileId, session);
      }
    }
    const interactions = Service.get<InteractionService>("harness-interactions");
    const rows: AgentConversationRow[] = views.map((view) => {
      const sessionId = mainOf.get(view.id)?.sessionId;
      const running = sessionId ? this.sessions.isTurnRunning(sessionId) : false;
      const asked = sessionId
        ? listed.some(
            (task) =>
              task.requesterSessionId === sessionId &&
              task.status !== "done" &&
              task.status !== "cancelled"
          ) || interactions.answerable(sessionId).length > 0
        : false;
      const { state, on } = agentActivity(view.id, listed, { running, asked });
      return {
        agentId: view.id,
        callName: view.callName ?? "",
        name: view.name,
        ...(view.role ? { role: view.role } : {}),
        state,
        ...(on ? { on } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(view.paused ? { paused: view.paused } : {}),
      };
    });
    rows.sort(
      (left, right) =>
        left.name.localeCompare(right.name) ||
        left.agentId.localeCompare(right.agentId)
    );
    log.debug(`Read ${rows.length} agent conversation row(s)`);
    return rows;
  }

  /**
   * @description Read the persisted context of one session
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionContextView>} the scope discriminant and ids.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   */
  async getContext(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionContextView> {
    const session = await this.get(sessionId, ...args);
    return this.contextView(session);
  }

  /**
   * @description Replace the project/workspace context of one session
   * @summary Applies supplied context fields to the current context, validates
   * the resulting scope, persists it with cleared fields removed, detaches the
   * session from a previously bound workspace when the workspace changes or is
   * cleared, and best-effort attaches the session to the new workspace scope.
   * Switch scope kinds by clearing the previous field in the same request.
   * @param {string} sessionId - the session to update.
   * @param {SetSessionContextBody} body - the fields to set; null/empty clears.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionContextView>} the persisted context.
   * @throws {HarnessError} when neither field is supplied or the scope is invalid.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   */
  async setContext(
    sessionId: string,
    body: SetSessionContextBody,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionContextView> {
    const current = await this.get(sessionId, ...args);
    if (!body || typeof body !== "object") {
      throw new HarnessError("A session context is required", "ValidationError", 400);
    }
    const hasProject = Object.prototype.hasOwnProperty.call(body, "projectId");
    const hasWorkspace = Object.prototype.hasOwnProperty.call(body, "workspaceId");
    if (!hasProject && !hasWorkspace) {
      throw new HarnessError(
        "Pass projectId or workspaceId to change the session context",
        "ValidationError",
        400
      );
    }
    const requested: SetSessionContextBody = {
      projectId: hasProject ? body.projectId : current.projectId,
      workspaceId: hasWorkspace ? body.workspaceId : current.workspaceId,
    };
    const context = await this.resolveContext(requested, ...args);
    const previousWorkspaceId = current.workspaceId;
    const updated = await this.sessions.updateSession(
      sessionId,
      {
        projectId: context.projectId ?? "",
        workspaceId: context.workspaceId ?? "",
      },
      ...args
    );
    if (
      previousWorkspaceId &&
      previousWorkspaceId !== updated.workspaceId
    ) {
      try {
        await this.workspaces().detachSession(
          previousWorkspaceId,
          updated.sessionId,
          ...args
        );
      } catch {
        // the context write is the source of truth; attachment is best effort
      }
    }
    if (updated.workspaceId) {
      try {
        await this.workspaces().attachSession(
          updated.workspaceId,
          updated.sessionId,
          ...args
        );
      } catch {
        // the context write is the source of truth; attachment is best effort
      }
    }
    return this.contextView(updated);
  }

  /**
   * @description Persist session-specific settings
   * @summary Stores an object settings map, or clears the stored settings when
   * `settings` is `null` or `undefined`; arrays and non-object values are
   * rejected.
   * @param {string} sessionId - the session to update.
   * @param {(Record<string, any>|null|undefined)} settings - the settings to
   * store, or `null`/`undefined` to clear.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session>} the updated session.
   * @throws {HarnessError} when `settings` is an array or non-object value.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   */
  async setSettings(
    sessionId: string,
    settings: Record<string, any> | null | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    if (
      settings !== undefined &&
      settings !== null &&
      (typeof settings !== "object" || Array.isArray(settings))
    ) {
      throw new HarnessError(
        "Session settings must be an object",
        "ValidationError",
        400
      );
    }
    if (
      settings &&
      typeof settings === "object" &&
      !Array.isArray(settings) &&
      "autoCompact" in settings
    ) {
      const autoCompact = (settings as Record<string, unknown>)["autoCompact"];
      if (autoCompact !== "auto" && autoCompact !== "200k" && autoCompact !== "1m") {
        throw new HarnessError(
          'Session settings "autoCompact" must be one of "auto", "200k", or "1m"',
          "ValidationError",
          400
        );
      }
    }
    return this.sessions.updateSession(
      sessionId,
      { settings: (settings ?? null) as Record<string, any> | null },
      ...args
    );
  }

  /**
   * @description Read the server-side graph-involvement signal of a session
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionGraphSignal>} the signal used to gate the graph panel.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   */
  async graphSignal(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionGraphSignal> {
    await this.get(sessionId, ...args);
    return this.graphSignalService.inspect(sessionId, ...args);
  }

  /**
   * @description Project a persisted session row into its context view.
   * @summary Returns the scope discriminant and only the matching id; a row
   * with neither context field yields `scope: "none"`.
   * @param {Session} session - persisted session row.
   * @returns {SessionContextView} the typed context view.
   * @private
   */
  private contextView(session: Session): SessionContextView {
    if (session.projectId) {
      return {
        sessionId: session.sessionId,
        scope: "project",
        projectId: session.projectId,
      };
    }
    if (session.workspaceId) {
      return {
        sessionId: session.sessionId,
        scope: "workspace",
        workspaceId: session.workspaceId,
      };
    }
    return { sessionId: session.sessionId, scope: "none" };
  }

  /**
   * @description List sessions, newest first
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session[]>} the persisted sessions.
   * @method
   * @memberOf SessionsApiService
   */
  async list(...args: MaybeContextualArg<any>): Promise<Session[]> {
    const { log } = (await this.logCtx(args, "list", true)).for(this.list);
    const sessions = (await Repository.forModel<Session, Repo<Session>>(Session)
      .select()
      .orderBy("createdAt", OrderDirection.DSC)
      .execute(...args)) as Session[];
    log.debug(`Listed ${sessions.length} harness session(s)`);
    return sessions.map((session) => this.shown(session));
  }

  /**
   * @description One page of the archived conversations, the most recent first
   * @summary The rows, the filter, the order and the total come from the paginator of the persistence.
   * A page after the last one has no rows, so a list that shrank meanwhile is not a failure.
   * @param {SessionPageFilter & { page?: unknown, limit?: unknown }} query - filter, page from 1 and rows of a page.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionPage<Session>>} the rows and the total of the filter.
   * @throws {HarnessError} `400` when `page` or `limit` is not a number written with decimal digits in its range.
   * @method
   * @memberOf SessionsApiService
   */
  async archivedPage(
    query: SessionPageFilter & { page?: unknown; limit?: unknown } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionPage<Session>> {
    const { log, ctxArgs } = (await this.logCtx(args, "archivedPage", true)).for(this.archivedPage);
    const page = pageNumber(query.page, "page", Number.MAX_SAFE_INTEGER, 1);
    const limit = pageNumber(query.limit, "limit", SESSION_PAGE_MAX, 60);
    const { rows, total } = await this.readPage(
      this.filtered(await this.archivedCondition(...ctxArgs), query),
      page,
      limit,
      ...ctxArgs
    );
    log.debug(`Read ${rows.length} of ${total} archived session(s)`);
    return { rows: rows.map((session) => this.shown(session)), total };
  }

  /**
   * @description One page of the conversations of a workspace, the most recent first
   * @summary No archived one, and no delegated one, which no list shows. The pinned ones come apart, with page 1.
   * The orchestrations and the main conversations of agents that are not pinned come apart too, with page 1 and
   * no search: their ids leave `rows` and `total`.
   * @param {SessionPageFilter & { page?: unknown, limit?: unknown }} query - filter, page from 1 and rows of a page.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionListPage<Session>>} the rows, the total without the pinned, orchestration and agent ones,
   * the pinned ones, the orchestrations and the agents.
   * @throws {HarnessError} `400` when `page` or `limit` is not a whole number in its range.
   * @method
   * @memberOf SessionsApiService
   */
  async listPage(
    query: SessionPageFilter & { page?: unknown; limit?: unknown } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionListPage<Session>> {
    const { log, ctxArgs } = (await this.logCtx(args, "listPage", true)).for(this.listPage);
    const page = pageNumber(query.page, "page", Number.MAX_SAFE_INTEGER, 1);
    const limit = pageNumber(query.limit, "limit", SESSION_PAGE_MAX, 60);
    const rows = this.rows();
    const search = query.search?.trim();
    const pinned = search ? [] : await this.workspaces().pinnedSessions(...ctxArgs);
    const listed = await this.listedCondition(query, ...ctxArgs);
    const apart =
      page === 1 && pinned.length
        ? ((await rows
            .select()
            .where(listed.and(rows.attr("sessionId").in(pinned)))
            .orderBy("updatedAt", OrderDirection.DSC)
            .execute(...ctxArgs)) as Session[])
        : [];
    const orchestrationIds = search
      ? []
      : ((await rows
          .select(["sessionId"])
          .where(listed.and(rows.attr("orchestration").exists(true)))
          .execute(...ctxArgs)) as Pick<Session, "sessionId">[])
          .map(({ sessionId }) => sessionId)
          .filter((sessionId) => !pinned.includes(sessionId));
    const agentIds = search
      ? []
      : ((await rows
          .select(["sessionId"])
          .where(
            listed.and(
              rows.attr("agentMain").eq(true).or(rows.attr("room").exists(true))
            )
          )
          .execute(...ctxArgs)) as Pick<Session, "sessionId">[])
          .map(({ sessionId }) => sessionId)
          .filter(
            (sessionId) =>
              !pinned.includes(sessionId) && !orchestrationIds.includes(sessionId)
          );
    const found = await this.readPage(
      this.without(listed, "sessionId", [
        ...pinned,
        ...orchestrationIds,
        ...agentIds,
      ]),
      page,
      limit,
      ...ctxArgs
    );
    const orchestrationApart =
      page === 1 && orchestrationIds.length
        ? ((await rows
            .select()
            .where(listed.and(rows.attr("sessionId").in(orchestrationIds)))
            .orderBy("updatedAt", OrderDirection.DSC)
            .thenBy("sessionId", OrderDirection.ASC)
            .execute(...ctxArgs)) as Session[])
        : [];
    const agentApart =
      page === 1 && agentIds.length
        ? ((await rows
            .select()
            .where(listed.and(rows.attr("sessionId").in(agentIds)))
            .orderBy("updatedAt", OrderDirection.DSC)
            .thenBy("sessionId", OrderDirection.ASC)
            .execute(...ctxArgs)) as Session[])
        : [];
    log.debug(
      `Read ${found.rows.length} of ${found.total} session(s), ${apart.length} pinned, ${orchestrationApart.length} orchestration and ${agentApart.length} agent`
    );
    const withLineage = async (session: Session) =>
      Object.assign(this.shown(session), { lineage: await this.lineageOf(session, ...ctxArgs) });
    return {
      rows: await Promise.all(found.rows.map(withLineage)),
      total: found.total,
      pinned: await Promise.all(apart.map(withLineage)),
      orchestrations: await Promise.all(orchestrationApart.map(withLineage)),
      agents: await Promise.all(agentApart.map(withLineage)),
    };
  }

  /**
   * @description The workspaces that have an archived conversation, each with how many match a search
   * @summary No conversation is given: a group asks its own by {@link archivedPage}. The workspace of the most recent
   * conversation comes first, whatever the search, so a group never changes place while one types.
   * @param {Pick<SessionPageFilter, "search">} query - text the title contains.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<ArchivedGroup[]>} every such workspace, also with a total of 0.
   * @method
   * @memberOf SessionsApiService
   */
  async archivedGroups(
    { search }: Pick<SessionPageFilter, "search"> = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ArchivedGroup[]> {
    const { log, ctxArgs } = (await this.logCtx(args, "archivedGroups", true)).for(this.archivedGroups);
    const archived = await this.archivedCondition(...ctxArgs);
    // ponytail: one pass over two columns; a count of the database for each workspace if there are hundreds of thousands.
    const workspacesOf = async (condition: Condition<Session>): Promise<string[]> =>
      (
        (await this.rows()
          .select(["workspaceId", "updatedAt"])
          .where(condition)
          .orderBy("updatedAt", OrderDirection.DSC)
          .execute(...ctxArgs)) as Pick<Session, "workspaceId">[]
      ).map(({ workspaceId }) => workspaceId || SESSION_NO_WORKSPACE);
    const every = await workspacesOf(archived);
    const matching = search?.trim() ? await workspacesOf(this.filtered(archived, { search })) : every;
    const totals = new Map<string, number>(every.map((workspace) => [workspace, 0]));
    for (const workspace of matching) totals.set(workspace, (totals.get(workspace) ?? 0) + 1);
    const titles = await this.workspaces().titles(...ctxArgs);
    log.debug(`Counted ${matching.length} archived session(s) of ${totals.size} workspace(s)`);
    return [...totals].map(([workspace, total]) => {
      const title = titles.get(workspace);
      return { workspace, ...(title ? { title } : {}), total };
    });
  }

  /**
   * @description Ids of every archived conversation of a filter, also the ones no page has read
   * @param {SessionPageFilter} query - the filter.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<string[]>} the ids.
   * @method
   * @memberOf SessionsApiService
   */
  async archivedIds(
    query: SessionPageFilter = {},
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const { log, ctxArgs } = (await this.logCtx(args, "archivedIds", true)).for(this.archivedIds);
    const rows = (await this.rows()
      .select(["sessionId"])
      .where(this.filtered(await this.archivedCondition(...ctxArgs), query))
      .execute(...ctxArgs)) as Pick<Session, "sessionId">[];
    log.debug(`Read the ids of ${rows.length} archived session(s)`);
    return rows.map(({ sessionId }) => sessionId);
  }

  /** One page of a condition by the paginator of the persistence, the most recent first. A page after the last one has no rows. */
  private async readPage(
    condition: Condition<Session>,
    page: number,
    limit: number,
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: Session[]; total: number }> {
    const pager = await this.rows()
      .select()
      .where(condition)
      .orderBy("updatedAt", OrderDirection.DSC)
      // Two conversations of the same moment keep one order, or a page could repeat a row.
      .thenBy("sessionId", OrderDirection.ASC)
      .paginate(limit, ...args);
    try {
      return { rows: (await pager.page(page, ...args)) as Session[], total: pager.count ?? 0 };
    } catch (error: unknown) {
      if (!(error instanceof PagingError)) throw error;
      return { rows: [], total: pager.count ?? 0 };
    }
  }

  /** What a menu lists: of the workspace by the row or by the registry, not archived and not delegated. */
  private async listedCondition(
    { workspace, search }: SessionPageFilter,
    ...args: MaybeContextualArg<any>
  ): Promise<Condition<Session>> {
    const rows = this.rows();
    const [first, ...others] = DELEGATED_SESSION_ORIGINS;
    const origin = rows.attr("origin");
    // Most conversations have no origin, and in CouchDB "different" finds only rows that have the field.
    const ordinary = origin.exists(false).or(this.without(origin.dif(first), "origin", others));
    const listed = this.without(
      rows.attr("status").dif("archived").and(ordinary),
      "sessionId",
      await this.workspaces().archivedSessions(...args)
    );
    if (workspace && workspace !== SESSION_NO_WORKSPACE) {
      const accounted = await this.workspaces().sessionsOf(workspace, ...args);
      const own = rows.attr("workspaceId").eq(workspace).or(rows.attr("sessionId").in(accounted));
      return this.filtered(listed.and(own), { search });
    }
    return this.filtered(listed, { workspace, search });
  }

  /**
   * The condition without some values of a field. The query has no "not in", and the negation of a group is not the same in
   * every adapter: one "different" for each value, joined two by two so that thousands do not make a chain as deep.
   */
  private without(
    condition: Condition<Session>,
    field: "sessionId" | "origin",
    values: readonly string[]
  ): Condition<Session> {
    let parts = values.map((value) => this.rows().attr(field).dif(value));
    while (parts.length > 1) {
      parts = parts.flatMap((part, index) => (index % 2 ? [] : [parts[index + 1] ? part.and(parts[index + 1]) : part]));
    }
    return parts.length ? condition.and(parts[0]) : condition;
  }

  /** The conversation of a session and the one it was forked from, going up its rewinds. */
  private async lineageOf(session: Session, ...args: MaybeContextualArg<any>): Promise<SessionLineage> {
    const startOf = async (from: Session): Promise<Session> => {
      const climbed = new Set<string>(); // guards against a circular lineage
      let start = from;
      while (start.origin === "rewind" && start.parentSessionId && !climbed.has(start.sessionId)) {
        climbed.add(start.sessionId);
        const source = await this.sessions.getSession(start.parentSessionId, ...args).catch(() => undefined);
        if (!source) break;
        start = source;
      }
      return start;
    };
    const start = await startOf(session);
    const forkedFrom = start.origin === "fork" ? start.parentSessionId : undefined;
    if (!forkedFrom) return { conversationId: start.sessionId };
    const parent = await this.sessions.getSession(forkedFrom, ...args).catch(() => undefined);
    return {
      conversationId: start.sessionId,
      forkedFrom,
      parentConversationId: parent ? (await startOf(parent)).sessionId : forkedFrom,
    };
  }

  /** The stored sessions, asked with the conditions as they are and never as a prepared statement. */
  private rows(): Repo<Session> {
    return Repository.forModel<Session, Repo<Session>>(Session).override({
      forcePrepareSimpleQueries: false,
      forcePrepareComplexQueries: false,
    });
  }

  /** Archived in the registry, or on its own row, as a rewind does with its source. */
  private async archivedCondition(...args: MaybeContextualArg<any>): Promise<Condition<Session>> {
    // ponytail: the ids go in the query, one comparison for each row and id; a field on the row if there are tens of thousands.
    const ids = await this.workspaces().archivedSessions(...args);
    const rows = this.rows();
    return rows.attr("sessionId").in(ids).or(rows.attr("status").eq("archived"));
  }

  /** The condition with the workspace and the title of a filter. */
  private filtered(condition: Condition<Session>, { workspace, search }: SessionPageFilter): Condition<Session> {
    const rows = this.rows();
    const term = search?.trim().slice(0, 500);
    let all = condition;
    if (workspace) {
      const attr = rows.attr("workspaceId");
      all = all.and(
        workspace === SESSION_NO_WORKSPACE ? attr.exists(false).or(attr.eq("")) : attr.eq(workspace)
      );
    }
    return term ? all.and(rows.attr("title").regexp(anyCase(term))) : all;
  }

  /**
   * @description Read one session
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session>} the persisted session.
   * @method
   * @memberOf SessionsApiService
   */
  async get(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const session = await this.sessions.getSession(sessionId, ...args);
    log.debug(`Read harness session "${sessionId}"`);
    return session;
  }

  /**
   * @description Read one session together with its graph-involvement signal and its activity
   * @summary The dedicated `GET /sessions/:id/graph` route exposes the signal
   * for polling clients; this combined view lets a client decide whether to
   * render the graph panel from the normal session read. `running` tells whether a
   * turn runs now in this process: the log alone cannot, because a server that
   * stopped in the middle of a turn leaves it open. `pendingMessages` has the ids of
   * the accepted messages whose turn has not settled, running or queued.
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session>} the session; the result carries the added `graph`,
   * `running` and `pendingMessages` properties.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   */
  async getWithGraph(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session & { graph: SessionGraphSignal } & SessionActivity> {
    const session = await this.get(sessionId, ...args);
    const graph = await this.graphSignalService.inspect(sessionId, ...args);
    const pendingMessages = [...this.turns]
      .filter(([, turn]) => turn.sessionId === sessionId && !turn.controller.signal.aborted)
      .map(([messageId]) => messageId);
    return Object.assign(new Session(this.shown(session)), {
      graph,
      running: this.tracking.isTurnInProgress(sessionId),
      pendingMessages,
    });
  }

  /** The session as it reads today, see `LlmSelector.replacedSelection`. Nothing is written. */
  private shown(session: Session): Session {
    if (!session.provider) return session;
    const { provider, model } = this.llm.replacedSelection({
      provider: session.provider,
      model: session.model,
    });
    return provider === session.provider
      ? session
      : (new Session({ ...session, provider, model }) as Session);
  }

  /**
   * @description Read the durable events of a session
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionEvent[]>} events in ascending sequence order.
   * @method
   * @memberOf SessionsApiService
   */
  async events(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent[]> {
    const { log } = (await this.logCtx(args, "events", true)).for(this.events);
    const events = await this.sessions.history(sessionId, ...args);
    log.debug(`Read ${events.length} event(s) for session "${sessionId}"`);
    return events;
  }

  /**
   * @description Read the current goal of a session
   * @summary Validates the session (404 when unknown) and returns the durable
   * goal snapshot with its process-local activation, or `null` when no goal is
   * current.
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<GoalView | null>} the current goal, or `null`.
   * @method
   * @memberOf SessionsApiService
   */
  async getGoal(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView | null> {
    const { log } = (await this.logCtx(args, "getGoal", true)).for(this.getGoal);
    await this.get(sessionId, ...args);
    const goal = await this.goals().get(sessionId, ...args);
    log.debug(`Read the goal of harness session "${sessionId}"`);
    return goal ?? null;
  }

  /**
   * @description Replace the objective of the current goal
   * @param {string} sessionId - the session whose goal changes.
   * @param {GoalEditBody} body - compare-and-set reference and replacement objective.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<GoalView>} the updated goal.
   * @method
   * @memberOf SessionsApiService
   */
  async editGoal(
    sessionId: string,
    body: GoalEditBody = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    const { log } = (await this.logCtx(args, "editGoal", true)).for(this.editGoal);
    await this.get(sessionId, ...args);
    await this.sessions.assertDeviceMayWrite(sessionId);
    const goal = await this.goals().edit(
      sessionId,
      this.goalRefOf(body),
      { objective: typeof body?.objective === "string" ? body.objective : "" },
      ...args
    );
    log.debug(`Edited the goal of harness session "${sessionId}"`);
    return goal;
  }

  /**
   * @description Pause the current goal
   * @param {string} sessionId - the session whose goal changes.
   * @param {GoalRefBody} body - compare-and-set reference.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<GoalView>} the paused goal.
   * @method
   * @memberOf SessionsApiService
   */
  async pauseGoal(
    sessionId: string,
    body: GoalRefBody = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    const { log } = (await this.logCtx(args, "pauseGoal", true)).for(this.pauseGoal);
    await this.get(sessionId, ...args);
    await this.sessions.assertDeviceMayWrite(sessionId);
    const goal = await this.goals().pause(sessionId, this.goalRefOf(body), ...args);
    log.debug(`Paused the goal of harness session "${sessionId}"`);
    return goal;
  }

  /**
   * @description Resume the current goal
   * @param {string} sessionId - the session whose goal changes.
   * @param {GoalRefBody} body - compare-and-set reference.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<GoalView>} the resumed goal.
   * @method
   * @memberOf SessionsApiService
   */
  async resumeGoal(
    sessionId: string,
    body: GoalRefBody = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    const { log } = (await this.logCtx(args, "resumeGoal", true)).for(this.resumeGoal);
    await this.get(sessionId, ...args);
    await this.sessions.assertDeviceMayWrite(sessionId);
    const goal = await this.goals().resume(sessionId, this.goalRefOf(body), ...args);
    log.debug(`Resumed the goal of harness session "${sessionId}"`);
    return goal;
  }

  /**
   * @description Clear the current goal with a tombstone
   * @param {string} sessionId - the session whose goal changes.
   * @param {GoalRefBody} body - compare-and-set reference.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<GoalRef>} the clear tombstone reference.
   * @method
   * @memberOf SessionsApiService
   */
  async clearGoal(
    sessionId: string,
    body: GoalRefBody = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GoalRef> {
    const { log } = (await this.logCtx(args, "clearGoal", true)).for(this.clearGoal);
    await this.get(sessionId, ...args);
    await this.sessions.assertDeviceMayWrite(sessionId);
    const cleared = await this.goals().clear(sessionId, this.goalRefOf(body), ...args);
    log.debug(`Cleared the goal of harness session "${sessionId}"`);
    return cleared;
  }

  /** Validate the compare-and-set reference of a goal mutation body. */
  private goalRefOf(body: GoalRefBody | undefined): GoalRef {
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const revision = body?.revision;
    if (
      !id ||
      typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      revision < 1
    ) {
      throw new HarnessError(
        "A goal mutation requires the current goal id and revision",
        "ValidationError",
        400
      );
    }
    return { id, revision };
  }

  /**
   * @description Delete a conversation for good
   * @summary Delegates to {@link SessionDeletionService}, the single decider of
   * a deletion: it reads the workspace setting, refuses `403` when off, stops
   * or refuses running work, removes the conversation and what belongs to it
   * and answers the removed conversation ids.
   * @param {string} sessionId - conversation to delete.
   * @param {{ stopActivity?: boolean, archivedOnly?: boolean }} [options] - stop what runs instead of refusing `409`;
   * refuse `409` when the conversation is no longer archived.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionDeletionResult>} the requested id and every removed conversation.
   * @throws {HarnessError} `403` when the setting is off, `404` when unknown, `409` with the activity when work runs and `stopActivity` is not given, or when `archivedOnly` is given and the conversation is no longer archived.
   * @method
   * @memberOf SessionsApiService
   */
  async deleteSession(
    sessionId: string,
    options: { stopActivity?: boolean; archivedOnly?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionDeletionResult> {
    return this.deletion.deleteSession(
      sessionId,
      { stopActivity: options?.stopActivity === true, archivedOnly: options?.archivedOnly === true },
      ...args
    );
  }

  /**
   * @description Rename a session with a cleaned, pinned title
   * @summary Normalizes the title through {@link SessionTitleService.rename},
   * which appends a `session/title` event with `source.kind: "user"`; the log
   * copies it to the session row and tells the pages.
   * @param {string} sessionId - the session to rename.
   * @param {unknown} title - raw title text.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<RenameSessionView>} the session id and the title as kept.
   * @throws {SessionNotFoundError} `404` when the session has no row.
   * @throws {HarnessError} `400` when the title is not a string or is empty after cleaning.
   * @method
   * @memberOf SessionsApiService
   */
  async rename(
    sessionId: string,
    title: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<RenameSessionView> {
    const { log } = (await this.logCtx(args, "rename", true)).for(
      this.rename
    );
    const renamed = await this.titles.rename(
      sessionId,
      title as string,
      ...args
    );
    log.info(`Renamed harness session "${sessionId}"`);
    return { sessionId, title: renamed.title };
  }

  /**
   * @description Fork a session at a durable message or after the last finished turn
   * @summary Validates the session (404 when unknown). A supplied `messageId`
   * must be a non-empty string and match a durable `assistant/message` or
   * `user/message` event (400 otherwise); the boundary is the closing
   * `turn/end` seq of that turn, or the message event seq when no completed
   * turn end follows. With no `messageId`, the boundary is the seq of the last
   * `turn/end`; a session with none finished is `409` `SessionForkError`. Forks
   * through {@link SessionLogService.forkSession} with `origin: "fork"` and
   * leaves the source session active and listed; no child is created on error.
   * A child of a workspace-scoped source is best-effort attached to that
   * workspace.
   * @param {string} sessionId - the source session id.
   * @param {ForkSessionBody} body - optional message id and optional child title.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<ForkSessionView>} the child session id, source id and boundary seq.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @throws {HarnessError} `400` when `messageId` is present but not a non-empty string or unknown, `409` when no message is given and no turn finished.
   * @method
   * @memberOf SessionsApiService
   */
  async forkSession(
    sessionId: string,
    body: Partial<ForkSessionBody> = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ForkSessionView> {
    const { log } = (await this.logCtx(args, "forkSession", true)).for(
      this.forkSession
    );
    const rawMessageId = body?.messageId;
    if (
      rawMessageId !== undefined &&
      (typeof rawMessageId !== "string" || rawMessageId.trim().length === 0)
    ) {
      throw new HarnessError(
        "A fork requires the message id",
        "ValidationError",
        400
      );
    }
    const messageId =
      typeof rawMessageId === "string" ? rawMessageId.trim() : undefined;
    await this.sessions.getSession(sessionId, ...args);
    const events = await this.sessions.history(sessionId, ...args);
    let boundarySeq: number;
    if (messageId !== undefined) {
      const targetIndex = events.findIndex((event) =>
        forkMessageMatches(event, messageId)
      );
      if (targetIndex < 0) {
        throw new HarnessError(
          `Session "${sessionId}" has no durable message "${messageId}" to fork at`,
          "SessionForkError",
          400
        );
      }
      boundarySeq = events[targetIndex].seq;
      for (let index = targetIndex + 1; index < events.length; index += 1) {
        const candidate = events[index];
        if (candidate.type === "turn/end") {
          boundarySeq = candidate.seq;
          break;
        }
        if (candidate.type === "turn/start") break;
      }
    } else {
      const lastEnd = [...events]
        .reverse()
        .find((event) => event.type === "turn/end");
      if (!lastEnd) {
        throw new HarnessError(
          `Session "${sessionId}" has no finished turn to fork after`,
          "SessionForkError",
          409
        );
      }
      boundarySeq = lastEnd.seq;
    }
    const title =
      typeof body?.title === "string" && body.title.trim().length > 0
        ? body.title.trim()
        : undefined;
    const result = await this.sessions.forkSession(
      {
        sourceSessionId: sessionId,
        boundarySeq,
        origin: "fork",
        ...(title ? { title } : {}),
      },
      ...args
    );
    await this.attachToWorkspace(result.session, log, ...args);
    log.info(
      `Forked session "${sessionId}" into "${result.childSessionId}" at seq ${result.boundarySeq}`
    );
    return {
      sessionId: result.childSessionId,
      sourceSessionId: result.sourceSessionId,
      boundarySeq: result.boundarySeq,
    };
  }

  /**
   * @description Enqueue a user message and start an agent turn
   * @summary For a room, the message is stored by `TaskFlowService.sayInRoom`
   * as `user/message` and no agent turn is queued. Elsewhere the message is
   * committed by the agent loop (as `user/message`), so this method only
   * validates and schedules. Attachment references are
   * resolved through `AttachmentService.composeUserMessage` before anything is
   * queued: every id must exist and belong to the caller, and the stored user
   * message keeps only the attachment references, never the bytes. Before
   * queuing, the session's persisted provider/model routing hint is resolved
   * through the LLM selector and updated when stale, so a restarted session uses
   * the active default. Turns run one at a time per session; failures are logged
   * and recorded instead of escaping the HTTP request.
   * @param {string} sessionId - the target session.
   * @param {string | { content: string; attachments?: readonly unknown[] }} input - the user input, or a message object carrying the input and the uploaded attachment ids (`{ id }`); content may be empty when attachments are given.
   * @param {...MaybeContextualArg} args - request-scoped decaf context (always trailing).
   * @return {Promise<EnqueuedMessage>} the enqueue receipt, with the id given to the user message.
   * @throws {HarnessError} `400` for a missing input or malformed attachment list, `503` when attachment storage is unavailable, and the attachment error (`403`/`404`) when an id cannot be cited.
   * @method
   * @memberOf SessionsApiService
   */
  async sendMessage(
    sessionId: string,
    input:
      | string
      | {
          content: string;
          attachments?: readonly unknown[];
          provider?: string;
          model?: string;
          reasoningEffort?: string;
          fastMode?: boolean;
        },
    ...args: MaybeContextualArg<any>
  ): Promise<EnqueuedMessage> {
    const { log, ctx } = (
      await this.logCtx(args, "sendMessage", true)
    ).for(this.sendMessage);
    if (!sessionId) {
      throw new HarnessError("A session id is required", "ValidationError", 400);
    }
    await this.sessions.assertDeviceMayWrite(sessionId);
    const content = typeof input === "string" ? input : input?.content;
    const attachments = typeof input === "string" ? undefined : input?.attachments;
    const attachmentIds = attachmentIdsOf(attachments);
    if (
      typeof content !== "string" ||
      (content.trim().length === 0 && attachmentIds.length === 0)
    ) {
      throw new HarnessError(
        "A message must carry non-empty content or at least one attachment",
        "ValidationError",
        400
      );
    }
    const messageId = `user-${randomUUID()}`;
    let composed: LlmMessage | undefined;
    if (attachmentIds.length > 0) {
      const store = this.attachments();
      if (!store?.isReady) {
        throw new HarnessError(
          "Attachment storage is not available on this server",
          "AttachmentUnavailableError",
          503
        );
      }
      composed = await store.composeUserMessage(
        { text: content, attachmentIds, id: messageId },
        ...args
      );
    }
    const session = this.shown(await this.sessions.getSession(sessionId, ...args));
    if (session.room) {
      const roomMessage = composed ?? {
        id: messageId,
        role: "user" as const,
        content,
      };
      await Service.get<TaskFlowService>("harness-task-flow").sayInRoom(
        { sessionId },
        roomMessage,
        ...args
      );
      log.info(`Accepted user message for room "${sessionId}"`);
      return { sessionId, accepted: true, queuedAt: Date.now(), messageId };
    }
    if (session.agentMain && session.agentProfileId) {
      try {
        const runtime = await Service.get<AgentProfileService>(
          "harness-agent-profiles"
        ).runtimeForRun(session.agentProfileId, undefined, ...args);
        if (runtime.revision !== session.agentRevision) {
          await this.sessions.updateSession(
            sessionId,
            {
              agentRevision: runtime.revision,
              provider: runtime.route.provider || "",
              model: runtime.route.model ?? "",
            },
            ...args
          );
        }
      } catch (error: unknown) {
        if (!(error instanceof AgentProfileNotFoundError)) throw error;
      }
    }
    const stop = await this.projects().stopped(
      {
        ...(session.projectId ? { projectId: session.projectId } : {}),
        ...(session.workspaceId ? { workspaceId: session.workspaceId } : {}),
      },
      ...args
    );
    if (stop && !session.taskId) throw new ProjectPausedError(stop);
    const agentOwned = Boolean(
      (session as unknown as { agentProfileId?: string }).agentProfileId
    );
    const resolved = this.llm.resolveSelection({
      ...(session.provider ? { provider: session.provider } : {}),
      ...(session.model ? { model: session.model } : {}),
    });
    const model = session.model || resolved.model;
    const typed = typeof input === "string" ? undefined : input;
    const picked = typed?.provider ? this.llm.replacedSelection(typed) : typed;
    const selection = this.usableSelection(
      picked?.provider || picked?.model
        ? this.pickedSelection(picked, session, { provider: resolved.provider, model })
        : { provider: resolved.provider, model },
      !!picked?.provider
    );
    const reasoningEffort = this.effortOf(picked, session, selection);
    if (
      !agentOwned &&
      (selection.provider !== session.provider ||
        selection.model !== session.model ||
        reasoningEffort !== session.reasoningEffort)
    ) {
      try {
        await this.sessions.updateSession(
          sessionId,
          {
            provider: selection.provider,
            model: selection.model,
            reasoningEffort: reasoningEffort ?? "",
          },
          ...args
        );
      } catch {
        // a stale routing hint must not fail the turn
      }
    }
    if (!agentOwned) await this.rememberModel(session, selection, log, ...args);
    this.failures.delete(sessionId);
    const message = composed
      ? { content, id: messageId, message: composed }
      : { content, id: messageId };
    const previous = this.queues.get(sessionId) ?? Promise.resolve();
    const controller = new AbortController();
    this.turns.set(messageId, { sessionId, controller });
    const run = () =>
      this.runTurn(
        sessionId,
        message,
        {
          ...(agentOwned ? {} : selection),
          ...(!agentOwned && reasoningEffort ? { reasoningEffort } : {}),
          ...(typed?.fastMode === true ? { fastMode: true } : {}),
        },
        {
          ...(session.workspaceId ? { workspaceId: session.workspaceId } : {}),
          ...(session.projectId ? { projectId: session.projectId } : {}),
        },
        controller,
        log,
        ctx
      );
    const turn = previous.then(run, run);
    const tail = turn.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(sessionId, tail);
    void tail.finally(() => {
      if (this.queues.get(sessionId) === tail) this.queues.delete(sessionId);
    });
    log.info(`Enqueued user message for session "${sessionId}"`);
    return { sessionId, accepted: true, queuedAt: Date.now(), messageId };
  }

  private lastUsed?: ModelService<LastUsedModel>;

  private lastUsedRepo(): ModelService<LastUsedModel> {
    this.lastUsed ??= ModelService.forModel<
      LastUsedModel,
      ModelService<LastUsedModel>
    >(LastUsedModel);
    return this.lastUsed;
  }

  /**
   * @description Remember the model a conversation of the user runs on
   * @summary Child sessions and schedules are not the user's choice. Best effort: a failure never
   * fails the turn.
   * @param {Session} session - the session of the message.
   * @param {Object} selection - the `{ provider, model }` of the turn.
   * @param {object} log - the scoped logger.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<void>} resolves once the write was attempted.
   * @private
   */
  private async rememberModel(
    session: Session,
    { provider, model }: { provider: string; model: string },
    log: { warn: (message: string, error?: any) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (session.origin && !["fork", "rewind"].includes(session.origin)) return;
    const workspaceId = session.workspaceId ?? "";
    const row = new LastUsedModel({
      id: `${workspaceId}|${provider}`,
      workspaceId,
      provider,
      model,
      usedAt: Date.now(),
    });
    try {
      const repo = this.lastUsedRepo();
      try {
        await repo.read(row.id, ...args);
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        await repo.create(row, ...args);
        return;
      }
      await repo.update(row, ...args);
    } catch (error) {
      log.warn(`The last used model of "${provider}" was not saved`, error);
    }
  }

  /**
   * @description The models the user used last
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<ILastUsedModels>} the last route of each workspace and the last model of each
   * provider.
   * @method
   * @memberOf SessionsApiService
   */
  async lastUsedModels(
    ...args: MaybeContextualArg<any>
  ): Promise<ILastUsedModels> {
    const rows = (
      (await this.lastUsedRepo().select().execute(...args)) as LastUsedModel[]
    ).sort((a, b) => a.usedAt - b.usedAt);
    const last: ILastUsedModels = { workspaces: {}, providers: {} };
    for (const row of rows) {
      const { workspaceId } = row;
      const { provider, model } = this.llm.replacedSelection({
        provider: row.provider,
        model: row.model,
      }) as { provider: string; model: string };
      if (workspaceId) last.workspaces[workspaceId] = { provider, model };
      last.providers[provider] = model;
    }
    return last;
  }

  /**
   * @description The reasoning effort of a message
   * @summary A message that picks a provider, model or effort states the effort
   * of the turn (none is the provider's default). One that picks nothing keeps
   * the session's, while its model still offers it.
   * @param {Object | undefined} picked - the choices of the message.
   * @param {Session} session - the session the message goes to.
   * @param {Object} selection - the `{ provider, model }` of the turn.
   * @return {string | undefined} the effort, or undefined for the default.
   * @throws {HarnessError} `400` for an effort the model does not offer.
   * @private
   */
  private effortOf(
    picked:
      | { provider?: string; model?: string; reasoningEffort?: string }
      | undefined,
    session: Session,
    { provider, model }: { provider: string; model: string }
  ): string | undefined {
    const offered = this.llm.effortsOf(provider, model);
    const named = picked?.reasoningEffort;
    if (named && !offered.includes(named)) {
      throw new HarnessError(
        `The provider "${provider}" has no reasoning effort "${named}"`,
        "ValidationError",
        400
      );
    }
    if (picked?.provider || picked?.model || named) return named;
    const stored = session.reasoningEffort;
    return stored && offered.includes(stored) ? stored : undefined;
  }

  /**
   * @description Keep a turn off a provider that has no key and no address
   * @summary A message that names no provider moves to the first configured
   * one. `mock` needs nothing and is always usable.
   * @param {Object} selection - the `{ provider, model }` about to run.
   * @param {boolean} named - whether the message named the provider.
   * @return {Object} the `{ provider, model }` of the turn.
   * @throws {HarnessError} `400` when the named provider, or every provider, is
   * not configured.
   * @private
   */
  private usableSelection(
    selection: { provider: string; model: string },
    named: boolean
  ): { provider: string; model: string } {
    if (selection.provider === "mock" || this.llm.isConfigured(selection.provider)) {
      return selection;
    }
    const first = named ? undefined : this.llm.configuredProviders()[0];
    if (!first) {
      throw new HarnessError(
        named
          ? `The AI provider "${selection.provider}" is not configured. Add its key in Settings, AI providers.`
          : "No AI provider is configured. Add one in Settings, AI providers.",
        "ValidationError",
        400
      );
    }
    return {
      provider: first.id,
      model: first.defaultModel ?? first.models[0] ?? "",
    };
  }

  /**
   * @description The provider and model a message names, validated
   * @summary A missing half is taken from the current selection (or the named
   * provider's default model). `mock` ignores the model: it has only its own.
   * The pair the session or the server already runs on is accepted even when
   * the catalogue does not list it (a model set by the environment).
   * @param {Object} picked - the `provider` and/or `model` of the message.
   * @param {Session} session - the session the message goes to.
   * @param {Object} current - the selection a message without a pick would run on.
   * @return {Object} the `{ provider, model }` of the turn.
   * @throws {HarnessError} `400` for an unknown provider or model.
   * @private
   */
  private pickedSelection(
    picked: { provider?: string; model?: string },
    session: Session,
    current: { provider: string; model: string }
  ): { provider: string; model: string } {
    const provider = picked.provider || current.provider;
    const descriptor = this.llm.providerDescriptor(provider);
    if (!descriptor) {
      throw new HarnessError(
        `The AI provider "${provider}" is not configured. Add it in Settings, AI providers.`,
        "ValidationError",
        400
      );
    }
    const fallback =
      provider === current.provider
        ? current.model
        : descriptor.defaultModel ?? descriptor.models[0] ?? "";
    if (provider === "mock") return { provider, model: fallback };
    const model = picked.model || fallback;
    const running = [current, session].some(
      (entry) => entry.provider === provider && entry.model === model
    );
    const problem = running
      ? undefined
      : this.llm.defaultSelectionProblem(provider, model);
    if (problem) {
      throw new HarnessError(
        `The model cannot be used: ${problem}`,
        "ValidationError",
        400
      );
    }
    return { provider, model };
  }

  /**
   * @description Cancel a turn of the session
   * @summary Validates that the session exists and normalizes the abort reason.
   * With a `messageId`, only the turn of that message is cancelled, whoever started it: aborted when
   * running, dropped before it starts when still queued; an unknown, finished or
   * foreign id cancels nothing, except that naming a round of the active goal or the turn that has
   * just ended pauses the goal and stops the goal round that runs. Without one, every running turn of
   * the session is aborted and queued turns are kept; when none runs, the next queued one is dropped.
   * Stopping a turn also stops the sub-agents the session started and pauses its active goal; a Stop without a message id
   * pauses the goal even between two rounds, when no turn runs. The agent loop owns the durable
   * `step/end` and `turn/end` events that follow an abort, so this method never
   * appends them and never awaits turn settlement.
   * @param {string} sessionId - the session whose turn to cancel.
   * @param {string | Object} [options] - the abort reason, or
   * `{ reason?, messageId? }`; a blank reason falls back to
   * `"cancelled by client"`.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<CancelTurnResult>} the session id and whether a turn was
   * cancelled.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionsApiService
   */
  async cancelTurn(
    sessionId: string,
    options?: string | { reason?: string; messageId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<CancelTurnResult> {
    const { log } = (await this.logCtx(args, "cancelTurn", true)).for(
      this.cancelTurn
    );
    const { reason, messageId } =
      typeof options === "object" ? options : { reason: options, messageId: undefined };
    const normalizedReason =
      typeof reason === "string" && reason.trim().length > 0
        ? reason.trim()
        : "cancelled by client";
    const session = await this.sessions.getSession(sessionId, ...args);
    await this.sessions.assertDeviceMayWrite(sessionId);
    if (session.room) {
      const flow = Service.get<TaskFlowService>("harness-task-flow");
      this.sessions.cancelRunningTurns(sessionId, normalizedReason, messageId);
      const cancelled = await flow.closeRoom(sessionId, "cancelled", ...args);
      log.info(`Cancel requested for room "${sessionId}"`, {
        cancelled,
        reason: normalizedReason,
      });
      return { sessionId, cancelled };
    }
    const stopped =
      this.sessions.cancelRunningTurns(sessionId, normalizedReason, messageId) > 0;
    const accepted = messageId
      ? this.turns.get(messageId)
      : stopped
        ? undefined
        : [...this.turns.values()].find(
            (turn) =>
              turn.sessionId === sessionId && !turn.controller.signal.aborted
          );
    let cancelled = stopped;
    if (accepted?.sessionId === sessionId && !accepted.controller.signal.aborted) {
      accepted.controller.abort(normalizedReason);
      cancelled = true;
    }
    const namedGoal =
      !stopped && messageId
        ? await this.namedStopGoal(sessionId, messageId, ...args)
        : undefined;
    let stoppedRounds = 0;
    if (namedGoal) {
      const prefix = `goal-round-${namedGoal.id}-`;
      for (const inputId of this.sessions.runningTurnInputIds(sessionId)) {
        if (!inputId.startsWith(prefix)) continue;
        stoppedRounds += this.sessions.cancelRunningTurns(
          sessionId,
          normalizedReason,
          inputId
        );
      }
      if (stoppedRounds > 0) cancelled = true;
    }
    if (stopped || stoppedRounds > 0 || !messageId || namedGoal) {
      await this.pauseStoppedGoal(sessionId, log, ...args);
    }
    if (stopped || stoppedRounds > 0) {
      await this.sessions
        .cancelDelegatedTurns(sessionId, normalizedReason, ...args)
        .catch((error: unknown) =>
          log.warn(`Could not stop every sub-agent of "${sessionId}"`, error)
        );
      try {
        await Service.get<TaskFlowService>(
          "harness-task-flow"
        ).conversationClosed(sessionId, { stop: true }, ...args);
      } catch (error: unknown) {
        log.warn(`Could not end the talks of "${sessionId}"`, error);
      }
    }
    log.info(`Cancel requested for session "${sessionId}"`, {
      cancelled,
      reason: normalizedReason,
      messageId,
    });
    return { sessionId, cancelled };
  }

  /**
   * Active goal a named Stop stops: the message is one of its rounds, or the turn that has just ended.
   * @return {Promise<GoalView | undefined>} the active goal, or `undefined` when the named message stops nothing.
   */
  private async namedStopGoal(
    sessionId: string,
    messageId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView | undefined> {
    let goal: GoalView | undefined;
    try {
      goal = await this.goals().get(sessionId, ...args);
    } catch {
      return undefined;
    }
    if (goal?.phase !== "active") return undefined;
    if (messageId.startsWith(`goal-round-${goal.id}-`)) return goal;
    try {
      return (await this.lastEndedTurnInputId(sessionId, ...args)) === messageId
        ? goal
        : undefined;
    } catch {
      return undefined;
    }
  }

  /** Input id of the latest turn that ended in the session log, when one exists. */
  private async lastEndedTurnInputId(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const events = await this.sessions.history(sessionId, ...args);
    let open: string | undefined;
    let ended: string | undefined;
    for (const event of events) {
      if (event.type === "turn/start") {
        const inputId = event.payload?.["inputId"];
        open = typeof inputId === "string" ? inputId : undefined;
      } else if (event.type === "turn/end") {
        if (open) ended = open;
        open = undefined;
      }
    }
    return ended;
  }

  /** Pauses the active goal of a stopped or Stop-requested session: it goes on only when the user resumes it. Best effort. */
  private async pauseStoppedGoal(
    sessionId: string,
    log: { warn: (message: string, error?: any) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      const goals = this.goals();
      const goal = await goals.get(sessionId, ...args);
      if (goal?.phase !== "active") return;
      await goals.pause(
        sessionId,
        { id: goal.id, revision: goal.revision },
        ...args
      );
    } catch (error: unknown) {
      log.warn(`The goal of session "${sessionId}" was not paused`, error);
    }
  }

  /**
   * @description Wait for the session's queued turns to settle
   * @summary Test and shutdown helper; resolves once the serialized queue for
   * the session drains. A message a running turn enqueues (a genui fence
   * correction, for example) is part of the queue, so its turn is awaited too.
   * @param {string} sessionId - the session to wait for.
   * @return {Promise<void>} resolves when the queue is empty.
   * @method
   * @memberOf SessionsApiService
   */
  async whenIdle(sessionId: string): Promise<void> {
    for (
      let tail = this.queues.get(sessionId);
      tail;
      tail = this.queues.get(sessionId)
    ) {
      await tail;
    }
  }

  /**
   * @description The last background turn failure recorded for a session
   * @param {string} sessionId - the session to inspect.
   * @return {string | undefined} the failure message, if any.
   * @method
   * @memberOf SessionsApiService
   */
  failureOf(sessionId: string): string | undefined {
    return this.failures.get(sessionId);
  }

  /**
   * @description Run one queued agent turn with a cancellable signal
   * @summary A turn cancelled while queued, or that waits when the server closes, does not run: its
   * message is stored with `stopped: true`. Otherwise passes the `signal` of its
   * `AbortController` to the agent loop, which registers the turn with the session log. A failure
   * is recorded on the session and logged instead of escaping the queue.
   * @param {string} sessionId - the session running the turn.
   * @param {Object} message - `{ content, id, message? }`; `message` is the composed user message with attachment references when attachments were sent.
   * @param {Object} selection - the resolved `{provider, model, reasoningEffort?, fastMode?}` selection.
   * @param {Object} scope - workspace and project of the session, given to the agent loop for the scope chain.
   * @param {AbortController} controller - the turn's controller.
   * @param {object} log - the scoped logger.
   * @param {unknown} ctx - the request context, when present.
   * @return {Promise<void>} resolves when the turn settles.
   * @method
   * @memberOf SessionsApiService
   */
  private async runTurn(
    sessionId: string,
    message: { id: string; content: string; message?: LlmMessage },
    selection: {
      provider?: string;
      model?: string;
      reasoningEffort?: string;
      fastMode?: boolean;
    },
    scope: { workspaceId?: string; projectId?: string },
    controller: AbortController,
    log: { error: (message: string, error: unknown) => void },
    ctx: unknown
  ): Promise<void> {
    if (controller.signal.aborted || this.sessions.isClosing()) {
      try {
        await this.sessions.append(
          sessionId,
          "user/message",
          // No turn tells that it was stopped, so the message does.
          message.message
            ? { ...message.message, stopped: true }
            : { id: message.id, role: "user", content: message.content, stopped: true },
          ...(ctx ? [ctx as any] : [])
        );
      } catch (error: unknown) {
        this.failures.set(sessionId, asHarnessError(
          error,
          `Stopped message could not be stored for session "${sessionId}"`,
          "SessionAppendError"
        ).message);
        log.error(`Stopped message could not be stored for session "${sessionId}"`, error);
      }
      this.turns.delete(message.id);
      return;
    }
    try {
      await this.agents.runTurn(
        sessionId,
        message,
        {
          ...(selection.provider && selection.model
            ? {
                model: {
                  provider: selection.provider,
                  model: selection.model,
                },
              }
            : {}),
          ...(selection.reasoningEffort
            ? { reasoningEffort: selection.reasoningEffort as never }
            : {}),
          ...(selection.fastMode === true ? { fastMode: true } : {}),
          ...(scope.workspaceId ? { workspaceId: scope.workspaceId } : {}),
          ...(scope.projectId ? { projectId: scope.projectId } : {}),
          signal: controller.signal,
        },
        ...(ctx ? [ctx as any] : [])
      );
    } catch (error) {
      const failure = asHarnessError(
        error,
        `Agent turn failed for session "${sessionId}"`,
        "AgentTurnError"
      );
      this.failures.set(sessionId, failure.message);
      log.error(`Agent turn failed for session "${sessionId}"`, failure);
    } finally {
      this.turns.delete(message.id);
    }
  }
}

/** A required text field of 1 to 200 characters, trimmed, or a `400` naming it. */
function agentConversationField(
  input: unknown,
  field: "agentId" | "workspaceId"
): string {
  const value =
    input && typeof input === "object"
      ? (input as Record<string, unknown>)[field]
      : undefined;
  if (typeof value !== "string") {
    throw new HarnessError(
      `${field} must be a string`,
      "ValidationError",
      400
    );
  }
  const trimmed = value.trim();
  if (!trimmed.length || trimmed.length > 200) {
    throw new HarnessError(
      `${field} must be from 1 to 200 characters`,
      "ValidationError",
      400
    );
  }
  return trimmed;
}

/** Uploaded attachment ids cited by a message body; malformed entries are refused. */
function attachmentIdsOf(attachments: unknown): string[] {
  if (attachments === undefined || attachments === null) return [];
  if (!Array.isArray(attachments)) {
    throw new HarnessError(
      "A message attachments field must be an array",
      "ValidationError",
      400
    );
  }
  return attachments.map((entry) => {
    const record =
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : undefined;
    const id = record?.["id"];
    if (typeof id !== "string" || id.trim().length === 0) {
      throw new HarnessError(
        "Each attachment must be an object with a non-empty id",
        "ValidationError",
        400
      );
    }
    return id.trim();
  });
}

/** Whether a durable event is the fork target for `messageId`. */
function forkMessageMatches(
  event: Pick<SessionEvent, "id" | "type" | "payload">,
  messageId: string
): boolean {
  const payload = (event.payload ?? {}) as Record<string, any>;
  if (event.type === "user/message") {
    return event.id === messageId || payload["id"] === messageId;
  }
  if (event.type === "assistant/message") {
    const message = payload["message"];
    return (
      event.id === messageId ||
      (!!message &&
        typeof message === "object" &&
        (message as Record<string, unknown>)["id"] === messageId)
    );
  }
  return false;
}
