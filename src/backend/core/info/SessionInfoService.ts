import "reflect-metadata";
import { basename, relative, sep } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import type {
  SessionConnectorsAnswer,
  SessionInstructionFile,
  SessionInstructionsAnswer,
  SessionTaskInfo,
  SessionTasksAnswer,
  SessionTaskStopAnswer,
} from "../../../shared/session/info";
import type { Session } from "../../../shared/session/models";
import { withHarnessContext } from "../context";
import type { SessionLogService } from "../session/SessionLogService";
import type { AgentProfileService } from "../studio/AgentProfileService";
import type { SubagentService } from "../subagent/SubagentService";
import type { TaskFlowService } from "../task/TaskFlowService";
import type { TaskService } from "../task/TaskService";
import type { TaskView } from "../task/types";
import type { InstructionLoadResult } from "../context/types";
import { isPathInside, realTarget } from "../tools/FileSystemService";
import type { HarnessJobService, JobViewLike } from "../tools/builtin/job.service";
import {
  assertDescendant,
  collectDescendants,
} from "../tools/builtin/subagent.shared";

/**
 * @description The instruction source the session info box asks for one conversation
 * @interface SessionInstructionsSource
 * @category Core
 */
export interface SessionInstructionsSource {
  /** Loads the instruction files of one conversation's folder, in the loader's order. */
  readonly load: (session: Session) => Promise<InstructionLoadResult>;
  /** Home folder shown as `~` for a file outside the conversation folder. */
  readonly homeDir?: string;
}

/**
 * @description The parts the base bundle hands to {@link SessionInfoService}
 * @summary Each part is optional: a missing part answers an empty result instead of failing a route.
 * @interface SessionInfoParts
 * @category Core
 */
export interface SessionInfoParts {
  /** Answers the connectors of the setting. */
  connectors?: () => SessionConnectorsAnswer;
  /** Instruction files that entered the prompt. */
  instructions?: SessionInstructionsSource;
  /** Running subagents and their durable children. */
  subagents?: SubagentService;
  /** Background commands and their jobs. */
  jobs?: HarnessJobService;
  /** The session log used to prove the conversation exists. */
  sessions?: SessionLogService;
  /** Tasks of the conversations: the open talks a conversation asked for. */
  tasks?: Pick<TaskService, "list" | "get">;
  /** The task flow, which cancels a talk. */
  flow?: Pick<TaskFlowService, "cancel">;
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function shownInstructionName(realFile: string, realHome?: string): string {
  if (realHome && isPathInside(realHome, realFile)) {
    return `~/${toPosix(relative(realHome, realFile))}`;
  }
  return toPosix(realFile);
}

function taskNotFound(taskId: string): HarnessError {
  return new HarnessError(
    `Task "${taskId}" was not found in this conversation`,
    "SessionTaskNotFoundError",
    404
  );
}

/**
 * @description Answers what the session info box asks about one conversation
 * @summary Registered as `harness-session-info`. The base bundle hands it the live parts inside an
 * effect; every route first proves the conversation exists and throws `SessionNotFoundError` (404)
 * otherwise.
 * @class SessionInfoService
 * @extends Service
 * @category Core
 */
@service("harness-session-info")
export class SessionInfoService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  private parts: SessionInfoParts = {};

  constructor() {
    super();
  }

  /**
   * @description Attach the live parts of the session info
   * @param {SessionInfoParts} parts - the connectors answer, instruction source, subagents, jobs and session log.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} detaches the parts.
   */
  initialize(parts: SessionInfoParts = {}, ...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.parts = { ...parts };
    log.debug("Session info parts attached");
    return () => {
      this.parts = {};
    };
  }

