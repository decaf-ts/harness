import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  Sse,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { DecafRequestContext, Service } from "@decaf-ts/for-nest";
import { Service as CoreService } from "@decaf-ts/core";
import { Observable } from "rxjs";
import type { Session, SessionEvent } from "../../../shared/session/models";
import type { ILastUsedModels } from "../../../shared/session/lastUsed";
import type { ArchivedGroup, SessionListPage, SessionPage } from "../../../shared/session/page";
import { HarnessError } from "../../../shared/errors";
import { SseBridgeService } from "../events/sse";
import {
  attachPartial,
  buildHistoryPage,
  resolveCursor,
  type SessionHistoryPage,
} from "../events/frames";
import { RemoteMethodGuard } from "../auth/remote-method.guard";
import {
  SessionsApiService,
  type CancelTurnResult,
  type CreateSessionBody,
  type EnqueuedMessage,
  type ForkSessionBody,
  type ForkSessionView,
  type GoalEditBody,
  type GoalRefBody,
  type RenameSessionBody,
  type RenameSessionView,
  type SessionActivity,
  type SessionContextView,
  type SetSessionContextBody,
} from "../services/SessionsApiService";
import type { GoalRef, GoalView } from "../../../shared/goal";
import type { SessionGraphSignal } from "../../core/session/graphInvolvement";
import { CommandDispatcherService } from "../services/CommandDispatcherService";
import { SessionExportService } from "../services/SessionExportService";
import type {
  CommandDispatchRequest,
  CommandDispatchResult,
} from "../../plugins/commands/types";
import type {
  CommandDescriptor,
  CommandExecution,
} from "../../../shared/commands/types";
import { isFeedbackCategory } from "../../../shared/commands/types";
import { recordFeedback } from "../../core/session/feedback";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { AgentLoopService } from "../../core/agent/AgentLoopService";
import type { PermissionPresetService } from "../../core/interaction/PermissionPresetService";
import {
  PERMISSION_MODE_PRESETS,
  type PermissionMode,
} from "../../core/interaction/types";
import type { ApprovalBrokerService } from "../../core/tools/ApprovalBrokerService";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { ApprovalAccessService } from "../auth/approval-access";

function permissionService(): PermissionPresetService {
  return CoreService.get<PermissionPresetService>("harness-permissions");
}

interface StatusWriter {
  status(code: number): unknown;
}

interface ResponseWriter extends StatusWriter {
  setHeader(name: string, value: string | number): unknown;
}

/**
 * @description HTTP surface for durable harness sessions
 * @summary Generated model routes cover raw CRUD; this controller owns the
 * conversational routes that must flow a request context and delegate to
 * {@link SessionsApiService}.
 * @class SessionsController
 * @category Server
 */