  /**
   * @description Read the connector states of the configured servers
   * @param {string} sessionId - the conversation id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionConnectorsAnswer>} the connectors of the setting, in its order.
   * @throws {HarnessError} `SessionNotFoundError` (404) for an unknown conversation.
   */
  async connectors(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionConnectorsAnswer> {
    const { log } = (await this.logCtx(args, "connectors", true)).for(
      this.connectors
    );
    await this.requireSession(sessionId, ...args);
    log.debug(`Reading connectors of session "${sessionId}"`);
    return this.parts.connectors?.() ?? { connectors: [] };
  }

  /**
   * @description List what runs in the background for a conversation, and how many tasks ended
   * @summary Running commands are those the job registry reports with this conversation as owner
   * (a command of no conversation is left out); running agents are every active descendant;
   * after them come the open talks this conversation asked for, each labelled
   * `<agent>: <title>`. `ended` counts the commands that ended plus the durable
   * descendants that are not active.
   * @param {string} sessionId - the conversation id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionTasksAnswer>} the running tasks and the count of ended ones.
   * @throws {HarnessError} `SessionNotFoundError` (404) for an unknown conversation.
   */
  async tasks(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTasksAnswer> {
    const { log } = (await this.logCtx(args, "tasks", true)).for(this.tasks);
    await this.requireSession(sessionId, ...args);
    const jobs = this.parts.jobs;
    const subagents = this.parts.subagents;
    const commandViews = jobs
      ? (await jobs.list(sessionId)).filter((job) => job.owner === sessionId)
      : [];
    const runningCommands = commandViews
      .filter((job) => job.status === "running" || job.status === "stopping")
      .map(
        (job): SessionTaskInfo => ({
          id: job.id,
          kind: "command",
          label: job.label,
          startedAt: job.startedAt,
          stopping: job.status === "stopping",
        })
      );
    const endedCommands = commandViews.filter(
      (job) => job.status !== "running" && job.status !== "stopping"
    ).length;
    const runningAgents = subagents
      ? subagents.activeDescendantTasks(sessionId).map(
          (task): SessionTaskInfo => ({
            id: task.id,
            kind: "subagent",
            label: task.label,
            startedAt: task.startedAt,
            stopping: task.stopping,
          })
        )
      : [];
    const runningTalks = (await this.openTalks(sessionId, ...args)).map(
      (task): SessionTaskInfo => ({
        id: task.id,
        kind: "subagent",
        label: `${task.agentName}: ${task.title}`,
        startedAt: task.createdAt,
        stopping: false,
      })
    );
    const endedAgents = subagents
      ? (await collectDescendants(subagents, sessionId, ...args)).filter(
          (child) => !child.active
        ).length
      : 0;
    log.debug(`Listed tasks of session "${sessionId}"`);
    return {
      running: [...runningCommands, ...runningAgents, ...runningTalks],
      ended: endedCommands + endedAgents,
    };
  }

  /** The open talks this conversation asked for, with the name of the agent that answers each. */
  private async openTalks(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Array<TaskView & { agentName: string }>> {
    const tasks = this.parts.tasks;
    if (!tasks) return [];
    const rows = await tasks
      .list({ kinds: ["talk"], requesterSessionId: sessionId }, ...args)
      .catch(() => [] as TaskView[]);
    const open = rows.filter(
      (task) => task.status !== "done" && task.status !== "cancelled"
    );
    const named: Array<TaskView & { agentName: string }> = [];
    for (const task of open) {
      named.push({
        ...task,
        agentName: await this.agentName(task.agentProfileId, ...args),
      });
    }
    return named;
  }

  /** Name of an agent profile, or its id when the profile cannot be read. */
  private async agentName(
    agentProfileId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    if (!agentProfileId) return "agent";
    try {
      const profiles = Service.get<AgentProfileService>(
        "harness-agent-profiles"
      );
      const view = await profiles.getStored(agentProfileId, ...args);
      return view?.name || agentProfileId;
    } catch {
      return agentProfileId;
    }
  }

  /**
   * @description Stop one background task of a conversation
   * @summary A command is stopped only when its owner is this conversation; an open talk only
   * when this conversation asked for it (the task flow cancels it as the person's stop); an
   * agent only when it is a descendant. Every refusal (another conversation's task, a task of
   * none, a non-descendant agent or an unknown id) is the same `404` and stops nothing.
   * @param {string} sessionId - the conversation id.
   * @param {string} taskId - job id of a command, task id of a talk or child session id of an agent.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionTaskStopAnswer>} `{ stopped: false }` when the task had already ended.
   * @throws {HarnessError} `SessionNotFoundError` (404) for an unknown conversation;
   * `SessionTaskNotFoundError` (404) when the task is not one of this conversation.
   */
  async stopTask(
    sessionId: string,
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTaskStopAnswer> {
    const { log } = (await this.logCtx(args, "stopTask", true)).for(
      this.stopTask
    );
    await this.requireSession(sessionId, ...args);
    const sessions = this.parts.sessions ?? this.injectedSessions;
    await sessions?.assertDeviceMayWrite(sessionId);
    const jobs = this.parts.jobs;
    if (jobs) {
      let job: JobViewLike | undefined;
      try {
        job = await jobs.get(taskId, sessionId);
      } catch {
        job = undefined;
      }
      if (job && job.owner === sessionId) {
        const outcome = await jobs.kill(taskId, sessionId);
        log.debug(`Stop requested for command "${taskId}"`);
        return { stopped: outcome === "requested" };
      }
    }
    const talk = await this.parts.tasks
      ?.get(taskId, ...args)
      .catch(() => undefined);
    if (talk && talk.kind === "talk" && talk.requesterSessionId === sessionId) {
      if (talk.status === "done" || talk.status === "cancelled") {
        return { stopped: false };
      }
      const flow = this.parts.flow;
      if (!flow) throw taskNotFound(taskId);
      await flow.cancel(
        taskId,
        { by: "person", reason: "stopped by the person" },
        ...args
      );
      log.debug(`Stop requested for talk "${taskId}"`);
      return { stopped: true };
    }
    const subagents = this.parts.subagents;
    if (!subagents) throw taskNotFound(taskId);
    try {
      await assertDescendant(subagents, sessionId, taskId, ...args);
    } catch {
      throw taskNotFound(taskId);
    }
    const stopped = await subagents.cancel(taskId, undefined, ...args);
    log.debug(`Stop requested for agent "${taskId}"`);
    return { stopped };
  }

  /**
   * @description Read the instruction files whose text entered the prompt
   * @summary The answer keeps the loader's order and asks the same conversation instruction
   * loader as prompt assembly, so the box lists the files of the conversation's folder. A file
   * really inside that folder (links followed) gets its name and its path relative to the
   * folder; every other file gets only its name, saying where it is, with the home folder shown
   * as `~`. When the conversation folder cannot be resolved the loader answers no files; when
   * the agent of the conversation has project instructions off, no file is listed.
   * @param {string} sessionId - the conversation id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionInstructionsAnswer>} the instruction files.
   * @throws {HarnessError} `SessionNotFoundError` (404) for an unknown conversation.
   */
  async instructions(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionInstructionsAnswer> {
    const { log } = (await this.logCtx(args, "instructions", true)).for(
      this.instructions
    );
    const session = await this.requireSession(sessionId, ...args);
    if (session.agentProfileId) {
      let profiles: AgentProfileService | undefined;
      try {
        profiles = Service.get<AgentProfileService>("harness-agent-profiles");
      } catch {
        profiles = undefined;
      }
      if (profiles && typeof profiles.runtimeOfSession === "function") {
        const runtime = await profiles.runtimeOfSession(session, ...args);
        if (runtime.projectInstructions === false) return { files: [] };
      }
    }
    const source = this.parts.instructions;
    if (!source) return { files: [] };
    const loaded = await source.load(session);
    const realFolder = await realTarget(loaded.cwd).catch(() => loaded.cwd);
    const realHome = source.homeDir
      ? await realTarget(source.homeDir).catch(() => source.homeDir)
      : undefined;
    const files: SessionInstructionFile[] = [];
    for (const file of loaded.files) {
      const realFile = await realTarget(file.absolutePath).catch(
        () => file.absolutePath
      );
      if (isPathInside(realFolder, realFile)) {
        files.push({
          name: basename(realFile),
          path: toPosix(relative(realFolder, realFile)),
        });
      } else {
        files.push({ name: shownInstructionName(realFile, realHome) });
      }
    }
    log.debug(`Listed instructions of session "${sessionId}"`);
    return { files };
  }

  private async requireSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const sessions = this.parts.sessions ?? this.injectedSessions;
    if (!sessions) {
      throw new HarnessError(
        "Session storage is unavailable",
        "SessionInfoUnavailableError",
        503
      );
    }
    return await sessions.getSession(sessionId, ...args);
  }
}