@Controller("sessions")
@UseGuards(RemoteMethodGuard)
export class SessionsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly sessions: SessionsApiService,
    private readonly bridge: SseBridgeService,
    private readonly commands: CommandDispatcherService,
    private readonly exporter: SessionExportService,
    @Service("harness-sessions") private readonly sessionLog?: SessionLogService,
    @Service("harness-agents") private readonly agents?: AgentLoopService
  ) {}

  /**
   * @description Create a session
   * @param {CreateSessionBody} body - optional session attributes.
   * @return {Promise<Session>} the persisted session.
   * @method
   * @memberOf SessionsController
   */
  @Post()
  create(@Body() body: CreateSessionBody = {}): Promise<Session> {
    return this.sessions.create(body ?? {}, this.context);
  }

  /**
   * @description List sessions
   * @return {Promise<Session[]>} the persisted sessions.
   * @method
   * @memberOf SessionsController
   */
  @Get()
  list(): Promise<Session[]> {
    return this.sessions.list(this.context);
  }

  /**
   * @description The models the user used last, by workspace and by provider
   * @return {Promise<ILastUsedModels>} the memory the chat starts from.
   * @method
   * @memberOf SessionsController
   */
  @Get("last-used-models")
  lastUsedModels(): Promise<ILastUsedModels> {
    return this.sessions.lastUsedModels(this.context);
  }

  /**
   * @description One page of the conversations of a workspace, for a menu: no archived and no delegated one
   * @param {string} [workspace] - only this workspace; `none` for the ones without a workspace.
   * @param {string} [search] - text the title contains, in any case.
   * @param {string} [page] - page, from 1.
   * @param {string} [limit] - rows of a page, 60 by default and at most 600.
   * @return {Promise<SessionListPage<Session>>} the rows, their total and, with page 1, the pinned, orchestration
   * and agent ones apart.
   * @throws {HarnessError} `400` when `page` or `limit` is not a whole number in its range.
   * @method
   * @memberOf SessionsController
   */
  @Get("page")
  listPage(
    @Query("workspace") workspace?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ): Promise<SessionListPage<Session>> {
    return this.sessions.listPage({ workspace, search, page, limit }, this.context);
  }

  /**
   * @description One page of the archived conversations, the most recent first
   * @param {string} [workspace] - only this workspace; `none` for the ones without a workspace.
   * @param {string} [search] - text the title contains, in any case.
   * @param {string} [page] - page, from 1.
   * @param {string} [limit] - rows of a page, 60 by default and at most 600.
   * @return {Promise<SessionPage<Session>>} the rows and the total of the filter.
   * @throws {HarnessError} `400` when `page` or `limit` is not a number written with decimal digits in its range.
   * @method
   * @memberOf SessionsController
   */
  @Get("archived")
  archived(
    @Query("workspace") workspace?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ): Promise<SessionPage<Session>> {
    return this.sessions.archivedPage({ workspace, search, page, limit }, this.context);
  }

  /**
   * @description The workspaces that have an archived conversation, with how many match a search and no conversation
   * @param {string} [search] - text the title contains, in any case.
   * @return {Promise<ArchivedGroup[]>} every such workspace, the one of the most recent conversation first.
   * @method
   * @memberOf SessionsController
   */
  @Get("archived/groups")
  archivedGroups(@Query("search") search?: string): Promise<ArchivedGroup[]> {
    return this.sessions.archivedGroups({ search }, this.context);
  }

  /**
   * @description Ids of every archived conversation of a workspace, or of all of them, for Delete all
   * @param {string} [workspace] - only this workspace; `none` for the ones without a workspace.
   * @return {Promise<{ ids: string[] }>} the ids.
   * @method
   * @memberOf SessionsController
   */
  @Get("archived/ids")
  async archivedIds(@Query("workspace") workspace?: string): Promise<{ ids: string[] }> {
    return { ids: await this.sessions.archivedIds({ workspace }, this.context) };
  }

  /**
   * @description Read one session with its graph-involvement signal
   * @summary The response carries the session fields plus a `graph` signal so a
   * client can decide from a single read whether to render the graph panel.
   * @param {string} id - the session id.
   * @return {Promise<Session>} the persisted session; the response also carries
   * a `graph` signal field, `running` and `pendingMessages`.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id")
  get(
    @Param("id") id: string
  ): Promise<Session & { graph?: SessionGraphSignal } & SessionActivity> {
    return this.sessions.getWithGraph(id, this.context);
  }

  /**
   * @description Delete a conversation for good
   * @summary `DELETE /sessions/:id?stopActivity=true&archivedOnly=true` removes the conversation,
   * its events and what belongs to it. It is refused with `403` while the
   * workspace setting is off and for a remote device (the route is not in the
   * device list), `409` with the activity when work runs and `stopActivity` is
   * not given, `409` when `archivedOnly` is given and the conversation is no
   * longer archived, and `404` when the conversation is unknown.
   * @param {string} id - the session id.
   * @param {string} [stopActivity] - `"true"` to stop what runs instead of refusing `409`.
   * @param {string} [archivedOnly] - `"true"` to refuse `409` when the conversation is not archived any more.
   * @return {Promise<{ sessionId: string; removed: string[] }>} the requested id and every removed conversation.
   * @throws {HarnessError} `403` when the setting is off, `404` when unknown, `409` with the activity, or when `archivedOnly` is given and the conversation is no longer archived.
   * @method
   * @memberOf SessionsController
   */
  @Delete(":id")
  deleteSession(
    @Param("id") id: string,
    @Query("stopActivity") stopActivity?: string,
    @Query("archivedOnly") archivedOnly?: string
  ): Promise<{ sessionId: string; removed: string[] }> {
    return this.sessions.deleteSession(
      id,
      { stopActivity: stopActivity === "true", archivedOnly: archivedOnly === "true" },
      this.context
    );
  }

  /**
   * @description Rename a session
   * @summary Cleans, keeps and broadcasts the title through
   * {@link SessionsApiService.rename}; every page receives the `session-title`
   * notice and the stored row carries the new title.
   * @param {string} id - the session id.
   * @param {RenameSessionBody} body - `{ title }`.
   * @return {Promise<RenameSessionView>} `{ sessionId, title }` as kept.
   * @throws {HarnessError} `400` when the title is not a string or is empty.
   * @throws {SessionNotFoundError} `404` when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Patch(":id")
  rename(
    @Param("id") id: string,
    @Body() body: RenameSessionBody = {}
  ): Promise<RenameSessionView> {
    return this.sessions.rename(id, body?.title, this.context);
  }

  /**
   * @description Fork a session at one of its durable messages or at its end
   * @summary Creates a child session copying the source prefix through the
   * closing `turn/end` of the message's turn (or the message event seq when no
   * turn end follows), or after the last `turn/end` when no message id is
   * given, with `origin: "fork"`; the source stays active and listed.
   * @param {string} id - the source session id.
   * @param {ForkSessionBody} body - `{ messageId?, title? }`.
   * @return {Promise<ForkSessionView>} `{ sessionId, sourceSessionId, boundarySeq }`.
   * @throws {HarnessError} `400` when `messageId` is present but not a non-empty string or unknown, `409` when no message is given and no turn finished.
   * @throws {SessionNotFoundError} `404` when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/fork")
  @HttpCode(200)
  fork(
    @Param("id") id: string,
    @Body() body: Partial<ForkSessionBody> = {}
  ): Promise<ForkSessionView> {
    return this.sessions.forkSession(id, body ?? {}, this.context);
  }

  /**
   * @description Read a session's project/workspace context
   * @param {string} id - the session id.
   * @return {Promise<SessionContextView>} the persisted scope.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/context")
  getContext(@Param("id") id: string): Promise<SessionContextView> {
    return this.sessions.getContext(id, this.context);
  }

  /**
   * @description Replace a session's project/workspace context
   * @summary Applies the supplied context fields to the current context; a
   * `null` or empty field clears that scope component, and switching scope
   * kinds requires clearing the previous field in the same request.
   * @param {string} id - the session id.
   * @param {SetSessionContextBody} body - the context fields; null/empty clears.
   * @return {Promise<SessionContextView>} the persisted scope.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/context")
  setContext(
    @Param("id") id: string,
    @Body() body: SetSessionContextBody = {}
  ): Promise<SessionContextView> {
    return this.sessions.setContext(id, body ?? {}, this.context);
  }

  /**
   * @description Persist session-specific settings
   * @param {string} id - the session id.
   * @param {Object} body - body carrying optional `settings`; omit `settings`,
   * pass `{}`, or pass `null` to clear stored settings.
   * @return {Promise<Session>} the updated session.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/settings")
  setSettings(
    @Param("id") id: string,
    @Body() body: { settings?: Record<string, any> | null } = {}
  ): Promise<Session> {
    return this.sessions.setSettings(id, body?.settings, this.context);
  }

  /**
   * @description Read the approval mode the server applies to a session
   * @summary Also answers for a conversation not started yet.
   * @param {string} id - the session id.
   * @return {Promise<object>} `{ mode, preset, enforced }`; `enforced` is
   * `false` when no OS sandbox confines commands.
   */
  @Get(":id/permission")
  async permission(@Param("id") id: string) {
    const presets = permissionService();
    const preset = await presets.apply(id);
    const mode =
      Object.entries(PERMISSION_MODE_PRESETS).find(
        ([, name]) => name === preset
      )?.[0] ?? "read-only";
    return { mode, preset, enforced: presets.sandboxEnforced() };
  }

  /**
   * @description Choose the approval mode of a session
   * @summary Narrowing is free; widening requires the human approval
   * credential, as an approval answer does.
   * @param {string} id - the session id.
   * @param {object} body - `{ mode: "agent" | "edits" | "auto" | "full" }`.
   * @param {ApprovalAccessHeaders} [headers] - human credential or nonce.
   * @return {Promise<object>} the mode now applied, as `GET` returns it.
   * @throws {HarnessError} `400` for an unknown mode, `401` when widening
   * without a valid credential or PIN.
   */
  @Post(":id/permission")
  @HttpCode(200)
  async selectPermission(
    @Param("id") id: string,
    @Body() body: { mode?: string } = {},
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const mode = body?.mode as PermissionMode;
    if (!Object.prototype.hasOwnProperty.call(PERMISSION_MODE_PRESETS, mode)) {
      throw new HarnessError(
        "mode must be one of agent, edits, auto or full",
        "ValidationError",
        400
      );
    }
    const presets = permissionService();
    const preset = PERMISSION_MODE_PRESETS[mode];
    const device =
      remoteVisitorOf({ headers: headers as Record<string | symbol, unknown> }) !== undefined;
    await presets.selectForPerson(id, preset, {
      device,
      verify: async () =>
        CoreService.get<ApprovalAccessService>(APPROVAL_ACCESS_SERVICE_KEY).verify(
          headers ?? {}
        ),
    });
    return this.permission(id);
  }

  /**
   * @description Pending tool approvals of a session and of its children
   * @summary A request whose session is not `id` and belongs to an agent
   * answers a copy whose `reason` begins with the name of that agent, or is
   * only the name when there was no reason; the stored request does not change.
   * @param {string} id - the session id.
   * @return {Promise<ApprovalRequest[]>} pending requests, oldest first.
   */
  @Get(":id/approvals")
  async approvals(@Param("id") id: string) {
    const pending = CoreService.get<ApprovalBrokerService>(
      "harness-approval-broker"
    ).pending();
    const shown = await Promise.all(
      pending.map(async (request) => {
        let current = request.sessionId;
        for (let depth = 0; current && depth <= 16; depth += 1) {
          if (current === id) return true;
          current = (
            await this.sessionLog?.getSession(current).catch(() => undefined)
          )?.parentSessionId;
        }
        return false;
      })
    );
    const visible = pending.filter((_, index) => shown[index]);
    return Promise.all(
      visible.map(async (request) => {
        if (!request.sessionId || request.sessionId === id) return request;
        const session = await this.sessionLog
          ?.getSession(request.sessionId)
          .catch(() => undefined);
        const agentProfileId = session?.agentProfileId;
        if (!agentProfileId) return request;
        const name = await this.agentName(agentProfileId);
        return {
          ...request,
          reason: request.reason ? `${name}: ${request.reason}` : name,
        };
      })
    );
  }

  /** Display name of an agent profile, or its id when the profiles cannot be read. */
  private async agentName(agentProfileId: string): Promise<string> {
    try {
      const profiles = CoreService.get<AgentProfileService>(
        "harness-agent-profiles"
      );
      const view = await profiles.getStored(agentProfileId);
      return view?.name || agentProfileId;
    } catch {
      return agentProfileId;
    }
  }

  /**
   * @description Read the graph-involvement signal for a session
   * @summary Reports whether workflows, agent teams, or task-graph work are
   * involved so a normal session can hide the graph panel.
   * @param {string} id - the session id.
   * @return {Promise<SessionGraphSignal>} the graph signal.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/graph")
  graph(@Param("id") id: string): Promise<SessionGraphSignal> {
    return this.sessions.graphSignal(id, this.context);
  }

  /**
   * @description Read the durable event history of a session
   * @param {string} id - the session id.
   * @return {Promise<SessionEvent[]>} the ordered events.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/events")
  events(@Param("id") id: string): Promise<SessionEvent[]> {
    return this.sessions.events(id, this.context);
  }

  /**
   * @description Read the current goal of a session
   * @param {string} id - the session id.
   * @return {Promise<GoalView | null>} the current goal with its activation, or `null`.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/goal")
  getGoal(@Param("id") id: string): Promise<GoalView | null> {
    return this.sessions.getGoal(id, this.context);
  }

  /**
   * @description Replace the objective of the current goal
   * @param {string} id - the session id.
   * @param {GoalEditBody} body - compare-and-set reference and replacement objective.
   * @return {Promise<GoalView>} the updated goal.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/goal/edit")
  @HttpCode(200)
  editGoal(
    @Param("id") id: string,
    @Body() body: GoalEditBody = {}
  ): Promise<GoalView> {
    return this.sessions.editGoal(id, body ?? {}, this.context);
  }

  /**
   * @description Pause the current goal
   * @param {string} id - the session id.
   * @param {GoalRefBody} body - compare-and-set reference.
   * @return {Promise<GoalView>} the paused goal.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/goal/pause")
  @HttpCode(200)
  pauseGoal(
    @Param("id") id: string,
    @Body() body: GoalRefBody = {}
  ): Promise<GoalView> {
    return this.sessions.pauseGoal(id, body ?? {}, this.context);
  }

  /**
   * @description Resume the current goal
   * @param {string} id - the session id.
   * @param {GoalRefBody} body - compare-and-set reference.
   * @return {Promise<GoalView>} the resumed goal.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/goal/resume")
  @HttpCode(200)
  resumeGoal(
    @Param("id") id: string,
    @Body() body: GoalRefBody = {}
  ): Promise<GoalView> {
    return this.sessions.resumeGoal(id, body ?? {}, this.context);
  }

  /**
   * @description Clear the current goal with a tombstone
   * @param {string} id - the session id.
   * @param {GoalRefBody} body - compare-and-set reference.
   * @return {Promise<GoalRef>} the clear tombstone reference.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/goal/clear")
  @HttpCode(200)
  clearGoal(
    @Param("id") id: string,
    @Body() body: GoalRefBody = {}
  ): Promise<GoalRef> {
    return this.sessions.clearGoal(id, body ?? {}, this.context);
  }

  /**
   * @description Read one cold-read page of a session's durable history
   * @summary A restart-safe read from the persisted log: `after` is an
   * exclusive lower-bound sequence, `limit` bounds the page, and the response
   * carries the inclusive `cursor` plus `hasMore` so a client can page forward
   * or resume a live stream from `cursor`. While a step writes, the last page
   * also carries `partial`, the text written so far; it is read in the same
   * turn of the event loop in which the log answered.
   * @param {string} id - the session id.
   * @param {string} [after] - the exclusive lower-bound sequence.
   * @param {string} [limit] - the page size.
   * @return {Promise<SessionHistoryPage>} the typed history page.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/history")
  async history(
    @Param("id") id: string,
    @Query("after") after?: string,
    @Query("limit") limit?: string
  ): Promise<SessionHistoryPage> {
    const events = await this.sessions.events(id, this.context);
    const page = buildHistoryPage(id, events, after, limit);
    return attachPartial(
      page,
      events,
      this.agents?.partialText(id, this.context)
    );
  }

  /**
   * @description Reconnect-capable typed SSE stream for one session
   * @summary Replays the session's durable events after a cursor, then follows
   * live traffic. The cursor comes from `?after=` or the SSE `Last-Event-ID`
   * header (an `id` of `${sessionId}:${seq}`), so a client that dropped resumes
   * without duplication or loss; omitting both performs a full cold read
   * followed by live frames.
   * @param {string} id - the session id.
   * @param {string} [after] - explicit exclusive lower-bound sequence.
   * @param {string} [lastEventId] - the SSE `Last-Event-ID` header.
   * @return {Observable<MessageEvent>} the typed frame stream.
   * @method
   * @memberOf SessionsController
   */
  @Sse(":id/stream")
  stream(
    @Param("id") id: string,
    @Query("after") after?: string,
    @Headers("last-event-id") lastEventId?: string
  ): Observable<MessageEvent> {
    const cursor = resolveCursor(after, lastEventId);
    return this.bridge.sessionStream(id, cursor, this.context);
  }

  /**
   * @description List the effective slash commands for this conversation
   * @summary Returns the door-2 wire descriptors sorted by `name`, without
   * palette fields, without handler metadata and without commands owned by a
   * disabled plugin.
   * @param {string} id - the session id.
   * @return {Promise<CommandDescriptor[]>} the sorted command catalogue.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/commands")
  listCommands(@Param("id") id: string): Promise<CommandDescriptor[]> {
    return this.commands.listForSession(id, this.context);
  }

  /**
   * @description Run a typed slash-command line or dispatch a command by id
   * @summary A `{ line }` body answers HTTP 200 with the paired execution and
   * its normalized result; the legacy `{ commandId, args }` body keeps its 201
   * response and error statuses. Both paths append `command/run` and
   * `command/done` events to this conversation.
   * @param {string} id - the session id.
   * @param {Object} body - `{ line, attachments? }` or the legacy command id plus optional args/task/timeout.
   * @param {StatusWriter} response - response writer used to set 200 on the line path.
   * @return {Promise<CommandExecution | CommandDispatchResult>} the command outcome.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/commands")
  dispatchCommand(
    @Param("id") id: string,
    @Body()
    body: CommandDispatchRequest & {
      commandId?: string;
      id?: string;
      line?: unknown;
      attachments?: unknown;
    } = {},
    @Res({ passthrough: true }) response?: StatusWriter
  ): Promise<CommandExecution | CommandDispatchResult> {
    if (body && typeof body === "object" && "line" in body) {
      if (typeof body.line !== "string") {
        throw new HarnessError(
          "A command line must be a string",
          "CommandValidationError",
          400
        );
      }
      response?.status(200);
      return this.commands.executeLine(
        id,
        body.line,
        body.attachments,
        this.context
      );
    }
    const commandId = body?.commandId ?? body?.id;
    if (typeof commandId !== "string" || !commandId.trim().length) {
      throw new HarnessError(
        "A command dispatch requires a commandId",
        "ValidationError",
        400
      );
    }
    return this.commands.dispatch(
      commandId,
      {
        sessionId: id,
        ...(body?.taskId !== undefined ? { taskId: body.taskId } : {}),
        ...(body?.args !== undefined ? { args: body.args } : {}),
        ...(body?.timeoutMs !== undefined ? { timeoutMs: body.timeoutMs } : {}),
      },
      this.context
    );
  }

  /**
   * @description Export one session as a ZIP archive
   * @summary Answers `application/zip` named `harness-session-<id>.zip`
   * holding `session.jsonl`, `subagents/<id>.jsonl` and `attachments/<sha256>`.
   * The archive writer is loaded on demand; without the optional `fflate`
   * package this route answers 501 naming the package to install.
   * @param {string} id - the session id.
   * @param {ResponseWriter} response - response writer setting the archive headers.
   * @return {Promise<StreamableFile>} the archive bytes.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/export")
  async exportSession(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: ResponseWriter
  ): Promise<StreamableFile> {
    const archive = await this.exporter.exportSession(id, this.context);
    response.setHeader("Content-Type", archive.contentType);
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${archive.filename}"`
    );
    response.setHeader("Content-Length", archive.bytes.byteLength);
    return new StreamableFile(Buffer.from(archive.bytes));
  }

  /**
   * @description Record a session feedback remark from a dialog surface
   * @summary Validates the optional category and description and appends one
   * `feedback/record` event with `source: 'dialog'`; no `command/*` event is
   * written.
   * @param {string} id - the session id.
   * @param {Object} body - optional category and description.
   * @return {Promise<{ seq: number }>} the appended event sequence.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/feedback")
  async recordSessionFeedback(
    @Param("id") id: string,
    @Body() body: { category?: unknown; description?: unknown } = {}
  ): Promise<{ seq: number }> {
    const category = body?.category;
    if (category !== undefined && !isFeedbackCategory(category)) {
      throw new HarnessError(
        `Unknown feedback category "${String(category)}"`,
        "ValidationError",
        400
      );
    }
    const description = body?.description;
    if (description !== undefined && typeof description !== "string") {
      throw new HarnessError(
        "Feedback description must be a string",
        "ValidationError",
        400
      );
    }
    if (typeof description === "string" && description.length > 8_000) {
      throw new HarnessError(
        "Feedback description must be at most 8000 characters",
        "ValidationError",
        400
      );
    }
    await this.sessions.get(id, this.context);
    if (!this.sessionLog) {
      throw new HarnessError(
        "Session feedback storage is unavailable",
        "SessionFeedbackUnavailableError",
        503
      );
    }
    const seq = await recordFeedback(
      this.sessionLog,
      id,
      {
        ...(category !== undefined ? { category } : {}),
        ...(description !== undefined ? { description } : {}),
        source: "dialog",
      },
      this.context
    );
    return { seq };
  }

  /**
   * @description Enqueue a user message
   * @param {string} id - the session id.
   * @param {Object} body - the user input (`content`, `message`, or `input`), optional attachment
   * metadata, and optional `provider`, `model`, `reasoningEffort` and `fastMode` of the turn.
   * @return {Promise<EnqueuedMessage>} the enqueue receipt.
   * @throws {HarnessError} `400` for a missing input, a non-string choice, a non-boolean
   * `fastMode`, an unknown or unconfigured provider, an unknown model or effort, or no
   * configured provider at all.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/messages")
  send(
    @Param("id") id: string,
    @Body()
    body: {
      content?: string;
      message?: string;
      input?: string;
      attachments?: unknown[];
      provider?: string;
      model?: string;
      reasoningEffort?: string;
      fastMode?: boolean;
    } = {}
  ): Promise<EnqueuedMessage> {
    const content = body?.content ?? body?.message ?? body?.input;
    if (typeof content !== "string") {
      throw new HarnessError(
        "A message body requires a content, message, or input string",
        "ValidationError",
        400
      );
    }
    for (const key of ["provider", "model", "reasoningEffort"] as const) {
      if (body[key] !== undefined && typeof body[key] !== "string") {
        throw new HarnessError(
          `A message "${key}" must be a string`,
          "ValidationError",
          400
        );
      }
    }
    if (body.fastMode !== undefined && typeof body.fastMode !== "boolean") {
      throw new HarnessError(
        `A message "fastMode" must be a boolean`,
        "ValidationError",
        400
      );
    }
    return this.sessions.sendMessage(
      id,
      {
        content,
        attachments: body?.attachments,
        ...(body.provider ? { provider: body.provider } : {}),
        ...(body.model ? { model: body.model } : {}),
        ...(body.reasoningEffort
          ? { reasoningEffort: body.reasoningEffort }
          : {}),
        ...(body.fastMode === true ? { fastMode: true } : {}),
      },
      this.context
    );
  }

  /**
   * @description Cancel a turn of a session
   * @summary With `messageId`, cancels only the turn of that message (running or
   * queued); naming a round of the active goal or the turn that has just ended
   * also pauses the active goal and stops the goal round that runs. Without
   * `messageId`, aborts the running turn and pauses an active goal. The agent
   * loop records the cancelled `step/end` and `turn/end`. Returns `cancelled:
   * false` when there is nothing to cancel and `404` when the session does not
   * exist.
   * @param {string} id - the session id.
   * @param {Object} body - optional `{ reason?: string, messageId?: string }`.
   * @return {Promise<CancelTurnResult>} the session id and whether a turn was cancelled.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/turns/current/cancel")
  cancelTurn(
    @Param("id") id: string,
    @Body() body: { reason?: string; messageId?: string } = {}
  ): Promise<CancelTurnResult> {
    return this.sessions.cancelTurn(
      id,
      {
        reason: body?.reason,
        ...(typeof body?.messageId === "string"
          ? { messageId: body.messageId }
          : {}),
      },
      this.context
    );
  }
}
