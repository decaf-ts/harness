import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { ComputerOnlyError, HarnessError, SessionNotFoundError } from "../../../shared/errors";
import {
  agentCallNames,
  agentPausedText,
  effectiveAgentSetting,
  effectiveAgentsChoices,
  scanAgentCalls,
  type AgentsSettingsChoices,
  type AgentPause,
  type TeamPosition,
} from "../../../shared/agents";
import { activityState, type TaskActivity } from "../../../shared/tasks/activity";
import { ROOM_DEFAULT_TITLE, type LlmMessage, type Session } from "../../../shared/session/models";
import type { SessionEvent } from "../../../shared/session/models";
import type { AgentLoopService } from "../agent/AgentLoopService";
import type { AgenticRunService } from "../agentic/AgenticRunService";
import {
  AGENTIC_CANCEL_EVENT,
  AGENTIC_RUN_CONTINUE_EVENT,
  AGENTIC_RUN_START_EVENT,
} from "../agentic/events";
import type { AgenticRunView } from "../agentic/types";
import { LLM_FALLBACK_EVENT_TYPE } from "../ai/routing/LlmRoutingService";
import { LLM_STREAM_CHANNEL } from "../llm/LlmService";
import { coreProviderOwnTools } from "../llm/providerOwnTools";
import { withHarnessContext } from "../context";
import {
  currentRequestIsLimitedDevice,
  runWithDeviceOrigin,
} from "../context/device-origin";
import {
  SESSION_CHANGE_CHANNEL,
  SESSION_EVENT_CHANNEL,
  type EventBus,
} from "../events/EventBus";
import type { AgentHierarchyService } from "../hierarchy/AgentHierarchyService";
import type { TeamAtWork, TeamRules } from "../hierarchy/types";
import type { InteractionService } from "../interaction/InteractionService";
import type { PermissionPresetService } from "../interaction/PermissionPresetService";
import { projectPausedText } from "../project/errors";
import type { ProjectService } from "../project/ProjectService";
import type { SessionLogService } from "../session/SessionLogService";
import {
  notifySessionLive,
  SESSION_LIVE_CHANNEL,
} from "../session/liveState";
import type { SubagentService } from "../subagent/SubagentService";
import type {
  SubagentRunResult,
  SubagentStartRequest,
} from "../subagent/types";
import type { AgentCallService } from "../studio/AgentCallService";
import type { AgentProfileService } from "../studio/AgentProfileService";
import { WORKSPACE_SESSION_DELETED_CHANNEL } from "../workspace/WorkspaceRegistry";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import type { WorkflowRunView } from "../workflow/types";
import type { WorkflowService } from "../workflow/WorkflowService";
import type {
  PullRequestState,
  TaskChange,
  TaskDelivery,
  TaskPullRequest,
} from "./delivery";
import { pullRequestOf } from "./pull-request/address";
import {
  pullRequestBriefOf,
  pullRequestFailedOf,
} from "./pull-request/brief";
import {
  newsFrame,
  newsOf,
  newsText,
  type PullRequestNews,
} from "./pull-request/news";
import type {
  PullRequestFollowService,
  PullRequestReading,
} from "./pull-request/PullRequestFollowService";
import type { CheckResult, ChecksView } from "./checks/interfaces";
import type { TaskChecksService } from "./checks/TaskChecksService";
import { scrubSensitivePatterns } from "../llm/redaction";
import type { ToolExecutionContext } from "../tools/Tool";
import { TaskCycleError, TaskError, TaskNotFoundError, TaskTransitionError } from "./errors";
import { descendantsOf, findCycle } from "./graph";
import { parentRefusal } from "./moveTask";
import {
  chainStop,
  countChain,
  type ChainCount,
  type ChainLimits,
} from "./chain";
import { budgetReachedText, budgetText, type BudgetStop } from "./budget";
import { taskContext } from "./context";
import type {
  TaskPlanInput,
  TaskPlanOwner,
  TaskSettlePatch,
  TaskService,
} from "./TaskService";
import { diffPlan, type PlanCurrent, type PlanDiff, type PlanTask } from "./replan";
import { readStatusLine, readVerdict } from "./statusLine";
import { reviewPrompt } from "./review";
import { reviewVerdict } from "./reviewGuard";
import { isProtected } from "./protectedBranches";
import { mayAskCode, mayTalk, talkReach } from "./talk";
import { roomCalls, roomFeed, roomLines, roomMessageText } from "./room";
import type {
  TaskEvidence,
  TaskEvidenceCheck,
  TaskEvidenceVerdict,
  TaskFinished,
  TaskMessageView,
  TaskPriority,
  TaskPullRequestBrief,
  TaskPullRequestView,
  TaskStatus,
  TaskView,
  TaskWaiting,
  TaskWorktree,
} from "./types";
import { TASK_KINDS, TASK_PRIORITIES } from "./types";
import {
  canMoveByItself,
  consultWakeText,
  cutMessageId,
  cutRowId,
  cutText,
  lastTurnStart,
  leadCheckMessageId,
  leadCheckText,
  messageText,
  startLeadTurn,
  stoppedLine,
  storedMessageIds,
  waitingRows,
  wakeLine,
  wakeMessageId,
  wakeText,
  type ConsultWakeEntry,
} from "./wake";

/** How many tasks of one requester run at once, when its team sets none. */
const TASKS_AT_ONCE = 3;
/** Failures in a row before a task waits for the person. */
const MAX_FAILURES = 3;
/** Statuses a run may be started from. */
const CLAIMABLE: readonly TaskStatus[] = [
  "backlog",
  "todo",
  "blocked",
  "in_review",
  "in_progress",
];

const PROMPT_END = [
  "Work only on this task. When you stop, write a full report: what you did, how you verified it, what is left. End with one line, the last one:",
  "STATUS: DONE",
  "STATUS: BLOCKED - <who or what unblocks it, and why>",
  "STATUS: QUESTION - <what you need to know>",
].join("\n");

const MISSING_STATUS_PROMPT =
  "Your report has no status line. Do no more work. Repeat only the last line: STATUS: DONE, STATUS: BLOCKED - <reason> or STATUS: QUESTION - <reason>.";

/** What the task waits for while a plan proposed again waits for the person. */
const PLAN_PROPOSAL_WAITING =
  "A new plan waits for you: open the view Graph and use Plan again";

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/** What telling one text to the agent or the lead of a task did. */
type TellOutcome = "delivered" | "held" | "kept" | "none";

/** Text of the answer row when the program follows a recommendation after its time. */
const FOLLOWED_ANSWER = "Nobody answered in time: the recommendation was followed.";

/** One option of a question of a task. */
export interface TaskQuestionOption {
  label: string;
  consequence?: string;
  estimate?: string;
}

/**
 * @description What {@link TaskFlowService.ask} stores as a question of a task
 * @interface TaskAskRequest
 * @category Tasks
 */
export interface TaskAskRequest {
  question: string;
  options?: TaskQuestionOption[];
  /** One of the option labels. */
  recommendation?: string;
  /** `person` or the call name of an agent; absent is who gave the work. */
  to?: string;
  /** Minutes before the recommendation is followed; only with a recommendation. */
  followAfterMinutes?: number;
}

/**
 * @description What {@link TaskFlowService.answer} records as the answer of a question
 * @interface TaskAnswerRequest
 * @category Tasks
 */
export interface TaskAnswerRequest {
  /** One of the option labels. */
  option?: string;
  text?: string;
  /** `person`, the id of the agent asked, or `program` when its time passed. */
  by: string;
}

/** Open question rows of a thread: kind `question` and no answer yet. */
function openQuestionRows(
  thread: readonly TaskMessageView[]
): TaskMessageView[] {
  return thread.filter(
    (row) =>
      row.kind === "question" &&
      Boolean(row.question) &&
      row.question!.answer === undefined
  );
}

/** Index of the last item that matches, or -1. */
function lastIndexWhere<T>(
  items: readonly T[],
  predicate: (item: T) => boolean
): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (predicate(items[index])) return index;
  }
  return -1;
}

/** The message the asked agent reads: who asks, the question, its options and how to answer. */
function questionMessageText(title: string, row: TaskMessageView): string {
  const options = row.question?.options ?? [];
  const lines = [`The agent of "${title}" asks (question ${row.id}): ${row.text}`];
  if (options.length > 0) {
    lines.push("");
    options.forEach((option, index) => {
      const head = `${String.fromCharCode(65 + index)}. ${option.label}`;
      const extra = [option.consequence, option.estimate]
        .filter((part) => Boolean(part))
        .join(" · ");
      lines.push(extra ? `${head} (${extra})` : head);
    });
  }
  if (row.question?.recommendation) {
    lines.push("", `Recommended: ${row.question.recommendation}`);
  }
  lines.push("", "Answer with task_answer.");
  return lines.join("\n");
}

/** What one review run read when it began, kept until its verdict arrives. */
interface PendingReview {
  reviewer: string;
  round: number;
  since: string;
  content?: string;
  head?: string;
  missingAsked?: boolean;
}

/** The open turn of a room in memory: the talk that answers and how to let the turn go. */
interface RoomTurn {
  taskId: string;
  turnId: string;
  release: () => void;
  controller: AbortController;
}

/** Most agents a room holds. */
const ROOM_MAX_AGENTS = 12;

/** Who a row of the thread waited for, in the text that releases a stopped agent. */
const WAITED_LABELS: Readonly<Record<string, string>> = {
  verdict: "From the reviewer",
  check: "From the checks",
  answer: "Answer to your question",
};

function stringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new TaskError(`${field} must be a list of strings`);
  }
  return [...(value as string[])];
}

function parsePlanTask(raw: unknown, index: number): PlanTask {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new TaskError(`tasks[${index}] must be an object`);
  }
  const item = raw as Record<string, unknown>;
  const field = (name: string): string => `tasks[${index}].${name}`;
  const optionalText = (name: string, max: number): string | undefined => {
    const value = item[name];
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "string") {
      throw new TaskError(`${field(name)} must be a string`);
    }
    const trimmed = value.trim();
    if (!trimmed.length || trimmed.length > max) {
      throw new TaskError(`${field(name)} must be between 1 and ${max} characters`);
    }
    return trimmed;
  };
  const title = typeof item.title === "string" ? item.title.trim() : "";
  if (!title.length || title.length > 240) {
    throw new TaskError(
      `tasks[${index}].title must be between 1 and 240 characters`
    );
  }
  if (
    item.description !== undefined &&
    item.description !== null &&
    typeof item.description !== "string"
  ) {
    throw new TaskError(`${field("description")} must be a string`);
  }
  if (
    item.kind !== undefined &&
    item.kind !== null &&
    item.kind !== "code" &&
    item.kind !== "work"
  ) {
    throw new TaskError(`${field("kind")} must be one of code, work`);
  }
  if (
    item.priority !== undefined &&
    item.priority !== null &&
    !TASK_PRIORITIES.includes(item.priority as TaskPriority)
  ) {
    throw new TaskError(
      `${field("priority")} must be one of ${TASK_PRIORITIES.join(", ")}`
    );
  }
  if (
    item.estimateMinutes !== undefined &&
    item.estimateMinutes !== null &&
    (typeof item.estimateMinutes !== "number" ||
      !Number.isInteger(item.estimateMinutes) ||
      item.estimateMinutes < 1 ||
      item.estimateMinutes > 10_080)
  ) {
    throw new TaskError(
      `${field("estimateMinutes")} must be a whole number from 1 to 10080`
    );
  }
  const acceptance =
    item.acceptance === undefined || item.acceptance === null
      ? undefined
      : stringList(item.acceptance, field("acceptance"));
  const writes =
    item.writes === undefined || item.writes === null
      ? undefined
      : stringList(item.writes, field("writes"));
  const needs =
    item.needs === undefined || item.needs === null
      ? undefined
      : stringList(item.needs, field("needs"));
  const id = optionalText("id", 120);
  const agentProfileId = optionalText("agentProfileId", 120);
  return {
    ...(id !== undefined ? { id } : {}),
    title,
    ...(agentProfileId !== undefined ? { agentProfileId } : {}),
    ...(typeof item.description === "string"
      ? { description: item.description }
      : {}),
    ...(acceptance !== undefined ? { acceptance } : {}),
    ...(item.kind === "code" || item.kind === "work" ? { kind: item.kind } : {}),
    ...(writes !== undefined ? { writes } : {}),
    ...(typeof item.priority === "string"
      ? { priority: item.priority as TaskPriority }
      : {}),
    ...(typeof item.estimateMinutes === "number"
      ? { estimateMinutes: item.estimateMinutes }
      : {}),
    ...(needs !== undefined ? { needs } : {}),
  };
}

function isNotFoundError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      ((error as { code?: number }).code === 404 ||
        (error as { name?: string }).name === "AgentProfileNotFoundError")
  );
}

function isBusyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { agenticCode?: string }).agenticCode === "BUSY"
  );
}

function oneLineText(text: string, max: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return String(error);
}

/**
 * @description Collaborators of {@link TaskFlowService}
 * @interface TaskFlowDependencies
 * @category Tasks
 */
export interface TaskFlowDependencies {
  tasks: TaskService;
  runs: Pick<
    AgenticRunService,
    "start" | "continueRun" | "cancel" | "get" | "onRunEnd"
  >;
  profiles: Pick<
    AgentProfileService,
    | "getStored"
    | "displayName"
    | "runtimeForRun"
    | "list"
    | "useOpenWork"
    | "pausedOf"
    | "onPause"
  >;
  sessions: SessionLogService;
  /** The teams a task belongs to, when wired. */
  hierarchies?: Pick<AgentHierarchyService, "rulesOf" | "defaults" | "list">;
  /** The owner of the human check of a wide agent, when wired. */
  permissions?: Pick<PermissionPresetService, "approveAgentStart">;
  /** The agent loop, for the wake and `tell` of a lead conversation and its live text, when wired. */
  agents?: Pick<AgentLoopService, "runTurn" | "partialText">;
  /** The event bus, for the listeners of the wake, when wired. */
  bus?: EventBus;
  /** The checks of a workspace: setup before the work, verification after it, when wired. */
  checks?: Pick<
    TaskChecksService,
    "resolve" | "setup" | "run" | "approveFile" | "useMainFolder"
  >;
  /** The answers that wait for a person, so a run waiting for one is not a stall, when wired. */
  interactions?: Pick<InteractionService, "answerable">;
  /** The workspaces of the conversations, to skip archived leads after a restart, when wired. */
  workspace?: Pick<WorkspaceRegistry, "isSessionArchived">;
  /** The workflows a task can be given to, when wired. */
  workflows?: Pick<
    WorkflowService,
    "run" | "getRun" | "cancelRun" | "isActive" | "onRunState" | "get"
  >;
  /** The agents called from an ordinary conversation, when the server can deliver their answer, when wired. */
  consults?: Pick<SubagentService, "spawn" | "cancel" | "isActive">;
  /** The projects, to know whether a project starts nothing now, when wired. */
  projects?: Pick<ProjectService, "stopped" | "stoppedIds">;
  /** Whether a conversation is archived, to tell a closed one from an open one, when wired. */
  archived?: (sessionId: string) => boolean | Promise<boolean>;
}

/**
 * @description Request of {@link TaskFlowService.consult}
 * @summary The request a delegation of an agent makes, without the signal of
 * the calling turn: that signal ends long before the agent.
 * @typedef {object} TaskConsultRequest
 * @category Tasks
 */
export type TaskConsultRequest = Omit<
  SubagentStartRequest,
  "provider" | "signal" | "onStarted"
>;

/**
 * @description Request of {@link TaskFlowService.talk}
 * @summary A request of one agent to another: the agent asked, whether it
 * only answers, the text it reads and the title of the row.
 * @interface TalkRequest
 * @category Tasks
 */
export interface TalkRequest {
  agentProfileId: string;
  /** The asked agent only answers. */
  answerOnly?: boolean;
  /** 1 to 20,000 characters: all the asked agent will see. */
  text: string;
  /** Title of the row; absent is the first 80 characters of the text, in one line. */
  label?: string;
}

/**
 * @description A change of code an agent asks for
 * @interface CodeRequest
 * @category Tasks
 */
export interface CodeRequest {
  /** 1 to 200 characters. */
  title: string;
  /** 1 to 20,000 characters. */
  description: string;
  /** Up to 20, of 1 to 500 characters. */
  acceptance?: string[];
  /** Who does it; absent is the agent that asks. */
  agentProfileId?: string;
}

/** How a consult ended, as {@link TaskFlowService} settles it. */
type ConsultEnd =
  | { kind: "spawn"; ok: true; result: SubagentRunResult }
  | { kind: "spawn"; ok: false; error: unknown }
  | { kind: "cap"; text: string };

/** One run, review or lead turn watched for activity and stalls, by session id. */
interface ActivityEntry {
  taskId: string;
  lastActivityAt: number;
  /** Pieces of text of the running step when the timer was armed. */
  pieces: number;
  reserve?: { provider: string; model: string };
  timer?: ReturnType<typeof setTimeout>;
  /** Tools of the present turn that were called and have not answered. */
  tools: Map<string, { name: string; since: number }>;
  /** Times in a row the timer was armed again for a tool still at work. */
  toolArms: number;
  /** A turn of a lead conversation with an open main task. */
  lead: boolean;
  /** Run id to cancel when stuck (absent for a lead conversation). */
  runId?: string;
  /** Last note of the task, kept in memory. */
  note?: { text: string; at: number };
  /** Provider and model of the last request of the conversation. */
  model?: { provider: string; model: string };
  /** Last activity text shown to the page, for the check to know what changed. */
  shown?: string;
  /** Whether the provider of the turn runs its own tools (a CLI). */
  ownTools?: boolean;
  /** Text of the present line of an own-tools provider not closed yet. */
  line?: string;
  /** A whole NOTE line of an own-tools provider, waiting for what comes after it. */
  pendingNote?: string;
}

/**
 * @description What an agent tells about its task with `task_note`
 * @interface TaskNoteInput
 * @category Tasks
 */
export interface TaskNoteInput {
  /** What it did. */
  did: string;
  /** What comes next. */
  next?: string;
  /** Whether it changed its way. */
  changed?: string;
}

/**
 * @description Answer of {@link TaskFlowService.note}
 * @interface TaskNoteResult
 * @category Tasks
 */
export interface TaskNoteResult {
  noted: boolean;
  why?: string;
}

/**
 * @description The settings the task flow reads, pushed by the agents plugin
 * @summary The three instructions and the other choices of the agents settings,
 * plus the cap of children of a plan and the two times of the checks.
 * @interface TaskFlowSettings
 * @category Tasks
 */
export interface TaskFlowSettings extends AgentsSettingsChoices {
  maxChildren: number;
  stallMinutes: number;
  checkMinutes: number;
  pullRequestSeconds: number;
  chainDepth: number;
  chainRequests: number;
  chainTurns: number;
  chainTotal: number;
  chainFailures: number;
}

const DEFAULT_FLOW_SETTINGS: TaskFlowSettings = {
  ...effectiveAgentsChoices({}),
  maxChildren: effectiveAgentSetting("maxChildren"),
  stallMinutes: effectiveAgentSetting("stallMinutes"),
  checkMinutes: effectiveAgentSetting("checkMinutes"),
  pullRequestSeconds: effectiveAgentSetting("pullRequestSeconds"),
  chainDepth: effectiveAgentSetting("chainDepth"),
  chainRequests: effectiveAgentSetting("chainRequests"),
  chainTurns: effectiveAgentSetting("chainTurns"),
  chainTotal: effectiveAgentSetting("chainTotal"),
  chainFailures: effectiveAgentSetting("chainFailures"),
};

/**
 * @description One subtask of {@link TaskFlowService.plan}
 * @interface TaskPlanItemRequest
 * @category Tasks
 */
export interface TaskPlanItemRequest {
  key: string;
  title: string;
  description?: string;
  /** Call name of the agent it goes to. */
  agent: string;
  kind?: "code" | "work";
  acceptance?: string[];
  needs?: string[];
  writes?: string[];
  priority?: TaskPriority;
  /** Estimate of the task, in minutes: a whole number from 1 to 10,080. */
  estimateMinutes?: number;
}

/**
 * @description Request of {@link TaskFlowService.plan}
 * @interface TaskPlanRequest
 * @category Tasks
 */
export interface TaskPlanRequest {
  main?: {
    title: string;
    description?: string;
    acceptance?: string[];
  };
  tasks: TaskPlanItemRequest[];
}

/**
 * @description Answer of {@link TaskFlowService.plan}
 * @interface TaskPlanAnswer
 * @category Tasks
 */
export interface TaskPlanAnswer {
  main: { id: string };
  tasks: Array<{
    key: string;
    id: string;
    title: string;
    agent: string;
    status: TaskStatus;
  }>;
}

/**
 * @description The task of a conversation and every task below it
 * @interface TaskBelow
 * @category Tasks
 */
export interface TaskBelow {
  /** The task of the conversation, when there is one. */
  task?: TaskView;
  /** Every task strictly below it, at any depth. */
  below: TaskView[];
}

/**
 * @description Who ordered one change of a task
 * @summary `by` is `person`, `program`, or the id of an agent profile; `approve` is the
 * human check of a wide agent start.
 * @interface TaskOrder
 * @category Tasks
 */
export interface TaskOrder {
  by: string;
  approve?: () => Promise<unknown>;
  /** Board column the drop named; a move to its status stores it as the place of the card. */
  column?: { id: string; status: TaskStatus; title: string; origin: string };
}

/**
 * @description How {@link TaskFlowService.startWorkflow} starts the workflow of a task
 * @summary Besides who asks, it may force a fresh run, name the workflow or the team
 * that runs its agent blocks, give the text and variables of the run.
 * @interface TaskWorkflowOrder
 * @category Tasks
 */
export interface TaskWorkflowOrder extends TaskOrder {
  force?: boolean;
  workflowId?: string;
  input?: string;
  variables?: Record<string, unknown>;
  provider?: string;
  model?: string;
  agentProfileId?: string;
}

/**
 * @description Where {@link TaskFlowService.assign} sends a task
 * @summary `agent` starts the agent in the queue of the task without waiting for its run;
 * `workflow` and `chat` run the start the caller gives once the old route and run are stopped;
 * `null` unassigns the task. A caller that waits for the run does so after `assign` answers.
 * @typedef {object} TaskAssignTarget
 * @category Tasks
 */
export type TaskAssignTarget =
  | {
      kind: "agent";
      agentProfileId: string;
    }
  | {
      kind: "workflow";
      workflowId: string;
      /** Runs with the other checks of the change, before the old run is cancelled or anything is written; a throw leaves the task as it was. */
      check?: () => Promise<void>;
      /** Starts the workflow run and answers the run id to store on the task. */
      start: (task: TaskView) => Promise<{ runId: string }>;
    }
  | {
      kind: "chat";
      /** Creates the conversation and answers its session id to store on the task. */
      start: (task: TaskView) => Promise<{ sessionId: string }>;
    }
  | null;

/**
 * @description Decides what happens next to a task after a run ends or a person acts on it
 * @summary The only place that changes who has a task ({@link assign}). Starts a task on its
 * agent, continues the conversation when the run ended or was cut, reads the status line of
 * the report, retries a failed run, starts the tasks that waited for the ones that ended and
 * cancels the open tasks below a cancelled one. Two kinds of queue, never one inside the other:
 * one queue for each task, for what changes that one task, and one choosing queue for the whole
 * service, which reads, counts, chooses and claims and nothing else. `next()` enters the
 * choosing queue and starts each claimed task afterwards, in its own queue. No model is called
 * to decide any of it.
 * @class TaskFlowService
 * @extends Service
 * @category Tasks
 */
@service("harness-task-flow")
export class TaskFlowService extends Service {
  private deps!: TaskFlowDependencies;
  private readonly taskQueues = new Map<string, Promise<void>>();
  private readonly wakeQueues = new Map<string, Promise<void>>();
  /** One talk at a time for each conversation that asks. */
  private readonly talkQueues = new Map<string, Promise<void>>();
  /** One reading and storing at a time for each chain of requests. */
  private readonly chainQueues = new Map<string, Promise<void>>();
  /** One look-up and start at a time for each pair of conversations that talk. */
  private readonly pairQueues = new Map<string, Promise<void>>();
  /** Serial queue of the folder of each workspace, for tasks that run in it. */
  private readonly folderQueues = new Map<string, Promise<void>>();
  private activeDelivery?: TaskDelivery;
  /** Stops the main-folder finder given to the checks for the current delivery. */
  private stopMainFolder?: () => void;
  /** The server's check of the caps (project, company and task), given by `useBudget`. */
  private budgetAsk?: (task: TaskView) => Promise<BudgetStop | undefined>;
  /** Abort controllers of the setup and checks running for each task. */
  private readonly checkAborts = new Map<string, AbortController>();
  /** Tasks whose checks were started while bringing commits of a pull request in. */
  private readonly pullRequestChecks = new Set<string>();
  /** Last reading of the pull request of each task, in memory. */
  private readonly pullRequestStates = new Map<string, PullRequestState>();
  /** First reading that saw a failed check of a commit, by head, in memory. */
  private readonly failingSince = new Map<string, number>();
  private choosing: Promise<void> = Promise.resolve();
  private readonly missingAsked = new Set<string>();
  private readonly cancelledByFlow = new Set<string>();
  /** The reviews running now, by the id of their run. */
  private readonly reviews = new Map<string, PendingReview>();
  private readonly pendingWakes = new Map<
    string,
    { requester: string; tasks: Array<{ id: string; revision: number }> }
  >();
  private flowSettings: TaskFlowSettings = { ...DEFAULT_FLOW_SETTINGS };
  /** The one timer of the recommendation of a question that waits for its time. */
  private followTimer?: ReturnType<typeof setTimeout>;
  /** Set when the flow is stopped: a pending follow pass arms no timer. */
  private followStopped = false;
  /** Holders this flow gave since `initialize`: a task held by one belongs to this start. */
  private readonly givenHolders = new Set<string>();
  /** The runs, reviews and lead turns watched for activity and stalls, by session id. */
  private readonly activity = new Map<string, ActivityEntry>();
  /** Runs stopped for no activity, by run id, with the minutes of the setting when stopped. */
  private readonly stalled = new Map<string, { minutes: number; taskId: string }>();
  /** One-minute timers that block a task whose stopped run did not end. */
  private readonly stalledEndTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** The contextual arguments of the last `initialize`, for timers. */
  private flowArgs: MaybeContextualArg<any>[] = [];
  /** The one check timer of all the running tasks. */
  private checkTimer?: ReturnType<typeof setTimeout>;
  /** Set while the flow itself announces a view change, so it does not treat it as a write. */
  private announcing = false;
  /** One check timer for each lead, by the conversation of the lead. */
  private readonly leadChecks = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; taskId: string }
  >();
  /** Last note of each task, in memory. */
  private readonly notes = new Map<string, { text: string; at: number }>();
  /** Model of the last request of each conversation, in memory. */
  private readonly models = new Map<
    string,
    { provider: string; model: string } | undefined
  >();
  /** Conversations already known not to be of a task or an orchestration, in memory. */
  private readonly plainHeaders = new Set<string>();
  /** Open talk: the work conversation of the asked agent to the conversation that asked. */
  private readonly talkAskers = new Map<string, string>();

  /**
   * @description The conversation that asked for an open talk of this conversation
   * @param {string} sessionId - the work conversation of a talk.
   * @returns {string | undefined} id of the conversation that asked, when a talk of it works now.
   * @category Tasks
   */
  talkAskerOf(sessionId: string): string | undefined {
    return this.talkAskers.get(sessionId);
  }

  /** Keeps the map of open talks in line with one task row: an open talk names who asked; an ended one leaves the map. */
  private syncTalkAsker(
    task: Pick<TaskView, "kind" | "sessionId" | "requesterSessionId" | "status"> | undefined
  ): void {
    if (!task || task.kind !== "talk" || !task.sessionId) return;
    const open = task.status !== "done" && task.status !== "cancelled";
    if (open && task.requesterSessionId) {
      this.talkAskers.set(task.sessionId, task.requesterSessionId);
    } else {
      this.talkAskers.delete(task.sessionId);
    }
  }
  /** The open answer of each room, in memory. */
  private readonly roomTurns = new Map<string, RoomTurn>();
  /** Closes of rooms running now, so a second call does nothing. */
  private readonly roomClosing = new Map<string, Promise<boolean>>();

  /** Refuses the actions of a card on a consult, a talk and a row of the list of a conversation. */
  private assertCard(task: Pick<TaskView, "kind">): void {
    if (task.kind === "consult" || task.kind === "talk") {
      throw new TaskTransitionError(
        "This is a question to an agent, not a card"
      );
    }
    if (task.kind === "list") {
      throw new TaskTransitionError(
        "This row is of the list of a conversation"
      );
    }
  }

  /** A new holder of a task, kept so this start knows what it holds. */
  private newHolder(): string {
    const holder = `flow-${randomUUID()}`;
    this.givenHolders.add(holder);
    return holder;
  }

  /**
   * @description Replace the settings the flow reads
   * @summary Pushed by the agents plugin settings service at the start and after
   * every save; the values come with the defaults of the choices already applied.
   * A new `checkMinutes` clears and re-arms the check timer at once.
   * @param {TaskFlowSettings} values - the effective settings.
   * @returns {void}
   * @category Tasks
   */
  configure(values: TaskFlowSettings): void {
    const previous = this.flowSettings.checkMinutes;
    const previousPullRequestSeconds =
      this.flowSettings.pullRequestSeconds;
    this.flowSettings = { ...values };
    if (Number(values.checkMinutes) !== Number(previous) && this.deps) {
      this.armCheckTimer(true);
    }
    if (
      Number(values.pullRequestSeconds) !==
      Number(previousPullRequestSeconds)
    ) {
      this.pullRequests()?.wake();
    }
  }

  /**
   * @description The settings the flow reads now
   * @returns {TaskFlowSettings} a copy of the effective settings.
   * @category Tasks
   */
  settings(): TaskFlowSettings {
    return { ...this.flowSettings };
  }

  /** The limits of a chain of requests that hold now. */
  private chainLimits(): ChainLimits {
    const settings = this.settings();
    return {
      depth: settings.chainDepth,
      requests: settings.chainRequests,
      turns: settings.chainTurns,
      total: settings.chainTotal,
      failures: settings.chainFailures,
    };
  }

  /**
   * @description The chain a conversation belongs to and how deep it already is
   * @summary The task of the conversation (`Session.taskId`) with a `chain` gives its
   * chain and `chainDepth ?? 0`. Else the chain begins at the last `user/message` of the
   * conversation whose source kind is absent, `user`, `schedule` or `webhook`, as
   * `<session id>:<message id>`, or `<session id>:start` when there is none, at depth 0.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ chain: string; depth: number }>} the chain and its depth.
   * @category Tasks
   */
  async chainOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ chain: string; depth: number }> {
    await this.logCtx(args, "chainOf", true);
    const id = String(sessionId ?? "");
    if (!id) return { chain: ":start", depth: 0 };
    const session = await this.sessionOf(id, ...args);
    if (session?.taskId) {
      const task = await this.deps.tasks
        .get(session.taskId, ...args)
        .catch(() => undefined);
      if (task?.chain) return { chain: task.chain, depth: task.chainDepth ?? 0 };
    }
    const history = await this.historyOf(id, ...args);
    for (let index = history.length - 1; index >= 0; index -= 1) {
      const event = history[index];
      if (event?.type !== "user/message") continue;
      const payload = event.payload as
        | { id?: unknown; source?: { kind?: unknown } }
        | undefined;
      const source = payload?.source;
      const kind =
        source && typeof source === "object"
          ? (source as { kind?: unknown }).kind
          : undefined;
      if (
        kind !== undefined &&
        kind !== "user" &&
        kind !== "schedule" &&
        kind !== "webhook"
      ) {
        continue;
      }
      if (typeof payload?.id === "string" && payload.id.length) {
        return { chain: `${id}:${payload.id}`, depth: 0 };
      }
      break;
    }
    return { chain: `${id}:start`, depth: 0 };
  }

  /**
   * @description Whether some talk or card a conversation asked can still move by itself
   * @summary Reads the tasks of the store and applies the rule of the wake of Teams
   * ({@link canMoveByItself}) to the talks, work and code cards with this
   * `requesterSessionId`. A card that is blocked, or waits for a person, holds no goal.
   * @param {string} sessionId - the conversation that asked.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} true when at least one can still move by itself.
   * @category Tasks
   */
  async waitsForAgents(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    await this.logCtx(args, "waitsForAgents", true);
    const requester = String(sessionId ?? "");
    if (!requester) return false;
    return this.canStillMove(requester, ...args);
  }

  /** Whether any talk or card of the requester can still move by itself; reads only the rows of that conversation. */
  private async canStillMove(
    requester: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const tasks = await this.deps.tasks.list(
      { kinds: TASK_KINDS, requesterSessionId: requester },
      ...args
    );
    const mine = tasks.filter(
      (task) =>
        task.requesterSessionId === requester &&
        (task.kind === "talk" || task.kind === "work" || task.kind === "code")
    );
    if (!mine.length) return false;
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const dependencies = await this.deps.tasks.dependenciesOfIds(
      tasks.map((task) => task.id),
      ...args
    );
    const needs = new Map<string, string[]>();
    for (const dependency of dependencies) {
      if (!byId.has(dependency.dependsOnTaskId)) continue;
      const list = needs.get(dependency.taskId) ?? [];
      list.push(dependency.dependsOnTaskId);
      needs.set(dependency.taskId, list);
    }
    const needsOf = (taskId: string): readonly string[] =>
      needs.get(taskId) ?? [];
    return mine.some((task) => canMoveByItself(task, byId, needsOf));
  }

  /**
   * @description Tell the goals driver to look again when no talk or card of a requester can move
   * @summary Called after a settle that took from a talk or a card the power to move by
   * itself: when none of the talks and cards with this `requesterSessionId` can move by
   * itself any more, publishes `session/live`, which the driver of the goals listens to.
   * @param {string | undefined} requester - the conversation that asked.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once done.
   * @private
   */
  private async notifyIdle(
    requester: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!requester) return;
    try {
      const moving = await this.canStillMove(requester, ...args);
      if (moving) return;
      notifySessionLive(this.deps.bus, requester);
    } catch {
      // A failed count never reaches the work that settled the task.
    }
  }

  /** Reads the tasks of a chain with every kind and their reports, and counts them. */
  private async chainCount(
    chain: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ChainCount> {
    const tasks = await this.deps.tasks.list(
      { chain, kinds: TASK_KINDS },
      ...args
    );
    const reports = await this.deps.tasks.reportsOf(
      tasks.map((task) => task.id),
      ...args
    );
    return countChain(tasks, reports);
  }

  /**
   * @description Whether an agent called from an ordinary conversation answers at once
   * @summary True when the server wired the subagent seam: the call is stored as
   * a consult and its answer wakes the conversation later. A command of one
   * shot, the SDK and ACP do not wire it, so there the call waits as before.
   * @returns {boolean} true when an agent may be called and answer by itself.
   * @category Tasks
   */
  canConsult(): boolean {
    return Boolean(this.deps?.consults);
  }

  /**
   * @description Ask an agent from an ordinary conversation and answer at once
   * @summary Opens the conversation of the agent through the subagent seam,
   * without the signal of the calling turn, and waits only until it is active
   * or refused: a refusal throws as it came and stores no task. The consult is
   * stored as a task of kind `consult` held by the child conversation; its end
   * is stored as a report row, settled `done` or `cancelled` with its notice
   * due and wakes the conversation that asked.
   * @param {TaskConsultRequest} request - the call of the agent, without its signal.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ taskId: string; childSessionId: string; depth: number; label: string }>} the stored consult and its child conversation.
   * @category Tasks
   */
  async consult(
    request: TaskConsultRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{
    taskId: string;
    childSessionId: string;
    depth: number;
    label: string;
  }> {
    await this.logCtx(args, "consult", true);
    const consults = this.deps?.consults;
    if (!consults) {
      throw new TaskError("An agent cannot be called in this server");
    }
    const parentSessionId = String(request?.parentSessionId ?? "");
    const prompt = String(request?.prompt ?? "");
    if (!parentSessionId) {
      throw new TaskError("A consult requires a parent session id");
    }
    if (!prompt.trim().length) {
      throw new TaskError("A consult requires a non-empty prompt");
    }
    const held = await this.heldByPause(request.agentProfileId, ...args);
    if (held) throw new TaskTransitionError(held);
    let resolveStarted!: (child: {
      childSessionId: string;
      depth: number;
      label: string;
    }) => void;
    const started = new Promise<{
      childSessionId: string;
      depth: number;
      label: string;
    }>((resolve) => {
      resolveStarted = resolve;
    });
    const finished = consults
      .spawn(
        {
          ...request,
          onStarted: (child) => resolveStarted(child),
        },
        ...args
      )
      .then(
        (result) => ({ ok: true as const, result }),
        (error: unknown) => ({ ok: false as const, error })
      );
    const first = await Promise.race([
      started.then((child) => ({ started: true as const, child })),
      finished.then((outcome) =>
        outcome.ok
          ? new Promise<{ started: false; error: unknown }>(() => undefined)
          : Promise.resolve({
              started: false as const,
              error: outcome.error,
            })
      ),
    ]);
    if (!first.started) throw first.error;
    const child = first.child;
    let parent: Session | undefined;
    try {
      parent = await this.deps.sessions.getSession(parentSessionId, ...args);
    } catch {
      parent = undefined;
    }
    let task: TaskView;
    try {
      task = await this.deps.tasks.consult(
        {
          title: child.label,
          description: prompt,
          ...(request.agentProfileId
            ? { agentProfileId: request.agentProfileId }
            : {}),
          requesterSessionId: parentSessionId,
          sessionId: child.childSessionId,
          holder: child.childSessionId,
          ...(parent?.workspaceId ? { workspaceId: parent.workspaceId } : {}),
          ...(parent?.projectId ? { projectId: parent.projectId } : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      await consults
        .cancel(child.childSessionId, undefined, ...args)
        .catch(() => undefined);
      throw error;
    }
    this.follow(
      finished.then((outcome) =>
        this.enqueueTask(task.id, () =>
          runWithDeviceOrigin(false, () =>
            this.consultEnded(
              task.id,
              outcome.ok
                ? ({ kind: "spawn", ok: true, result: outcome.result } as const)
                : ({ kind: "spawn", ok: false, error: outcome.error } as const),
              ...args
            )
          )
        )
      )
    );
    return {
      taskId: task.id,
      childSessionId: child.childSessionId,
      depth: child.depth,
      label: child.label,
    };
  }

  /**
   * @description Ask an agent from a conversation and answer at once
   * @summary One talk at a time for each conversation that asks. Refuses a
   * text outside 1 to 20,000 characters, a conversation that is gone, being
   * deleted or archived, a conversation that was asked a question and may only
   * answer, an agent that is gone or paused, and a project that starts nothing
   * now; the same open request (same conversation, agent, answer mode and text)
   * answers the row already stored. Else stores a row of kind `talk` with the
   * workspace, project, team and task above it that belong to the caller, and
   * wakes the choosing pass without waiting for it.
   * @param {{ sessionId: string }} caller - the conversation that asks.
   * @param {TalkRequest} request - the agent asked, its answer mode and the text.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ taskId: string; existing: boolean }>} the stored talk and whether it was already open.
   * @throws {TaskTransitionError} (409) when the request or the caller is refused.
   * @category Tasks
   */
  async talk(
    caller: { sessionId: string },
    request: TalkRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ taskId: string; existing: boolean }> {
    await this.logCtx(args, "talk", true);
    const sessionId = String(caller?.sessionId ?? "");
    if (!sessionId) throw new TaskError("A talk requires a conversation");
    return this.serial(this.talkQueues, sessionId, () =>
      this.talkNow(sessionId, request, ...args)
    );
  }

  /** The body of {@link TaskFlowService.talk}, already in the queue of its caller. */
  private async talkNow(
    sessionId: string,
    request: TalkRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ taskId: string; existing: boolean }> {
    const raw = typeof request?.text === "string" ? request.text : "";
    if (!raw.trim().length || raw.length > 20_000) {
      throw new TaskTransitionError(
        "The message must have 1 to 20,000 characters"
      );
    }
    const message = raw.trim();
    const session = await this.sessionOf(sessionId, ...args);
    if (!session || (await this.archived(sessionId, ...args))) {
      throw new TaskTransitionError("This conversation is closed");
    }
    const callerTask = session.taskId
      ? await this.deps.tasks
          .get(session.taskId, ...args)
          .catch(() => undefined)
      : undefined;
    if (callerTask?.answerOnly) {
      throw new TaskTransitionError(
        "You were asked a question: answer it, and ask nobody"
      );
    }
    const agentId = String(request?.agentProfileId ?? "");
    if (!agentId) {
      throw new TaskTransitionError("This agent does not exist any more");
    }
    try {
      await this.deps.profiles.getStored(agentId, ...args);
    } catch (error: unknown) {
      if (isNotFoundError(error)) {
        throw new TaskTransitionError("This agent does not exist any more");
      }
      throw error;
    }
    const held = await this.heldByPause(agentId, ...args);
    if (held) throw new TaskTransitionError(held);
    if (this.deps.projects) {
      const stop = await this.deps.projects.stopped(
        {
          ...(callerTask?.projectId ?? session.projectId
            ? { projectId: callerTask?.projectId ?? session.projectId }
            : {}),
          ...(callerTask?.workspaceId ?? session.workspaceId
            ? { workspaceId: callerTask?.workspaceId ?? session.workspaceId }
            : {}),
        },
        ...args
      );
      if (stop) throw new TaskTransitionError(projectPausedText(stop));
    }
    const profilesNow =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const callNamesNow = agentCallNames(profilesNow);
    const labelOf = (id: string): string => callNamesNow.get(id) ?? id;
    const waiting = await this.talkWaitingOf(sessionId, ...args);
    if (agentId === session.agentProfileId || waiting.includes(agentId)) {
      throw new TaskTransitionError(
        `${labelOf(agentId)} waits for you: the result returns to it by itself.`
      );
    }
    const reach = await this.talkReachNow(sessionId, {}, waiting, ...args);
    if (!reach.includes(agentId)) {
      throw new TaskTransitionError(
        reach.length
          ? `You may ask: ${reach.map(labelOf).join(", ")}.`
          : "There is nobody you may ask. The person can name an agent with @."
      );
    }
    const answerOnly = request?.answerOnly === true;
    const talks = await this.deps.tasks.list(
      { kinds: ["talk"], requesterSessionId: sessionId },
      ...args
    );
    const existing = talks.find(
      (task) =>
        task.requesterSessionId === sessionId &&
        task.agentProfileId === agentId &&
        Boolean(task.answerOnly) === answerOnly &&
        task.description === message &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    if (existing) return { taskId: existing.id, existing: true };
    let parentId = callerTask?.id;
    if (!parentId && session.orchestration) {
      const main = await this.deps.tasks.mainTaskOf(sessionId, ...args);
      if (main) parentId = main.id;
    }
    const label =
      typeof request?.label === "string" && request.label.trim().length
        ? request.label.trim()
        : message.replace(/\s+/g, " ").trim().slice(0, 80);
    const workspaceId = callerTask?.workspaceId ?? session.workspaceId;
    const projectId = callerTask?.projectId ?? session.projectId;
    const teamId = callerTask?.teamId ?? session.orchestration?.teamId;
    const { chain, depth } = await this.chainOf(sessionId, ...args);
    const chainDepth = depth + 1;
    const created = await this.serial(this.chainQueues, chain, async () => {
      const stopText = chainStop(
        "talk",
        chainDepth,
        await this.chainCount(chain, ...args),
        this.chainLimits()
      );
      if (stopText) throw new TaskTransitionError(stopText);
      return this.deps.tasks.createTalk(
        {
          title: label,
          description: message,
          agentProfileId: agentId,
          requesterSessionId: sessionId,
          answerOnly,
          ...(workspaceId ? { workspaceId } : {}),
          ...(projectId ? { projectId } : {}),
          ...(teamId ? { teamId } : {}),
          ...(parentId ? { parentId } : {}),
          chain,
          chainDepth,
        },
        ...args
      );
    });
    void this.follow(this.next(...args));
    return { taskId: created.id, existing: false };
  }

  /**
   * @description A message of the person in a room: names who answers and stores the message
   * @summary One at a time for each room. The agents named by their call name in the text answer, in
   * the order of the text; with none named, the lead or the first member answers. An agent named
   * that is gone is left out, and with no other left the request fails with `404`; a paused one is
   * refused with `409`; more than 12 agents is refused with `400`; a limited device that names an
   * agent not in the room is refused with `403`. All of it before anything is stored. The new
   * agents enter the room in order, a room still called `New room` takes the first 60 characters of
   * the text, the message is appended to the log and a talk is opened for each answering agent.
   * @param {{ sessionId: string }} room - the room conversation.
   * @param {LlmMessage & { id: string }} message - the message of the person.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once the message and its talks are stored.
   * @throws {HarnessError} `400`, `403`, `404` or `409` when the message is refused.
   * @category Tasks
   */
  async sayInRoom(
    room: { sessionId: string },
    message: LlmMessage & { id: string },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "sayInRoom", true);
    const roomId = String(room?.sessionId ?? "");
    if (!roomId) throw new TaskError("A message in a room requires a conversation");
    if (!message || typeof message.id !== "string" || !message.id.trim()) {
      throw new TaskError("A message in a room requires an id");
    }
    await this.serial(this.talkQueues, roomId, async () => {
      const session = await this.sessionOf(roomId, ...args);
      if (!session?.room) {
        throw new TaskTransitionError("This conversation is not a room");
      }
      const roomNow = session.room;
      const text = roomMessageText(message.content);
      const calls = Service.get<AgentCallService>("harness-agent-calls");
      const named: Array<{ id: string; callName: string }> = [];
      const seen = new Set<string>();
      for (const call of scanAgentCalls(text)) {
        if (seen.has(call.callName)) continue;
        seen.add(call.callName);
        const entry = await calls
          .resolve(call.callName, ...args)
          .catch(() => undefined);
        if (!entry?.agentProfileId) continue;
        if (named.some((item) => item.id === entry.agentProfileId)) continue;
        named.push({ id: entry.agentProfileId, callName: call.callName });
      }
      let targets: Array<{ id: string; label: string }>;
      if (named.length > 0) {
        targets = named.map((item) => ({ id: item.id, label: item.callName }));
      } else {
        const fallback =
          roomNow.lead && roomNow.members.includes(roomNow.lead)
            ? roomNow.lead
            : roomNow.members[0];
        if (!fallback) {
          throw new HarnessError(
            "Name an agent with @ to bring it into the room.",
            "RoomEmptyError",
            400
          );
        }
        targets = [{ id: fallback, label: fallback }];
      }
      const surviving: Array<{ id: string; label: string }> = [];
      for (const target of targets) {
        try {
          await this.deps.profiles.getStored(target.id, ...args);
          surviving.push(target);
        } catch (error: unknown) {
          if (isNotFoundError(error)) continue;
          throw error;
        }
      }
      if (surviving.length === 0) {
        throw new HarnessError(
          `This agent does not exist any more: ${targets[0].label}`,
          "NotFoundError",
          404
        );
      }
      for (const target of surviving) {
        const held = await this.heldByPause(target.id, ...args);
        if (held) throw new HarnessError(held, "AgentPausedError", 409);
      }
      const members = [...roomNow.members];
      const newcomers = surviving
        .map((target) => target.id)
        .filter((id) => !members.includes(id));
      if (members.length + newcomers.length > ROOM_MAX_AGENTS) {
        throw new HarnessError(
          "A room has at most 12 agents.",
          "RoomLimitError",
          400
        );
      }
      const fromDevice = currentRequestIsLimitedDevice();
      if (fromDevice && newcomers.length > 0) {
        throw new ComputerOnlyError(
          "A device with limited access cannot bring an agent into a room."
        );
      }
      const nextMembers = [...members, ...newcomers];
      const patch: { room?: { members: string[]; lead?: string }; title?: string } = {};
      if (newcomers.length > 0) {
        patch.room = {
          members: nextMembers,
          ...(roomNow.lead && nextMembers.includes(roomNow.lead)
            ? { lead: roomNow.lead }
            : {}),
        };
      }
      if (session.title === ROOM_DEFAULT_TITLE) {
        const title = oneLineText(text, 60);
        if (title.length > 0) patch.title = title;
      }
      if (Object.keys(patch).length > 0) {
        await this.deps.sessions.updateSession(roomId, patch, ...args);
      }
      await this.deps.sessions.append(
        roomId,
        "user/message",
        message as unknown as Record<string, any>,
        ...args
      );
      const { chain, depth } = await this.chainOf(roomId, ...args);
      for (const target of surviving) {
        await this.askInRoom(
          roomId,
          target.id,
          {
            id: message.id,
            text,
            chain,
            depth,
            ...(fromDevice ? { fromDevice: true } : {}),
          },
          ...args
        );
      }
      void this.follow(this.next(...args));
    });
  }

  /**
   * @description Takes the agents an update removed out of the room: the one answering ends its answer
   * @summary An open talk of a removed agent is cancelled silent, its turn in the room ended, and it
   * is called no more.
   * @param {string} roomId - the room conversation.
   * @param {readonly string[]} agentIds - agent profile ids taken out of the room.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once the answers ended.
   * @category Tasks
   */
  async roomAgentRemoved(
    roomId: string,
    agentIds: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "roomAgentRemoved", true);
    const removed = new Set(agentIds ?? []);
    if (!roomId || removed.size === 0) return;
    const talks = (await this.deps.tasks.list({ kinds: ["talk"] }, ...args)).filter(
      (task) =>
        task.requesterSessionId === roomId &&
        task.agentProfileId !== undefined &&
        removed.has(task.agentProfileId) &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    for (const talk of talks) {
      await this.enqueueTask(talk.id, () =>
        runWithDeviceOrigin(false, () =>
          this.cancelNow(
            talk.id,
            { by: "program", reason: "The agent left the room" },
            { silent: true },
            ...args
          )
        )
      );
      const fresh = await this.deps.tasks
        .get(talk.id, ...args)
        .catch(() => undefined);
      if (fresh) await this.deliverInRoom(fresh, ...args);
    }
    if (talks.length > 0) await this.next(...args);
  }

  /**
   * @description Closes a room from outside: ends the open answer and cancels its open talks
   * @summary While the server closes, does nothing at all. Else takes the open turn out of memory,
   * cancels every open talk of the room silent, appends `step/end` and `turn/end` cancelled when the
   * log has the start and not the end, and releases the turn in a `finally`. A second call does
   * nothing. Used by the abort of the turn, by Stop, by `conversationClosed` (archive, delete) and
   * by `moveRequester` for a rewound room.
   * @param {string} roomId - the room conversation.
   * @param {"cancelled"} [status] - status recorded in the turn end.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} true when there was an open turn or talk to close.
   * @category Tasks
   */
  async closeRoom(
    roomId: string,
    status: "cancelled" = "cancelled",
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = (await this.logCtx(args, "closeRoom", true)).for(
      this.closeRoom
    );
    if (this.deps.sessions.isClosing?.()) return false;
    const id = String(roomId ?? "");
    if (!id) return false;
    const running = this.roomClosing.get(id);
    if (running) return running;
    const work = this.closeRoomNow(id, status, log, ...args).finally(() => {
      if (this.roomClosing.get(id) === work) this.roomClosing.delete(id);
    });
    this.roomClosing.set(id, work);
    return work;
  }

  /** The body of {@link TaskFlowService.closeRoom}: one call at a time for each room. */
  private async closeRoomNow(
    roomId: string,
    status: "cancelled",
    log: { debug: (message: string, error?: unknown) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const open = this.roomTurns.get(roomId);
    if (open) this.roomTurns.delete(roomId);
    const talks = (await this.deps.tasks.list({ kinds: ["talk"] }, ...args)).filter(
      (task) =>
        task.requesterSessionId === roomId &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    if (!open && talks.length === 0) return false;
    for (const talk of talks) {
      await this.enqueueTask(talk.id, () =>
        runWithDeviceOrigin(false, () =>
          this.cancelNow(
            talk.id,
            { by: "program", reason: "The room was closed" },
            { silent: true },
            ...args
          )
        )
      );
    }
    if (!open) return true;
    try {
      const history = await this.historyOf(roomId, ...args);
      const has = (type: string): boolean =>
        history.some(
          (event) =>
            event.type === type &&
            (event.payload as Record<string, any> | undefined)?.turnId ===
              open.turnId
        );
      if (has("turn/start") && !has("turn/end")) {
        if (!has("step/end")) {
          await this.deps.sessions.append(
            roomId,
            "step/end",
            {
              turnId: open.turnId,
              step: 0,
              stepId: `${open.turnId}:0`,
              cancelled: true,
            },
            ...args
          );
        }
        await this.deps.sessions.append(
          roomId,
          "turn/end",
          {
            turnId: open.turnId,
            status,
            finishReason: "aborted",
          },
          ...args
        );
      }
    } catch (error: unknown) {
      log.debug("Could not write the end of a room turn", error);
    } finally {
      open.release();
    }
    return true;
  }

  /** Opens a talk of one agent of a room for the text that opened it. */
  private async askInRoom(
    roomId: string,
    agentId: string,
    opening: {
      id: string;
      text: string;
      chain: string;
      depth: number;
      fromDevice?: boolean;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    const chainDepth = opening.depth + 1;
    const result = await this.serial(this.chainQueues, opening.chain, async () => {
      const stopText = chainStop(
        "talk",
        chainDepth,
        await this.chainCount(opening.chain, ...args),
        this.chainLimits()
      );
      if (stopText) return { stopText } as const;
      const title = oneLineText(opening.text, 80);
      const talk = await this.deps.tasks.createTalk(
        {
          title: title || "Room message",
          description: opening.text,
          agentProfileId: agentId,
          requesterSessionId: roomId,
          ...(opening.fromDevice ? { fromDevice: true } : {}),
          chain: opening.chain,
          chainDepth,
        },
        ...args
      );
      try {
        await this.deps.tasks.say(
          {
            id: `room-open-${talk.id}`,
            taskId: talk.id,
            kind: "status",
            author: "program",
            text: "Opened by the room",
            facts: { roomMessage: opening.id },
          },
          ...args
        );
      } catch (error: unknown) {
        // The opening row helps the prompt; a room whose row failed still answers.
        const { log } = (await this.logCtx(args, "askInRoom", true)).for(
          this.askInRoom
        );
        log.debug("Could not store the opening row of a room talk", error);
      }
      return talk;
    });
    if ("stopText" in result) {
      await this.appendRoomNotice(
        roomId,
        `room-${opening.id}-stop-${agentId}`,
        result.stopText,
        ...args
      );
      return undefined;
    }
    return result;
  }

  /** Appends a notice to the room once, by id. */
  private async appendRoomNotice(
    roomId: string,
    id: string,
    content: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const history = await this.historyOf(roomId, ...args);
    const has = history.some(
      (event) =>
        event.type === "user/message" &&
        (event.payload as Record<string, any> | undefined)?.id === id
    );
    if (has) return;
    await this.deps.sessions.append(
      roomId,
      "user/message",
      { id, role: "user", content, source: { kind: "task" } },
      ...args
    );
  }

  /** The room a talk belongs to, when its requester is a room. */
  private async roomOfTalk(
    task: Pick<TaskView, "kind" | "requesterSessionId">,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (task.kind !== "talk" || !task.requesterSessionId) return undefined;
    const requester = await this.sessionOf(task.requesterSessionId, ...args);
    return requester?.room ? task.requesterSessionId : undefined;
  }

  /** The opening message id of a room talk: the message or the answer that opened it. */
  private async openingIdOf(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    for (let index = thread.length - 1; index >= 0; index -= 1) {
      const value = thread[index]?.facts?.roomMessage;
      if (typeof value === "string" && value.length > 0) return value;
    }
    return undefined;
  }

  /** The last room sequence one agent read before this talk, from its newest earlier talk with the same run. */
  private async roomSinceOf(
    task: TaskView,
    roomId: string,
    runId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<number | undefined> {
    if (!runId) return undefined;
    const talks = (await this.deps.tasks.list({ kinds: ["talk"] }, ...args))
      .filter(
        (entry) =>
          entry.id !== task.id &&
          entry.requesterSessionId === roomId &&
          entry.agentProfileId === task.agentProfileId &&
          entry.runId === runId &&
          (entry.createdAt < task.createdAt ||
            (entry.createdAt === task.createdAt && entry.id < task.id))
      )
      .sort(
        (left, right) =>
          right.createdAt - left.createdAt || right.id.localeCompare(left.id)
      );
    for (const earlier of talks) {
      const thread = await this.deps.tasks
        .wholeThread(earlier.id, ...args)
        .catch(() => []);
      for (let index = thread.length - 1; index >= 0; index -= 1) {
        const value = thread[index]?.facts?.roomSeq;
        if (typeof value === "number") return value;
      }
    }
    return undefined;
  }

  /**
   * Reads the room for one room talk and writes the sequence it read, before the run starts.
   * @returns the prompt and the opening message, or `nothing` when the opening message is not newer
   * than the last answer of the agent.
   */
  private async prepareRoomTurn(
    task: TaskView,
    roomId: string,
    runId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ prompt: string; openingId: string } | { nothing: true }> {
    const profiles =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const names = new Map<string, string>();
    for (const profile of profiles) {
      if (profile.id && profile.name) names.set(profile.id, profile.name);
    }
    const history = await this.historyOf(roomId, ...args);
    const lines = roomLines(history, names);
    const ownName =
      (task.agentProfileId ? names.get(task.agentProfileId) : undefined) ??
      (task.agentProfileId ?? "");
    const others = lines.filter((line) => line.author !== ownName);
    const since = await this.roomSinceOf(task, roomId, runId, ...args);
    const feed = roomFeed(others, since);
    const openingId = (await this.openingIdOf(task, ...args)) ?? "";
    const openingEvent = history.find((event) => {
      const payload = event.payload as Record<string, any> | undefined;
      return (
        payload?.id === openingId ||
        payload?.message?.id === openingId
      );
    });
    const openingSeq = openingEvent?.seq;
    if (
      since !== undefined &&
      openingSeq !== undefined &&
      openingSeq <= since
    ) {
      return { nothing: true };
    }
    const eligible =
      since === undefined
        ? others
        : others.filter((line) => line.seq > since);
    const cut = eligible.length > feed.lines.length;
    await this.deps.tasks.say(
      {
        id: `room-read-${task.id}`,
        taskId: task.id,
        kind: "status",
        author: "program",
        text: "Read the room",
        facts: { roomSeq: feed.last },
      },
      ...args
    );
    const session = await this.sessionOf(roomId, ...args);
    const room = session?.room;
    const memberNames = (room?.members ?? [])
      .filter((id) => id !== task.agentProfileId)
      .map((id) => names.get(id) ?? id);
    const memberCalls = (room?.members ?? [])
      .filter((id) => id !== task.agentProfileId)
      .map((id) => `@agent:${agentCallNames(profiles).get(id) ?? id}`);
    const selfName = ownName || task.agentProfileId || "Agent";
    const header = `You are ${selfName}, in a room with the person${
      memberNames.length > 0 ? `, ${memberNames.join(", ")}` : ""
    }.`;
    const body = feed.lines
      .map((line) => `[${line.author}]: ${line.text}`)
      .join("\n\n");
    const preamble = cut
      ? `(earlier messages were left out)${
          body.length > 0 ? `\n\n${body}` : ""
        }`
      : body;
    const calling =
      memberCalls.length > 0
        ? ` To call one of them, write its name as ${memberCalls.join(
            ", "
          )}; call one only when you need its answer.`
        : "";
    const prompt = `${header}\nWhat was said since your last answer:\n\n${preamble}\n\nAnswer in the room. The person and the others read your last message as it is.${calling} If you have nothing to add, say so in one short sentence and call nobody.`;
    return { prompt, openingId };
  }

  /** Registers the open turn of a room for a talk and writes its start when the log has none. */
  private async beginRoomTurn(
    roomId: string,
    task: TaskView,
    inputId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const turnId = `room-${task.id}`;
    if (this.roomTurns.get(roomId)?.taskId === task.id) return;
    const controller = new AbortController();
    const release = this.deps.sessions.beginTurn(roomId, controller, inputId);
    controller.signal.addEventListener(
      "abort",
      () => {
        void this.closeRoom(roomId, "cancelled", ...args).catch(
          () => undefined
        );
      },
      { once: true }
    );
    this.roomTurns.set(roomId, { taskId: task.id, turnId, release, controller });
    const history = await this.historyOf(roomId, ...args);
    const hasStart = history.some(
      (event) =>
        event.type === "turn/start" &&
        (event.payload as Record<string, any> | undefined)?.turnId === turnId
    );
    if (!hasStart) {
      await this.deps.sessions.append(
        roomId,
        "turn/start",
        {
          turnId,
          inputId,
          agentId: task.agentProfileId,
          sessionId: roomId,
        },
        ...args
      );
      await this.deps.sessions.append(
        roomId,
        "step/start",
        {
          turnId,
          step: 0,
          stepId: `${turnId}:0`,
          agentId: task.agentProfileId,
          sessionId: roomId,
        },
        ...args
      );
    }
  }

  /** Whether the session is a room. */
  private async isRoom(sessionId: string, ...args: MaybeContextualArg<any>): Promise<boolean> {
    const session = await this.sessionOf(sessionId, ...args);
    return Boolean(session?.room);
  }

  /** Delivers every due notice of a room, in order, one at a time. */
  private async deliverRoom(
    roomId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const tasks = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    const due = tasks
      .filter(
        (task) =>
          task.requesterSessionId === roomId &&
          task.notice === "due" &&
          task.kind !== "list"
      )
      .sort(
        (left, right) =>
          left.updatedAt - right.updatedAt ||
          left.createdAt - right.createdAt ||
          left.id.localeCompare(right.id)
      );
    if (!due.length) return false;
    for (const task of due) {
      try {
        await this.deliverInRoom(task, ...args);
      } catch (error: unknown) {
        const { log } = (await this.logCtx(args, "deliverRoom", true)).for(
          this.deliverRoom
        );
        log.debug("Could not deliver a room notice", error);
      }
    }
    return true;
  }

  /** Delivers one due notice of a room: an answer, its end, and who it calls. */
  private async deliverInRoom(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "deliverInRoom", true)).for(
      this.deliverInRoom
    );
    const roomId = task.requesterSessionId;
    if (!roomId) return;
    const fresh = await this.deps.tasks
      .get(task.id, ...args)
      .catch(() => undefined);
    if (!fresh) return;
    if (fresh.kind !== "talk") {
      const id = wakeMessageId([fresh]);
      try {
        await this.appendRoomNotice(roomId, id, wakeLine(fresh), ...args);
      } catch (error: unknown) {
        log.debug("Could not tell a card in a room", error);
      }
      await this.settleNotices([fresh], ...args);
      void this.follow(this.next(...args));
      return;
    }
    const turnId = `room-${fresh.id}`;
    const ended =
      fresh.status === "done" || fresh.status === "cancelled";
    if (!ended) {
      await this.settleNotices([fresh], ...args);
      void this.follow(this.next(...args));
      return;
    }
    const history = await this.historyOf(roomId, ...args);
    const payloadOf = (event: SessionEvent): Record<string, any> =>
      (event.payload ?? {}) as Record<string, any>;
    const has = (type: string): boolean =>
      history.some(
        (event) => event.type === type && payloadOf(event).turnId === turnId
      );
    const mine =
      this.roomTurns.get(roomId)?.taskId === fresh.id
        ? this.roomTurns.get(roomId)
        : undefined;
    let answerText: string | undefined;
    if (has("turn/start") && !has("turn/end")) {
      const failed = fresh.endedBy === "failed";
      const cancelled =
        fresh.status === "cancelled" || fresh.endedBy === "stopped";
      try {
        if (!failed && !cancelled) {
          const thread = await this.deps.tasks
            .wholeThread(fresh.id, ...args)
            .catch(() => []);
          const report = [...thread]
            .reverse()
            .find(
              (row) =>
                row.kind === "report" && row.id.startsWith("report-")
            );
          answerText = report?.text ?? "";
          const answerId = `room-${fresh.id}-answer`;
          if (!has("assistant/message")) {
            await this.deps.sessions.append(
              roomId,
              "assistant/message",
              {
                turnId,
                stepId: `${turnId}:0`,
                message: {
                  id: answerId,
                  role: "assistant",
                  content: [{ type: "text", text: answerText }],
                },
                source: {
                  kind: "agent",
                  agentProfileId: fresh.agentProfileId,
                  name: await this.agentNameOf(fresh.agentProfileId!, ...args),
                  taskId: fresh.id,
                },
                agentId: fresh.agentProfileId,
                sessionId: roomId,
              },
              ...args
            );
          }
        }
        if (!has("step/end")) {
          await this.deps.sessions.append(
            roomId,
            "step/end",
            {
              turnId,
              step: 0,
              stepId: `${turnId}:0`,
              ...(failed ? { error: "RoomAnswerError" } : {}),
              ...(cancelled ? { cancelled: true } : {}),
            },
            ...args
          );
        }
        if (failed) {
          let why = "";
          try {
            const thread = await this.deps.tasks
              .wholeThread(fresh.id, ...args)
              .catch(() => []);
            const end = [...thread]
              .reverse()
              .find((row) => row.id === `end-${fresh.id}`);
            why = (end?.text ?? "").replace(/^The agent failed: /, "");
          } catch {
            // Without the end row the failure still ends the turn.
          }
          const name = fresh.agentProfileId
            ? await this.agentNameOf(fresh.agentProfileId, ...args)
            : "Agent";
          await this.deps.sessions.append(
            roomId,
            "turn/end",
            {
              turnId,
              status: "failed",
              finishReason: "error",
              error: {
                name: "RoomAnswerError",
                message: `${name}: ${why}`,
              },
            },
            ...args
          );
        } else {
          await this.deps.sessions.append(
            roomId,
            "turn/end",
            {
              turnId,
              status: cancelled ? "cancelled" : "done",
              finishReason: cancelled ? "aborted" : "stop",
            },
            ...args
          );
        }
      } catch (error: unknown) {
        log.debug("Could not write the end of a room answer", error);
      }
    }
    if (mine) {
      if (this.roomTurns.get(roomId) === mine) this.roomTurns.delete(roomId);
      mine.release();
    }
    await this.settleNotices([fresh], ...args);
    if (
      fresh.status === "done" &&
      fresh.endedBy !== "failed" &&
      answerText !== undefined
    ) {
      await this.callFromAnswer(fresh, roomId, answerText, ...args);
    }
    void this.follow(this.next(...args));
  }

  /** Calls the agents of the room that an answer writes by their call name. */
  private async callFromAnswer(
    answer: TaskView,
    roomId: string,
    text: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const author = answer.agentProfileId ?? "";
    const session = await this.sessionOf(roomId, ...args);
    const members = new Set(session?.room?.members ?? []);
    const profiles =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const callNames = agentCallNames(profiles);
    const names = new Map<string, string>();
    for (const [agentId, callName] of callNames) {
      if (members.has(agentId)) names.set(agentId, callName);
    }
    if (!names.has(author)) {
      try {
        const history = await this.historyOf(roomId, ...args);
        for (const event of [...history].reverse()) {
          const payload = (event.payload ?? {}) as Record<string, any>;
          const source = payload.source;
          if (
            event.type === "assistant/message" &&
            source?.kind === "agent" &&
            typeof source.agentProfileId === "string" &&
            typeof source.name === "string" &&
            members.has(source.agentProfileId) &&
            !names.has(source.agentProfileId)
          ) {
            const profile = profiles.find(
              (entry) => entry.id === source.agentProfileId
            );
            names.set(
              source.agentProfileId,
              callNames.get(source.agentProfileId) ??
                profile?.name ??
                source.name
            );
          }
        }
      } catch {
        // Without the names an answer calls nobody.
      }
    }
    const called = roomCalls(text, author, names);
    if (called.length === 0) return;
    const chain = answer.chain ?? `${roomId}:start`;
    const depth = answer.chainDepth ?? 1;
    let stopNotices = 0;
    for (const agentId of called) {
      let label = callNames.get(agentId) ?? agentId;
      let gone = false;
      try {
        const profile = await this.deps.profiles.getStored(agentId, ...args);
        label = profile?.name ?? label;
      } catch (error: unknown) {
        if (isNotFoundError(error)) gone = true;
        else throw error;
      }
      if (gone) {
        await this.appendRoomNotice(
          roomId,
          `room-${answer.id}-stop-${agentId}`,
          `This agent does not exist any more: ${label}`,
          ...args
        );
        continue;
      }
      const held = await this.heldByPause(agentId, ...args);
      if (held) {
        await this.appendRoomNotice(
          roomId,
          `room-${answer.id}-stop-${agentId}`,
          held,
          ...args
        );
        continue;
      }
      const stopText = await this.serial(
        this.chainQueues,
        chain,
        async () =>
          chainStop(
            "talk",
            depth + 1,
            await this.chainCount(chain, ...args),
            this.chainLimits()
          )
      );
      if (stopText) {
        stopNotices += 1;
        const id =
          stopNotices === 1
            ? `room-${answer.id}-stop`
            : `room-${answer.id}-stop-${stopNotices}`;
        await this.appendRoomNotice(roomId, id, stopText, ...args);
        continue;
      }
      if (!session?.room?.members.includes(agentId)) continue;
      const openingId =
        (await this.answerEventId(answer, roomId, ...args)) ??
        `room-${answer.id}-answer`;
      await this.askInRoom(
        roomId,
        agentId,
        {
          id: openingId,
          text,
          chain,
          depth,
          ...(answer.fromDevice ? { fromDevice: true } : {}),
        },
        ...args
      );
    }
  }

  /** Id of the answer event of a talk in the room log. */
  private async answerEventId(
    answer: TaskView,
    roomId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const turnId = `room-${answer.id}`;
    const history = await this.historyOf(roomId, ...args);
    const event = history.find(
      (entry) =>
        entry.type === "assistant/message" &&
        (entry.payload as Record<string, any> | undefined)?.turnId === turnId
    );
    const message = (event?.payload as Record<string, any> | undefined)
      ?.message;
    return typeof message?.id === "string" ? message.id : undefined;
  }

  /**
   * @description Ask for a change of code from a conversation of an agent
   * @summary In the queue of `talk` by the conversation of the caller. Refuses
   * bounds with the name of the field, a closed conversation, a conversation
   * asked to answer only, a caller that is not a main conversation nor a talk,
   * an agent whose permission is off or whose agent cannot be asked and is
   * paused; the same open card (same title, kind `code` and requester) answers
   * the row already stored. Else stores a card of kind `code` of Teams: under
   * the first open card of the conversation above, or main; wakes the choosing
   * pass without waiting for it.
   * @param {{ sessionId: string }} caller - the conversation that asks.
   * @param {CodeRequest} request - the change of code and who does it.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ taskId: string; agentId: string; existing: boolean }>} the stored card, who does it and whether it was already open.
   * @throws {TaskTransitionError} (409) when the request or the caller is refused.
   * @category Tasks
   */
  async askCode(
    caller: { sessionId: string },
    request: CodeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ taskId: string; agentId: string; existing: boolean }> {
    await this.logCtx(args, "askCode", true);
    const sessionId = String(caller?.sessionId ?? "");
    if (!sessionId) throw new TaskError("A request for code requires a conversation");
    return this.serial(this.talkQueues, sessionId, () =>
      this.askCodeNow(sessionId, request, ...args)
    );
  }

  /** The body of {@link TaskFlowService.askCode}, already in the queue of its caller. */
  private async askCodeNow(
    sessionId: string,
    request: CodeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ taskId: string; agentId: string; existing: boolean }> {
    const title = typeof request?.title === "string" ? request.title.trim() : "";
    if (!title.length || title.length > 200) {
      throw new TaskTransitionError("title must have 1 to 200 characters");
    }
    const description =
      typeof request?.description === "string" ? request.description : "";
    if (!description.trim().length || description.length > 20_000) {
      throw new TaskTransitionError(
        "description must have 1 to 20,000 characters"
      );
    }
    const acceptance: string[] = [];
    if (request?.acceptance !== undefined) {
      if (
        !Array.isArray(request.acceptance) ||
        request.acceptance.length > 20
      ) {
        throw new TaskTransitionError(
          "acceptance must have at most 20 items"
        );
      }
      for (const item of request.acceptance) {
        const text = typeof item === "string" ? item.trim() : "";
        if (!text.length || text.length > 500) {
          throw new TaskTransitionError(
            "acceptance must have 1 to 500 characters"
          );
        }
        acceptance.push(text);
      }
    }
    if (
      request?.agentProfileId !== undefined &&
      typeof request.agentProfileId !== "string"
    ) {
      throw new TaskTransitionError("agentProfileId must be a string");
    }
    const session = await this.sessionOf(sessionId, ...args);
    if (!session || (await this.archived(sessionId, ...args))) {
      throw new TaskTransitionError("This conversation is closed");
    }
    const callerTask = session.taskId
      ? await this.deps.tasks
          .get(session.taskId, ...args)
          .catch(() => undefined)
      : undefined;
    if (callerTask?.answerOnly) {
      throw new TaskTransitionError(
        "You were asked a question: answer it, and ask nobody"
      );
    }
    if (callerTask?.fromDevice) {
      throw new HarnessError(
        "A device with limited access cannot divide or change the work of a team.",
        "ComputerOnlyError",
        403
      );
    }
    const mainConversation = session.agentMain === true;
    const talkConversation = callerTask?.kind === "talk";
    if (!mainConversation && !talkConversation) {
      throw new TaskTransitionError(
        "Only an agent in a conversation of its own or in a talk may ask for code this way."
      );
    }
    const callerAgentId = String(
      session.agentProfileId ?? callerTask?.agentProfileId ?? ""
    );
    const profiles =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const callNames = agentCallNames(profiles);
    const labelOf = (id: string): string => callNames.get(id) ?? id;
    const callerProfile = profiles.find(
      (profile) => profile.id === callerAgentId
    );
    const callerAskCode = callerProfile?.askCode;
    const teams =
      callerAskCode === undefined
        ? await this.sessionTeams(session, callerTask, ...args)
        : [];
    if (!mayAskCode(callerAgentId, callerAskCode, teams)) {
      throw new TaskTransitionError(
        "You may not ask for code. Tell who asked you what has to change."
      );
    }
    const doerId =
      typeof request?.agentProfileId === "string" &&
      request.agentProfileId.trim().length
        ? request.agentProfileId.trim()
        : callerAgentId;
    if (!doerId) {
      throw new TaskTransitionError("This agent does not exist any more");
    }
    const waiting = await this.talkWaitingOf(sessionId, ...args);
    const reach = await this.talkReachNow(sessionId, {}, waiting, ...args);
    if (doerId !== callerAgentId && !reach.includes(doerId)) {
      const names = reach.map(labelOf);
      throw new TaskTransitionError(
        names.length
          ? `You may ask: ${names.join(", ")}, or yourself.`
          : "You may ask: yourself."
      );
    }
    try {
      await this.deps.profiles.getStored(doerId, ...args);
    } catch (error: unknown) {
      if (isNotFoundError(error)) {
        throw new TaskTransitionError("This agent does not exist any more");
      }
      throw error;
    }
    const held = await this.heldByPause(doerId, ...args);
    if (held) throw new TaskTransitionError(held);
    if (this.deps.projects) {
      const stop = await this.deps.projects.stopped(
        {
          ...(callerTask?.projectId ?? session.projectId
            ? { projectId: callerTask?.projectId ?? session.projectId }
            : {}),
          ...(callerTask?.workspaceId ?? session.workspaceId
            ? { workspaceId: callerTask?.workspaceId ?? session.workspaceId }
            : {}),
        },
        ...args
      );
      if (stop) throw new TaskTransitionError(projectPausedText(stop));
    }
    const roomRequesterId =
      callerTask?.kind === "talk" && callerTask.requesterSessionId
        ? (await this.isRoom(callerTask.requesterSessionId, ...args))
          ? callerTask.requesterSessionId
          : undefined
        : undefined;
    const cardRequester = roomRequesterId ?? sessionId;
    const cards = await this.deps.tasks.list(
      { kinds: ["code"], requesterSessionId: cardRequester },
      ...args
    );
    const existing = cards.find(
      (task) =>
        task.requesterSessionId === cardRequester &&
        task.title === title &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    if (existing) {
      return {
        taskId: existing.id,
        agentId: existing.agentProfileId ?? doerId,
        existing: true,
      };
    }
    const all = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    let parent: TaskView | undefined;
    let cursor: TaskView | undefined = callerTask;
    const seen = new Set<string>();
    for (let step = 0; cursor && step < 32; step += 1) {
      if (seen.has(cursor.id)) break;
      seen.add(cursor.id);
      if (
        cursor.kind !== "talk" &&
        cursor.status !== "done" &&
        cursor.status !== "cancelled"
      ) {
        parent = cursor;
        break;
      }
      const requesterId = cursor.requesterSessionId;
      if (!requesterId) break;
      const requesterSession = await this.sessionOf(requesterId, ...args);
      if (!requesterSession) break;
      if (requesterSession.taskId && requesterSession.taskId !== cursor.id) {
        cursor = await this.deps.tasks
          .get(requesterSession.taskId, ...args)
          .catch(() => undefined);
      } else if (requesterSession.orchestration) {
        cursor = all.find(
          (task) =>
            !task.parentId &&
            task.sessionId === requesterId &&
            task.status !== "done" &&
            task.status !== "cancelled"
        );
      } else {
        break;
      }
    }
    const parentCard =
      parent &&
      (parent.kind === "code" || parent.kind === "work") &&
      parent.teamId
        ? parent
        : undefined;
    const workspaceId = callerTask?.workspaceId ?? session.workspaceId;
    const projectId = callerTask?.projectId ?? session.projectId;
    let teamId: string | undefined = parentCard?.teamId;
    let worktrees: boolean | undefined = parentCard?.worktrees;
    if (!parentCard) {
      const hierarchies = this.deps.hierarchies;
      if (hierarchies && typeof hierarchies.list === "function") {
        let listed: Array<{ id: string }> = [];
        try {
          listed = await hierarchies.list({}, ...args);
        } catch {
          // A list that fails leaves no team to search.
        }
        for (const view of listed) {
          try {
            const rules = await hierarchies.rulesOf(view.id, ...args);
            const members = rules.members();
            if (
              members.includes(callerAgentId) &&
              members.includes(doerId)
            ) {
              teamId = view.id;
              break;
            }
          } catch {
            // A team that cannot be read is left out of the search.
          }
        }
      }
      worktrees = this.settings().worktrees;
    }
    const { chain, depth } = await this.chainOf(sessionId, ...args);
    const chainDepth = doerId === callerAgentId ? depth : depth + 1;
    const created = await this.serial(this.chainQueues, chain, async () => {
      const stopText = chainStop(
        "code",
        chainDepth,
        await this.chainCount(chain, ...args),
        this.chainLimits()
      );
      if (stopText) throw new TaskTransitionError(stopText);
      return this.deps.tasks.createCode(
        {
          title,
          description: description.trim(),
          acceptance,
          agentProfileId: doerId,
          requesterSessionId: cardRequester,
          ...(parentCard ? { parentId: parentCard.id } : {}),
          ...(workspaceId ? { workspaceId } : {}),
          ...(projectId ? { projectId } : {}),
          ...(teamId ? { teamId } : {}),
          ...(worktrees !== undefined ? { worktrees } : {}),
          chain,
          chainDepth,
        },
        ...args
      );
    });
    void this.follow(this.next(...args));
    return { taskId: created.id, agentId: doerId, existing: false };
  }

  /** The rules of the teams a conversation reads: the fixed team of its task, else every team where its agent has a place. */
  private async sessionTeams(
    session: Session,
    task: TaskView | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<TeamRules[]> {
    const { log } = await this.logCtx(args, "sessionTeams", true);
    const agentId = String(session.agentProfileId ?? task?.agentProfileId ?? "");
    const teams: TeamRules[] = [];
    const readRules = async (
      teamId: string
    ): Promise<TeamRules | undefined> => {
      const hierarchies = this.deps.hierarchies;
      if (!hierarchies || typeof hierarchies.rulesOf !== "function") {
        return undefined;
      }
      try {
        return await hierarchies.rulesOf(teamId, ...args);
      } catch (error: unknown) {
        log.warn(`The team "${teamId}" could not be read`, {
          error: error instanceof Error ? error.message : String(error),
        });
        return undefined;
      }
    };
    const fixedTeamId = task?.teamId ?? session.orchestration?.teamId;
    if (fixedTeamId) {
      const rules = await readRules(fixedTeamId);
      if (rules) teams.push(rules);
      return teams;
    }
    const hierarchies = this.deps.hierarchies;
    let listed: Array<{ id: string }> = [];
    if (hierarchies && typeof hierarchies.list === "function") {
      try {
        listed = await hierarchies.list({}, ...args);
      } catch (error: unknown) {
        log.warn("The teams could not be listed", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    for (const view of listed) {
      const rules = await readRules(view.id);
      if (rules && rules.members().includes(agentId)) teams.push(rules);
    }
    return teams;
  }

  /**
   * @description Teams whose rules a conversation reads
   * @summary The team fixed by its task or its orchestration, else every team where
   * its agent has a place; the one reader of that rule, shared with the tool offerer.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TeamRules[]>} the rules read; empty for an unknown conversation.
   * @category Tasks
   */
  async talkTeamsOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamRules[]> {
    await this.logCtx(args, "talkTeamsOf", true);
    const session = await this.sessionOf(sessionId, ...args);
    if (!session) return [];
    const task = session.taskId
      ? await this.deps.tasks
          .get(session.taskId, ...args)
          .catch(() => undefined)
      : undefined;
    return this.sessionTeams(session, task, ...args);
  }

  /**
   * @description Gather whom an agent may ask from its conversation
   * @summary The agent is the `agentProfileId` of the conversation; a conversation with
   * none asks nobody. A conversation of a task of a team or an orchestration reads only that
   * team; any other reads every team where the agent has a place. In a main conversation
   * and in the one of a lead the agents the person named with `@agent:` in the last message
   * of the person are added, taken from `incoming` when it is the message of the person
   * (`agent/pre-step` hands it before the message is stored), else from the last
   * `user/message` of the person in the log. The agents that wait for this one, at any
   * distance up the chain of those who asked, are left out.
   * @param {string} sessionId - the conversation that asks.
   * @param {{ incoming?: LlmMessage }} [options] - the message of the person entering the turn, when known.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<string[]>} the agent profile ids it may ask, each once.
   * @category Tasks
   */
  async talkReachOf(
    sessionId: string,
    options: { incoming?: LlmMessage } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const id = String(sessionId ?? "");
    if (!id) return [];
    const waiting = await this.talkWaitingOf(id, ...args);
    return this.talkReachNow(id, options, waiting, ...args);
  }

  /** The body of {@link TaskFlowService.talkReachOf} once the waiting agents are known. */
  private async talkReachNow(
    id: string,
    options: { incoming?: LlmMessage },
    waiting: string[],
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    await this.logCtx(args, "talkReachOf", true);
    const session = await this.sessionOf(id, ...args);
    const agentId = String(session?.agentProfileId ?? "");
    if (!session || !agentId) return [];
    const task = session.taskId
      ? await this.deps.tasks
          .get(session.taskId, ...args)
          .catch(() => undefined)
      : undefined;
    const teams = await this.sessionTeams(session, task, ...args);

    const talk = this.settings().talk;
    const profiles =
      talk === "any" && typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const all = talk === "any" ? profiles.map((profile) => profile.id) : [];

    const named: string[] = [];
    if (session.agentMain || session.orchestration) {
      let text = "";
      const incoming = options?.incoming;
      const source = (incoming as { source?: unknown } | undefined)?.source;
      const kind =
        source && typeof source === "object"
          ? (source as { kind?: unknown }).kind
          : undefined;
      if (incoming && (kind === undefined || kind === "user")) {
        text = messageText(incoming);
      } else {
        const isPerson = (payload: unknown): boolean => {
          const eventSource = (payload as { source?: unknown } | undefined)
            ?.source;
          const eventKind =
            eventSource && typeof eventSource === "object"
              ? (eventSource as { kind?: unknown }).kind
              : undefined;
          return eventKind === undefined || eventKind === "user";
        };
        const last =
          typeof this.deps.sessions.lastUserMessage === "function"
            ? await this.deps.sessions
                .lastUserMessage(id, ...args)
                .catch(() => undefined)
            : undefined;
        if (last && isPerson(last.payload)) {
          text = messageText(last.payload as { source?: unknown });
        } else {
          const history = await this.deps.sessions
            .history(id, ...args)
            .catch(() => [] as SessionEvent[]);
          for (let index = history.length - 1; index >= 0; index -= 1) {
            const event = history[index];
            if (event?.type !== "user/message") continue;
            const payload = event.payload as { source?: unknown } | undefined;
            if (!isPerson(payload)) continue;
            text = messageText(payload);
            break;
          }
        }
      }
      if (text) {
        let calls: AgentCallService | undefined;
        try {
          calls = Service.get<AgentCallService>("harness-agent-calls");
        } catch {
          calls = undefined;
        }
        if (calls && typeof calls.resolve === "function") {
          for (const call of scanAgentCalls(text)) {
            const entry = await calls
              .resolve(call.callName, ...args)
              .catch(() => undefined);
            if (entry?.agentProfileId) named.push(entry.agentProfileId);
          }
        }
      }
    }

    return talkReach({
      agentId,
      talk,
      all,
      teams,
      named,
      waiting,
    });
  }

  /**
   * @description The agents that wait, at any distance, for the answer of one conversation
   * @summary Climbs from the conversation by the task of each conversation (`Session.taskId`),
   * the conversation that asked for that task (`requesterSessionId`) and the agent of that
   * conversation, at most 32 steps; a conversation seen twice ends the walk.
   * @param {string} sessionId - the conversation that answers.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<string[]>} the agent profile ids waiting for it, each once.
   * @category Tasks
   */
  private async talkWaitingOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const waiting: string[] = [];
    const seen = new Set<string>();
    let current = await this.sessionOf(sessionId, ...args);
    for (let step = 0; current && step < 32; step += 1) {
      if (seen.has(current.sessionId)) break;
      seen.add(current.sessionId);
      if (!current.taskId) break;
      const task = await this.deps.tasks
        .get(current.taskId, ...args)
        .catch(() => undefined);
      const requesterId = task?.requesterSessionId;
      if (!requesterId || seen.has(requesterId)) break;
      const requester = await this.sessionOf(requesterId, ...args);
      if (!requester) break;
      if (
        requester.agentProfileId &&
        !waiting.includes(requester.agentProfileId)
      ) {
        waiting.push(requester.agentProfileId);
      }
      current = requester;
    }
    return waiting;
  }

  /** Whether the flow knows the conversation as archived; a missing seam or a failure reads as not archived. */
  private async archived(
    sessionId: string,
    ..._args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (!sessionId || typeof this.deps.archived !== "function") return false;
    try {
      return Boolean(await this.deps.archived(sessionId));
    } catch {
      return false;
    }
  }

  /**
   * @description Give the flow the folder, branch and merge seam of code tasks
   * @summary One delivery at a time: a new one replaces the previous; it also
   * gives `delivery.mainFolder` to the checks through `checks.useMainFolder`,
   * and the disposer stops that finder. The disposer puts back `undefined` when
   * it is still the current one; without a delivery a code task that has a
   * folder of its own waits for the person. Both setting and clearing wake the
   * pull-request reader.
   * @param {TaskDelivery} delivery - the seam given by a plugin (the git plugin).
   * @returns {function(): void} stops using this delivery.
   * @category Tasks
   */
  useDelivery(delivery: TaskDelivery): () => void {
    this.activeDelivery = delivery;
    this.wireChecksMainFolder();
    this.pullRequests()?.wake();
    return () => {
      if (this.activeDelivery === delivery) {
        this.activeDelivery = undefined;
        this.stopMainFolder?.();
        this.stopMainFolder = undefined;
        this.pullRequests()?.wake();
      }
    };
  }

  /** Gives the checks the delivery's way to find the main copy of a repository. */
  private wireChecksMainFolder(): void {
    this.stopMainFolder?.();
    this.stopMainFolder = undefined;
    const checks = this.deps?.checks;
    const delivery = this.activeDelivery;
    if (!checks || typeof checks.useMainFolder !== "function") return;
    if (!delivery?.mainFolder) return;
    const find = delivery.mainFolder.bind(delivery);
    this.stopMainFolder = checks.useMainFolder((folder) => find(folder));
  }

  /**
   * @description The delivery seam in use now
   * @returns {TaskDelivery | undefined} the seam given by `useDelivery`, if any.
   * @category Tasks
   */
  delivery(): TaskDelivery | undefined {
    return this.activeDelivery;
  }

  /** The follow service, when this start wired it. */
  private pullRequests(): PullRequestFollowService | undefined {
    try {
      return Service.get<PullRequestFollowService>(
        "harness-task-pull-requests"
      );
    } catch {
      return undefined;
    }
  }

  /**
   * @description Give the flow the check of the caps before a task starts
   * @summary The core does not know the server: `bootstrap.ts` gives the check
   * of the project, the company and the task. The provider is not known before
   * the run begins; the gate sees it. Without a check no task is refused by a
   * cap.
   * @param {function(TaskView): Promise<BudgetStop | undefined>} ask - answers the cap reached for a task, or `undefined`.
   * @returns {function(): void} removes the check.
   * @category Tasks
   */
  useBudget(
    ask: (task: TaskView) => Promise<BudgetStop | undefined>
  ): () => void {
    this.budgetAsk = ask;
    return () => {
      if (this.budgetAsk === ask) this.budgetAsk = undefined;
    };
  }

  /**
   * @description Block a task whose run reached a budget cap, or end a consult with it, and wake its requester
   * @summary Runs in the queue of the task: a card settles `blocked` with
   * `waiting.on` `budget` and stores a `status` row with the cap text; a
   * consult is not blocked: it ends through `consultEnded` as `done` with
   * `The agent stopped: <budgetText>` as its report and a `due` notice, which
   * wakes the conversation that asked. A task that ended meanwhile is left as
   * it is. A task in review whose review was running keeps a row
   * `facts: { step: "checks" }`, so Try again goes on from the checks and not
   * from the agent. A card gives no notice and tells nobody: only the person
   * raises a cap; it calls `wake` on the requester all the same, since other
   * notices that were already due may have waited only for this task.
   * @param {string} taskId - the task.
   * @param {BudgetStop} stop - the cap that was reached.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task after the stop.
   * @category Tasks
   */
  async stopped(
    taskId: string,
    stop: BudgetStop,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "stopped", true);
    const id = String(taskId ?? "");
    const result = await this.enqueueTask(id, () =>
      runWithDeviceOrigin(false, async () => {
        const task = await this.deps.tasks.get(id, ...args);
        if (task.status === "done" || task.status === "cancelled") return task;
        if (task.kind === "consult") {
          await this.consultEnded(
            id,
            { kind: "cap", text: budgetText(stop) },
            ...args
          );
          return this.deps.tasks.get(id, ...args);
        }
        const why = budgetText(stop);
        const fromReview =
          task.status === "in_review" && task.waiting?.on === "reviewer";
        const settled = await this.park(
          id,
          {
            status: "blocked",
            holder: null,
            waiting: { on: "budget", who: "person", why },
          },
          ...args
        );
        await this.deps.tasks.say(
          {
            taskId: id,
            kind: "status",
            author: "program",
            text: why,
            ...(fromReview ? { facts: { step: "checks" } } : {}),
          },
          ...args
        );
        return settled;
      })
    );
    const requester = result.requesterSessionId;
    if (requester && result.kind !== "consult") {
      this.follow(this.wake(requester, ...args));
    }
    return result;
  }

  /**
   * The cap reached for a task before it starts, or `undefined`; a failing
   * check never stops the work.
   */
  private async budgetStop(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<BudgetStop | undefined> {
    const ask = this.budgetAsk;
    if (!ask) return undefined;
    try {
      return await ask(task);
    } catch (error: unknown) {
      const { log } = await this.logCtx(args, "budgetStop", true);
      log.warn("The budget check failed; the task goes on", {
        taskId: task.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
  }

  /**
   * Keeps a task in its status waiting for the person for the budget, written
   * only when that wait is not there yet.
   */
  private async markBudgetWaiting(
    task: TaskView,
    stop: BudgetStop,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const why = budgetText(stop);
    if (
      task.waiting?.on === "budget" &&
      task.waiting?.why === why &&
      !task.holder
    ) {
      return this.deps.tasks.get(task.id, ...args);
    }
    return this.park(
      task.id,
      {
        holder: null,
        waiting: { on: "budget", who: "person", why },
      },
      ...args
    );
  }

  /**
   * @description What the checks of the folder of a task are now
   * @summary Resolves the checks of the folder the task runs in (its own,
   * else the folder of its workspace) with the hashes approved for its request;
   * an unknown task is `404`.
   * @param {string} taskId - the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ChecksView>} what runs and from where.
   * @category Tasks
   */
  async taskChecks(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ChecksView> {
    await this.logCtx(args, "taskChecks", true);
    const task = await this.deps.tasks.get(taskId, ...args);
    const workspaceId = task.workspaceId ?? "";
    const folder = await this.checksFolder(task, ...args);
    const checks = this.deps.checks;
    if (!checks || !folder) {
      return {
        workspaceId,
        ownerWorkspaceId: workspaceId,
        source: "none",
        setupMinutes: 30,
        checks: [],
      };
    }
    return checks.resolve(
      workspaceId,
      folder,
      await this.approvedChecksHashes(task, ...args),
      ...args
    );
  }

  /**
   * @description Approve the checks file of a task by its hash
   * @summary The hash must be the SHA-256 of the file in the folder of the
   * task, else `409`; a wrong file cannot be approved. When the file of the
   * workspace folder has the same hash it is stored on the workspace row;
   * otherwise the approval is kept in the thread of the main task
   * (`status` row, `facts: { checksHash }`) for the tasks of that request only.
   * @param {string} taskId - the task.
   * @param {string} hash - SHA-256 of the approved content.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once the approval is stored.
   * @throws {TaskTransitionError} (409) when the hash is not the one of the folder of the task.
   * @category Tasks
   */
  async approveChecks(
    taskId: string,
    hash: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "approveChecks", true);
    const id = String(taskId ?? "");
    await this.enqueueTask(id, async () => {
      const task = await this.deps.tasks.get(id, ...args);
      const checks = this.deps.checks;
      if (!checks) {
        throw new TaskTransitionError("The checks are not available");
      }
      const folder = await this.checksFolder(task, ...args);
      if (!folder) {
        throw new TaskTransitionError("The task has no folder to check");
      }
      const view = await checks.resolve(
        task.workspaceId ?? "",
        folder,
        undefined,
        ...args
      );
      if (!view.file || view.file.error) {
        throw new TaskTransitionError(
          "The file of the checks cannot be approved"
        );
      }
      if (view.file.hash !== hash) {
        throw new TaskTransitionError(
          "The checks of the folder changed. Look at the file again."
        );
      }
      const workspaceId = task.workspaceId ?? "";
      let stored = false;
      try {
        const root = await this.workspaceRoot(workspaceId);
        const workspaceView = await checks.resolve(
          workspaceId,
          root,
          undefined,
          ...args
        );
        if (
          workspaceView.file &&
          !workspaceView.file.error &&
          workspaceView.file.hash === hash
        ) {
          await checks.approveFile(workspaceId, hash, ...args);
          stored = true;
        }
      } catch (error: unknown) {
        if (error instanceof TaskTransitionError) throw error;
      }
      if (stored) return;
      let main: TaskView = task;
      const seen = new Set<string>([task.id]);
      while (main.parentId) {
        const parent = await this.deps.tasks
          .get(main.parentId, ...args)
          .catch(() => undefined);
        if (!parent || seen.has(parent.id)) break;
        seen.add(parent.id);
        main = parent;
      }
      await this.deps.tasks.say(
        {
          taskId: main.id,
          kind: "status",
          author: "person",
          text: "The checks of this request were approved.",
          facts: { checksHash: hash },
        },
        ...args
      );
    });
  }

  /**
   * @description Whether a conversation may only read
   * @summary The one question the tool guard asks: a review conversation and
   * the conversation of a talk that only answers read and change nothing.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} true when the conversation only reads.
   * @category Tasks
   */
  async readsOnly(
    sessionId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    await this.logCtx(args, "readsOnly", true);
    if (await this.isReview(sessionId, ...args)) return true;
    const id = String(sessionId ?? "");
    if (!id) return false;
    const session = await this.sessionOf(id, ...args);
    if (!session?.taskId) return false;
    const task = await this.deps.tasks
      .get(session.taskId, ...args)
      .catch(() => undefined);
    return task?.kind === "talk" && task.answerOnly === true;
  }

  /**
   * @description Whether a conversation is that of a review of a task
   * @summary True for a conversation with `taskId` whose run (the id of a run is
   * the id of its conversation) carries `role: "review"`; read from the start
   * event of the run, so it holds after a restart. A run that does not exist is
   * not a review; any other failure to read the run throws, so the guard refuses
   * the call instead of falling back to another policy.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} true when the conversation is a review.
   * @category Tasks
   */
  async isReview(
    sessionId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    await this.logCtx(args, "isReview", true);
    const id = String(sessionId ?? "");
    if (!id) return false;
    const session = await this.sessionOf(id, ...args);
    if (!session?.taskId) return false;
    let view: AgenticRunView | undefined;
    try {
      view = await this.deps.runs.get(id, ...args);
    } catch (error: unknown) {
      const notFound =
        (error instanceof HarnessError && error.code === 404) ||
        (error as { agenticCode?: string } | undefined)?.agenticCode ===
          "NOT_FOUND";
      if (notFound) return false;
      throw error;
    }
    return view?.role === "review";
  }

  /**
   * @description Whether a conversation is the one of a task still at work, or has an open talk it asked
   * @summary The rule of `SessionAutoArchiveService.useKeep`: a conversation
   * with a task that is not `done` nor `cancelled`, or with an open talk it
   * asked, is not archived by age.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} true when an open task or an open talk has this conversation.
   * @category Tasks
   */
  async hasOpenTask(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (!sessionId) return false;
    const tasks = await this.deps.tasks.list(
      { kinds: ["work", "code", "talk"] },
      ...args
    );
    return tasks.some(
      (task) =>
        task.status !== "done" &&
        task.status !== "cancelled" &&
        (task.sessionId === sessionId ||
          (task.kind === "talk" && task.requesterSessionId === sessionId))
    );
  }

  /**
   * @description Say something to who works on a task
   * @summary The one way the program speaks to the agent of a task or to the
   * lead of its main task, in the queue of the task. An agent with a run gets
   * `continueRun`; the main task of a lead gets a turn whose text names the task
   * and asks for a subtask; a task given to a workflow starts a new run from its
   * first block, the text of the thread in the run's input. In all of them the
   * task goes to `in_progress` (or the status
   * the caller gives) with a new `flow-` holder in the same settle. A task
   * `done` or `cancelled`, a conversation that is gone or being deleted, a busy
   * run and a task that nothing can receive deliver nothing. A task the person
   * stopped delivers nothing for an order that is not the person's: the row
   * waits and a `held` row is left in the thread.
   * @param {string} taskId - the task.
   * @param {string} text - what the agent reads.
   * @param {string} messageId - id of the durable user message, `task-message-<row id>`.
   * @param {{ status?: TaskStatus; by?: string; plain?: true }} [order] - status the task takes
   * (`in_progress` when absent), who asks (`person`, an agent id or `program`) and `plain`,
   * which gives the lead the text alone, with no wrapper around it.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} whether it was handed to a run or a lead turn;
   * a row kept for a paused agent answers false and is told after the resume.
   * @category Tasks
   */
  async tell(
    taskId: string,
    text: string,
    messageId: string,
    order: { status?: TaskStatus; by?: string; plain?: true } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    await this.logCtx(args, "tell", true);
    const id = String(taskId ?? "");
    const outcome = await this.enqueueTask(id, () =>
      this.tellNow(id, text, messageId, order, ...args)
    );
    return outcome === "delivered";
  }

  /**
   * @description How many messages wait for the agent of a task
   * @summary Counts the waiting rows of the thread (`message`, `verdict`,
   * `check` and `answer` after the last row told, plus a row a `held` status
   * row names) of a task the person stopped or whose project starts nothing
   * now; a task a person or an agent stopped with `stoppedBy: "agent"` holds
   * nothing and answers 0.
   * @param {string} taskId - the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<number>} how many messages wait for the agent.
   * @category Tasks
   */
  async heldOf(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    await this.logCtx(args, "heldOf", true);
    const id = String(taskId ?? "");
    if (!id) return 0;
    const task = await this.deps.tasks
      .get(id, ...args)
      .catch(() => undefined);
    if (!task || task.stoppedBy === "agent") return 0;
    return (await this.waitingMessages(task, ...args)).length;
  }

  /**
   * @description Stop the agent of a task and keep the task
   * @summary In the queue of the task: refuses `409` "Nothing of this task is
   * running" when the agent's run is not active (a review, a setup or the checks
   * at work are not the agent: Cancel is the way), and `409` for a task given to
   * a workflow: cancel the task, or the run in the workflow; cancels the run, settles the
   * task `blocked` with no notice, `holder` clear and `stoppedBy` `person` or
   * `agent` (the waiting keeps the `messageId` of an open question), writes a
   * `status` row with who stopped it and the reason and, when an agent stopped
   * it and rows wait, tells them all at once. Never a cancel: the folder, the
   * branch, the thread and the tasks below go on.
   * @param {string} taskId - the task.
   * @param {TaskOrder & { reason?: string }} order - who stops it and why.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the blocked task.
   * @throws {TaskTransitionError} (409) when nothing of this task is running, or when the task is a workflow's.
   * @category Tasks
   */
  async stop(
    taskId: string,
    order: TaskOrder & { reason?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "stop", true);
    const id = String(taskId ?? "");
    const stopped = await this.enqueueTask(id, () =>
      this.stopNow(id, order, ...args)
    );
    await this.resumeFolderWaiters(id, ...args);
    void this.follow(this.next(...args));
    return stopped;
  }

  /**
   * @description Start again what waited for an agent that is no longer paused
   * @summary Called by the listener of `AgentProfileService.onPause` with
   * `paused: false`, and by `recover` for each agent that is not paused. Each
   * task waiting on the pause of this agent: `todo` waits on nothing and goes
   * back to the choosing queue; `in_review` starts its review again; `blocked`
   * with no `stoppedBy` and rows waiting is told once with `You were paused and
   * go on now.` and those rows, else it starts through the path of `retry` with
   * `by: "program"`, its attempts kept. A lead of this agent whose last turn was
   * cut and that has no text of a cut after it has its open main task settled
   * `in_progress` (when it waits for the pause) and one turn with the cut text
   * and what waited. Then the choosing queue runs, and each requester with a due
   * notice whose agent is this one is woken. One conditional write claims each
   * thing, so two calls start each thing once.
   * @param {string} agentId - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once every release was asked.
   * @category Tasks
   */
  async agentResumed(
    agentId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const id = String(agentId ?? "");
    if (!id) return;
    await this.logCtx(args, "agentResumed", true);
    await this.releaseUponResume(id, true, ...args);
  }

  /**
   * Starts again what waited for the agent of {@link agentResumed}; `runNext`
   * runs the choosing queue after it, skipped when `recover` runs it once for
   * every agent.
   * @private
   */
  private async releaseUponResume(
    id: string,
    runNext: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (await this.heldByPause(id, ...args)) return;
    const tasks = await this.deps.tasks.list({}, ...args);
    const waiting = tasks.filter(
      (task) => task.waiting?.on === "paused" && task.waiting?.who === id
    );
    const cutMains = new Set<string>();
    const leads: Array<{
      session: Session;
      main: TaskView;
      cut: { id: string; rowId: string; seq: number; twice: boolean; text: string };
    }> = [];
    if (typeof this.deps.sessions.listSessions === "function") {
      const sessions = await this.deps.sessions.listSessions(...args);
      for (const session of sessions) {
        if (!session.orchestration || session.agentProfileId !== id) continue;
        if (this.deps.sessions.isTurnRunning?.(session.sessionId)) continue;
        const main = tasks.find(
          (task) =>
            !task.parentId &&
            task.sessionId === session.sessionId &&
            task.status !== "done" &&
            task.status !== "cancelled"
        );
        if (!main) continue;
        const history = await this.historyOf(session.sessionId, ...args);
        const last = lastTurnStart(history);
        if (!last) continue;
        const events = history.slice(last.index + 1);
        if (events.some((event) => event.type === "turn/end")) continue;
        const cut = await this.cutInfo(
          main,
          session.sessionId,
          history,
          events,
          ...args
        );
        if (
          history.some(
            (event) =>
              event.type === "user/message" && event.payload?.id === cut.id
          )
        ) {
          continue;
        }
        cutMains.add(main.id);
        leads.push({ session, main, cut });
      }
    }
    for (const task of waiting) {
      if (cutMains.has(task.id)) continue;
      await this.enqueueTask(task.id, async () => {
        const fresh = await this.deps.tasks
          .get(task.id, ...args)
          .catch(() => undefined);
        if (
          !fresh ||
          fresh.waiting?.on !== "paused" ||
          fresh.waiting?.who !== id
        ) {
          return;
        }
        if (await this.heldByPause(id, ...args)) return;
        if (fresh.status === "todo") {
          try {
            await this.deps.tasks.settle(
              task.id,
              { waiting: null },
              ...args
            );
          } catch (error: unknown) {
            if (!(error instanceof TaskTransitionError)) throw error;
          }
          return;
        }
        if (fresh.status === "in_review") {
          await this.resumeReview(fresh, ...args);
          return;
        }
        if (fresh.status === "blocked" && !fresh.stoppedBy) {
          const rows = await this.waitingMessages(fresh, ...args);
          if (rows.length > 0) {
            const text = await this.releaseTextWith(
              "You were paused and go on now.",
              "This waited for you while you were paused, in the order it was said:",
              rows,
              ...args
            );
            const last = rows[rows.length - 1];
            await this.tellNow(
              task.id,
              text,
              `task-message-${last.id}`,
              { status: "in_progress", by: "program" },
              ...args
            );
            return;
          }
          try {
            await this.deps.tasks.settle(
              task.id,
              { waiting: null, holder: null },
              ...args
            );
          } catch (error: unknown) {
            if (!(error instanceof TaskTransitionError)) throw error;
          }
          const ready = await this.deps.tasks.get(task.id, ...args);
          if (
            ready.status === "blocked" ||
            ready.status === "todo" ||
            ready.status === "in_review"
          ) {
            await this.startNow(task.id, { by: "program" }, ...args);
          }
        }
      });
    }
    for (const lead of leads) {
      await this.enqueueTask(lead.main.id, async () => {
        const fresh = await this.deps.tasks
          .get(lead.main.id, ...args)
          .catch(() => undefined);
        if (
          !fresh ||
          fresh.status === "done" ||
          fresh.status === "cancelled"
        ) {
          return;
        }
        if (await this.heldByPause(id, ...args)) return;
        if (fresh.waiting?.on === "paused" && fresh.waiting?.who === id) {
          try {
            await this.deps.tasks.settle(
              fresh.id,
              { status: "in_progress", holder: null, waiting: null },
              ...args
            );
          } catch (error: unknown) {
            if (!(error instanceof TaskTransitionError)) throw error;
          }
        }
        const rows = await this.waitingMessages(fresh, ...args);
        const form = rows.length
          ? await this.releaseForm(
              "This waited for you while you were paused, in the order it was said:",
              rows,
              ...args
            )
          : "";
        const text = form ? `${lead.cut.text}\n\n${form}` : undefined;
        const turnId =
          rows.length > 0
            ? `task-message-${rows[rows.length - 1].id}`
            : lead.cut.id;
        if (this.deps.sessions.isTurnRunning?.(lead.session.sessionId)) return;
        const current = await this.historyOf(lead.session.sessionId, ...args);
        if (
          current.some(
            (event) =>
              event.type === "user/message" &&
              (event.payload?.id === turnId ||
                event.payload?.id === lead.cut.id)
          )
        ) {
          return;
        }
        const lastStart = lastTurnStart(current);
        if (lastStart && lastStart.seq > lead.cut.seq) return;
        await this.continueCutLead(
          lead.session.sessionId,
          fresh,
          lead.cut,
          { ...(text ? { text } : {}), id: turnId },
          ...args
        );
      });
    }
    if (runNext) await this.next(...args);
    const freshTasks = await this.deps.tasks.list({}, ...args);
    const requesters = new Set<string>();
    for (const task of freshTasks) {
      if (task.notice === "due" && task.requesterSessionId) {
        requesters.add(task.requesterSessionId);
      }
    }
    for (const requester of requesters) {
      if (this.deps.sessions.isClosing?.()) return;
      const session = await this.sessionOf(requester, ...args).catch(
        () => undefined
      );
      if (session?.agentProfileId !== id) continue;
      await this.wake(requester, ...args);
    }
  }

  /** Starts the review of an `in_review` task again, once its reviewer is free. */
  private async resumeReview(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    let rules: TeamRules | undefined;
    if (task.teamId && this.deps.hierarchies) {
      rules = await this.rulesFor(task, ...args);
    }
    const isMain = !task.parentId;
    const reviewerId = rules
      ? rules.reviewerOf(isMain ? rules.leadAgentId : task.agentProfileId ?? "")
      : undefined;
    const info = reviewerId ? await this.reviewInfo(task, ...args) : undefined;
    if (
      !rules ||
      !reviewerId ||
      !info ||
      info.change.empty ||
      info.noReview === "no-change"
    ) {
      try {
        await this.deps.tasks.settle(task.id, { waiting: null }, ...args);
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    await this.startReview(task, rules, reviewerId, info, {}, ...args);
  }

  /**
   * @description Put a message of the person or of the lead in the thread of a task
   * @summary Stores the row, then tells the agent at once when the task ran
   * before, is open and its agent does not work, and the lead at once for the
   * open main task when no lead turn runs; otherwise the row waits and `ended`
   * or `promptOf` deliver it later. A task that never ran answers
   * `when it starts`; so does a task given to a workflow, whose next run takes
   * the stored row in its input. A busy run, a busy lead turn or a closed task leaves the
   * row waiting. A person writing to a task he stopped releases it in one turn
   * with his text first and the rows that waited after it; a message for a task
   * the person stopped answers `held`; a message of an agent to a task of a
   * paused or archived project also answers `held`. A cancelled task delivers nothing. A
   * message of an agent to a task with an open question is refused with
   * "It waits for an answer: use task_answer."; a message of the person waits
   * for the answer.
   * @param {string} taskId - the task.
   * @param {{ author: string; text: string }} input - who says it and what.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ row: TaskMessageView; delivered: "now" | "when its turn ends" | "when it starts" | "held" }>} the stored row and when it reaches the agent.
   * @category Tasks
   */
  async message(
    taskId: string,
    input: { author: string; text: string },
    ...args: MaybeContextualArg<any>
  ): Promise<{
    row: TaskMessageView;
    delivered: "now" | "when its turn ends" | "when it starts" | "held" | "kept";
    note?: string;
  }> {
    await this.logCtx(args, "message", true);
    const id = String(taskId ?? "");
    const current = await this.deps.tasks.get(id, ...args);
    this.assertCard(current);
    await this.refusedByProject(current, { by: input.author }, ...args);
    if (
      input?.author !== "person" &&
      (await this.hasOpenQuestion(id, ...args))
    ) {
      throw new TaskError("It waits for an answer: use task_answer.");
    }
    const row = await this.deps.tasks.say(
      { taskId: id, kind: "message", author: input.author, text: input.text },
      ...args
    );
    return this.enqueueTask(id, () =>
      this.messageNow(id, row, input, ...args)
    );
  }

  /** The body of {@link TaskFlowService.message}, already in the queue of the task. */
  private async messageNow(
    taskId: string,
    row: TaskMessageView,
    input: { author: string; text: string },
    ...args: MaybeContextualArg<any>
  ): Promise<{
    row: TaskMessageView;
    delivered: "now" | "when its turn ends" | "when it starts" | "held" | "kept";
    note?: string;
  }> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.workflowId) return { row, delivered: "when it starts" };
    if (await this.hasOpenQuestion(taskId, ...args)) {
      return { row, delivered: "when its turn ends" };
    }
    if (task.holder && this.programHolder(task.holder)) {
      return { row, delivered: "when its turn ends" };
    }
    const leadMain =
      !task.runId && task.sessionId
        ? await this.isLeadMain(task, ...args)
        : false;
    if (!task.runId && !leadMain) return { row, delivered: "when it starts" };
    if (
      task.status === "done" ||
      task.status === "cancelled" ||
      (task.runId && (await this.runActive(task, ...args))) ||
      (leadMain &&
        task.sessionId &&
        Boolean(this.deps.sessions.isTurnRunning?.(task.sessionId)))
    ) {
      return { row, delivered: "when its turn ends" };
    }
    if (input.author === "person" && task.stoppedBy === "person") {
      const delivered = await this.releaseStopped(
        task,
        input.text,
        row,
        ...args
      );
      return {
        row,
        delivered: delivered ? "now" : "when its turn ends",
      };
    }
    if (task.stoppedBy === "agent") {
      const waiting = await this.waitingMessages(task, ...args);
      const text =
        waiting.length > 1
          ? waiting.map((entry) => entry.text).join("\n\n")
          : input.text;
      const last = waiting[waiting.length - 1] ?? row;
      const outcome = await this.tellNow(
        taskId,
        text,
        `task-message-${last.id}`,
        { by: input.author },
        ...args
      );
      if (outcome === "held") return { row, delivered: "held" };
      if (outcome === "kept") {
        return { row, delivered: "kept", note: await this.keptNote(task, ...args) };
      }
      return {
        row,
        delivered: outcome === "delivered" ? "now" : "when its turn ends",
      };
    }
    const outcome = await this.tellNow(
      taskId,
      input.text,
      `task-message-${row.id}`,
      { by: input.author },
      ...args
    );
    if (outcome === "held") return { row, delivered: "held" };
    if (outcome === "kept") {
      return { row, delivered: "kept", note: await this.keptNote(task, ...args) };
    }
    return {
      row,
      delivered: outcome === "delivered" ? "now" : "when its turn ends",
    };
  }

  /**
   * @description Ask for a decision a conversation of a task cannot take alone
   * @summary Only from a conversation with a `taskId`, or from the lead about its open main
   * task. Stores a `question` row (`question-<uuid>`) with its options and recommendation,
   * settles the task `in_review` with `waiting` on the target (keeping its holder), and wakes
   * an agent target by the path of the wake. A second open question on the task is refused.
   * @param {string} sessionId - the conversation that asks.
   * @param {TaskAskRequest} request - the question, its options, recommendation and target.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ asked: string; to: string }>} the row id and the resolved target.
   * @throws {TaskError} (400) when the request or the target is refused.
   * @throws {TaskTransitionError} (409) when the task cannot take a question.
   * @category Tasks
   */
  async ask(
    sessionId: string,
    request: TaskAskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ asked: string; to: string }> {
    await this.logCtx(args, "ask", true);
    const sessionIdValue = String(sessionId ?? "");
    const session = await this.deps.sessions.getSession(
      sessionIdValue,
      ...args
    );
    let task: TaskView | undefined;
    let callerAgentId: string;
    let rules: TeamRules | undefined;
    if (session.taskId) {
      task = await this.deps.tasks.get(session.taskId, ...args);
      if (task.status === "done" || task.status === "cancelled") {
        throw new TaskTransitionError("This task is closed");
      }
      callerAgentId =
        task.agentProfileId ?? session.agentProfileId ?? "program";
      if (task.teamId && this.deps.hierarchies) {
        rules = await this.rulesFor(task, ...args);
        if (!rules) throw new TaskError("The team of this task was deleted");
      }
    } else if (session.orchestration) {
      if (!this.deps.hierarchies) {
        throw new TaskError("Only an agent of a team may ask");
      }
      rules = await this.deps.hierarchies.rulesOf(
        session.orchestration.teamId,
        ...args
      );
      const tasks = await this.deps.tasks.list({}, ...args);
      task = tasks.find(
        (entry) =>
          !entry.parentId &&
          entry.sessionId === sessionIdValue &&
          entry.status !== "done" &&
          entry.status !== "cancelled"
      );
      if (!task) throw new TaskError("There is no open task to ask about");
      callerAgentId = rules.leadAgentId;
    } else {
      throw new TaskError("There is no open task to ask about");
    }
    const taskId = task.id;
    return this.enqueueTask(taskId, () =>
      this.askNow(
        taskId,
        request,
        callerAgentId,
        rules,
        ...args
      )
    );
  }

  /** The body of {@link TaskFlowService.ask}, already in the queue of the task. */
  private async askNow(
    taskId: string,
    request: TaskAskRequest,
    callerAgentId: string,
    rules: TeamRules | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ asked: string; to: string }> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.status === "done" || task.status === "cancelled") {
      throw new TaskTransitionError("This task is closed");
    }
    const settings = this.settings();
    if (!request || typeof request !== "object") {
      throw new TaskError("A question is required");
    }
    const question =
      typeof request.question === "string" ? request.question.trim() : "";
    if (!question.length || question.length > 4000) {
      throw new TaskError("question must be between 1 and 4000 characters");
    }
    const rawOptions = request.options === undefined ? [] : request.options;
    if (!Array.isArray(rawOptions)) {
      throw new TaskError("options must be a list");
    }
    if (rawOptions.length > 6) {
      throw new TaskError("A question takes at most 6 options");
    }
    const options: TaskQuestionOption[] = [];
    for (const raw of rawOptions) {
      if (!raw || typeof raw !== "object") {
        throw new TaskError("Each option must be an object");
      }
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      if (!label.length || label.length > 240) {
        throw new TaskError("Each option needs a label");
      }
      if (options.some((option) => option.label === label)) {
        throw new TaskError(`duplicate option label "${label}"`);
      }
      if (
        raw.consequence !== undefined &&
        typeof raw.consequence !== "string"
      ) {
        throw new TaskError("consequence must be a string");
      }
      if (raw.estimate !== undefined && typeof raw.estimate !== "string") {
        throw new TaskError("estimate must be a string");
      }
      const consequence =
        typeof raw.consequence === "string" && raw.consequence.trim().length
          ? raw.consequence.trim()
          : undefined;
      if (consequence && consequence.length > 500) {
        throw new TaskError("consequence must be at most 500 characters");
      }
      const estimate =
        typeof raw.estimate === "string" && raw.estimate.trim().length
          ? raw.estimate.trim()
          : undefined;
      if (estimate && estimate.length > 500) {
        throw new TaskError("estimate must be at most 500 characters");
      }
      options.push({
        label,
        ...(consequence ? { consequence } : {}),
        ...(estimate ? { estimate } : {}),
      });
    }
    let recommendation: string | undefined;
    if (request.recommendation !== undefined) {
      if (
        typeof request.recommendation !== "string" ||
        !options.some((option) => option.label === request.recommendation)
      ) {
        throw new TaskError("recommendation must be one of the labels");
      }
      recommendation = request.recommendation;
    }
    let followAt: number | undefined;
    if (request.followAfterMinutes !== undefined) {
      if (!recommendation) {
        throw new TaskError("followAfterMinutes needs a recommendation");
      }
      const minutes = request.followAfterMinutes;
      if (
        typeof minutes !== "number" ||
        !Number.isInteger(minutes) ||
        minutes < 5 ||
        minutes > 1440
      ) {
        throw new TaskError("followAfterMinutes must be between 5 and 1440");
      }
      followAt = Date.now() + minutes * 60_000;
    }
    const thread = await this.deps.tasks.wholeThread(task.id, ...args);
    const open = openQuestionRows(thread)[0];
    if (open) throw new TaskError(`Your question ${open.id} still waits`);
    const profiles =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const callNames = agentCallNames(profiles);
    const byCallName = new Map<string, string>();
    for (const [agentId, name] of callNames) byCallName.set(name, agentId);
    const requester = await this.requesterAgentOf(task, rules, ...args);
    const requesterAgentId =
      requester && requester !== callerAgentId ? requester : undefined;
    let to: string;
    if (request.to === undefined || request.to === null || request.to === "") {
      to = requesterAgentId ?? "person";
    } else if (typeof request.to !== "string") {
      throw new TaskError("to must be person or the call name of an agent");
    } else if (request.to === "person") {
      to = "person";
    } else {
      const resolved = byCallName.get(request.to);
      if (!resolved) throw new TaskError(`Unknown agent: ${request.to}`);
      to = resolved;
    }
    const decision = mayTalk(
      rules,
      settings.talk,
      { agentId: callerAgentId, requesterAgentId },
      to
    );
    if (!decision.allowed) {
      const labels = decision.targets.map((id) =>
        id === "person" ? "person" : callNames.get(id) ?? id
      );
      throw new TaskError(`You may ask: ${labels.join(", ")}`);
    }
    const row = await this.deps.tasks.say(
      {
        id: `question-${randomUUID()}`,
        taskId: task.id,
        kind: "question",
        author: callerAgentId,
        text: question,
        question: {
          to,
          options,
          ...(recommendation ? { recommendation } : {}),
          ...(followAt ? { followAt } : {}),
        },
      },
      ...args
    );
    await this.deps.tasks.settle(
      task.id,
      {
        status: "in_review",
        waiting: {
          on: to === "person" ? "person" : "agent",
          who: to,
          why: question.slice(0, 200),
          messageId: row.id,
        },
      },
      ...args
    );
    await this.routeQuestion(task, row, to, false, ...args);
    if (followAt) this.follow(this.armFollow(...args));
    return { asked: row.id, to };
  }

  /**
   * @description Answer an open question of a task
   * @summary At least one of `option` or `text`; `option` must be a label. Only the
   * person or the agent named may answer. Closes the question, stores an `answer` row and
   * wakes the agent that asked with `Answer to your question "<text>": <answer>` (the lead
   * alone, with no wrapper). While the agent still works nothing is told and the status
   * stays; the end of its turn tells it. On a task the person stopped, the person's answer
   * releases it in one turn with the answer first, and any other answer stays held with the
   * task blocked and no `messageId`. The row of the program's own answer follows the
   * recommendation after its time.
   * @param {string} taskId - the task of the question.
   * @param {string} messageId - the row of the question.
   * @param {TaskAnswerRequest} input - what was answered and by whom.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ answered: true }>} always true when accepted.
   * @throws {TaskNotFoundError} (404) when the row is unknown.
   * @throws {TaskError} (400) for a missing or invalid answer.
   * @throws {TaskTransitionError} (409) when the question was already answered or by is not allowed.
   * @category Tasks
   */
  async answer(
    taskId: string,
    messageId: string,
    input: TaskAnswerRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ answered: true }> {
    await this.logCtx(args, "answer", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () =>
      this.answerNow(id, String(messageId ?? ""), input, ...args)
    );
  }

  /** The body of {@link TaskFlowService.answer}, already in the queue of the task. */
  private async answerNow(
    taskId: string,
    messageId: string,
    input: TaskAnswerRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ answered: true }> {
    const task = await this.deps.tasks.get(taskId, ...args);
    const thread = await this.deps.tasks.wholeThread(taskId, ...args);
    const questionRow = thread.find((row) => row.id === messageId);
    if (!questionRow) {
      throw new TaskNotFoundError(
        `Task message "${messageId}" was not found`
      );
    }
    if (questionRow.kind !== "question" || !questionRow.question) {
      throw new TaskError(`Task message "${messageId}" is not a question`);
    }
    if (questionRow.question.answer !== undefined) {
      throw new TaskTransitionError(
        `Task message "${messageId}" was already answered`
      );
    }
    const by = typeof input?.by === "string" ? input.by.trim() : "";
    if (!by) throw new TaskError("by is required");
    const question = questionRow.question;
    if (by !== "person" && by !== "program" && question.to !== by) {
      throw new TaskTransitionError(
        "Only the agent asked or the person may answer this question"
      );
    }
    const option =
      typeof input?.option === "string" && input.option.trim().length
        ? input.option.trim()
        : undefined;
    const text =
      typeof input?.text === "string" && input.text.trim().length
        ? input.text
        : undefined;
    if (!option && !text) {
      throw new TaskError("option or text is required");
    }
    if (option && !question.options.some((entry) => entry.label === option)) {
      throw new TaskError("option must be one of the labels of the question");
    }
    if (text && text.length > 20000) {
      throw new TaskError("text must be at most 20000 characters");
    }
    const value =
      by === "program"
        ? option ?? text!
        : option && text
          ? `${option}\n\n${text}`
          : (option ?? text)!;
    await this.deps.tasks.closeQuestion(
      messageId,
      { answer: value, answeredBy: by },
      ...args
    );
    const answerRow = await this.deps.tasks.say(
      {
        taskId,
        kind: "answer",
        author: by,
        text: by === "program" ? FOLLOWED_ANSWER : value,
        facts: {
          question: messageId,
          ...(option && by !== "program" ? { option } : {}),
        },
      },
      ...args
    );
    const leadMain =
      !task.runId && task.sessionId
        ? await this.isLeadMain(task, ...args)
        : false;
    const order = {
      status: "in_progress" as TaskStatus,
      by,
      ...(leadMain ? { plain: true as const } : {}),
    };
    const messageIdForAnswer = `task-message-${answerRow.id}`;
    if (task.stoppedBy === "person") {
      if (by === "person") {
        const fresh = await this.deps.tasks.get(taskId, ...args);
        const waiting = await this.waitingMessages(fresh, ...args);
        const others = waiting.filter((row) => row.id !== answerRow.id);
        const first = `Answer to your question "${questionRow.text}": ${value}`;
        const answerText = await this.releaseText(first, others, ...args);
        await this.tellNow(
          taskId,
          answerText,
          messageIdForAnswer,
          { status: "in_progress", by: "person", ...(leadMain ? { plain: true as const } : {}) },
          ...args
        );
      } else {
        await this.park(
          taskId,
          {
            waiting: {
              on: "person",
              who: "person",
              why: task.waiting?.why ?? "Stopped by the person",
            },
          },
          ...args
        );
      }
      return { answered: true };
    }
    const working = task.runId
      ? await this.runActive(task, ...args)
      : leadMain && task.sessionId
        ? Boolean(this.deps.sessions.isTurnRunning?.(task.sessionId))
        : false;
    if (working) return { answered: true };
    await this.deps.tasks.settle(
      taskId,
      { status: "in_progress", waiting: null },
      ...args
    );
    const tell = `Answer to your question "${questionRow.text}": ${value}`;
    await this.tellNow(
      taskId,
      tell,
      messageIdForAnswer,
      order,
      ...args
    );
    this.follow(this.armFollow(...args));
    return { answered: true };
  }

  /** The requester's agent of a task, when the request came from an agent conversation. */
  private async requesterAgentOf(
    task: TaskView,
    rules: TeamRules | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (!task.requesterSessionId) return undefined;
    const session = await this.sessionOf(task.requesterSessionId, ...args);
    if (!session) return undefined;
    return session.orchestration
      ? rules?.leadAgentId ?? session.agentProfileId
      : session.agentProfileId;
  }

  /** The task at the top of the parent chain of one task. */
  private mainRootOf(
    tasks: readonly TaskView[],
    task: TaskView
  ): TaskView {
    const byId = new Map(tasks.map((entry) => [entry.id, entry]));
    let current = byId.get(task.id) ?? task;
    const seen = new Set<string>();
    while (current.parentId && byId.has(current.parentId) && !seen.has(current.id)) {
      seen.add(current.id);
      current = byId.get(current.parentId)!;
    }
    return current;
  }

  /** Every open question row of the given tasks. */
  private async openQuestionsByTask(
    tasks: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<Array<{ task: TaskView; row: TaskMessageView }>> {
    const out: Array<{ task: TaskView; row: TaskMessageView }> = [];
    for (const task of tasks) {
      if (task.status === "done" || task.status === "cancelled") continue;
      const thread = await this.deps.tasks
        .wholeThread(task.id, ...args)
        .catch(() => []);
      for (const row of openQuestionRows(thread)) out.push({ task, row });
    }
    return out;
  }

  /**
   * Wakes who must answer a question to an agent: the lead, or the agent of an
   * `in_progress` task of the same main task. At rest it is woken at once; at work
   * it waits for the end of its turn. With no such task the question goes to who
   * gave the work, and a row of `status` says so.
   */
  private async routeQuestion(
    task: TaskView,
    row: TaskMessageView,
    target: string,
    fromRequester: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (target === "person") return;
    const tasks = await this.deps.tasks.list({}, ...args);
    const root = this.mainRootOf(tasks, task);
    const rules =
      task.teamId && this.deps.hierarchies
        ? await this.rulesFor(task, ...args)
        : undefined;
    if (rules && target === rules.leadAgentId && root.sessionId) {
      const leadSession = await this.sessionOf(root.sessionId, ...args);
      if (leadSession?.orchestration) {
        await this.deliverQuestionToLead(
          task,
          row,
          root.sessionId,
          rules.leadAgentId,
          ...args
        );
        return;
      }
    }
    const targetTask = rules?.leadAgentId === target
      ? undefined
      : tasks.find(
          (entry) =>
            entry.id !== task.id &&
            entry.agentProfileId === target &&
            entry.status === "in_progress" &&
            Boolean(entry.runId) &&
            this.mainRootOf(tasks, entry).id === root.id
        );
    if (!targetTask) {
      const requester = await this.requesterAgentOf(task, rules, ...args);
      const next =
        requester && requester !== row.author && requester !== target
          ? requester
          : "person";
      if (fromRequester || next === target) {
        await this.redirectQuestionTo(
          task,
          row,
          "person",
          "The agent has no task at work: the question goes to the person",
          ...args
        );
        return;
      }
      const profiles =
        typeof this.deps.profiles.list === "function"
          ? await this.deps.profiles.list(...args)
          : [];
      const callNames = agentCallNames(profiles);
      const label = next === "person" ? "person" : callNames.get(next) ?? next;
      const updated = await this.redirectQuestionTo(
        task,
        row,
        next,
        `The agent is not at work: the question goes to ${label}`,
        ...args
      );
      await this.routeQuestion(task, updated, next, true, ...args);
      return;
    }
    const active = await this.runActive(targetTask, ...args);
    if (active) return;
    const askedId = `${row.id}-asked`;
    const history = targetTask.sessionId
      ? await this.historyOf(targetTask.sessionId, ...args).catch(() => [])
      : [];
    const asked = history.some(
      (event) =>
        event.type === "user/message" && event.payload?.id === askedId
    );
    if (asked) {
      await this.redirectQuestionTo(
        task,
        row,
        "person",
        "The agent did not answer: the question goes to the person",
        ...args
      );
      return;
    }
    const outcome = await this.enqueueTask(targetTask.id, () =>
      this.tellNow(
        targetTask.id,
        questionMessageText(task.title, row),
        askedId,
        { status: "in_progress", by: "program" },
        ...args
      )
    );
    if (outcome === "delivered" || outcome === "kept" || fromRequester) return;
    const requester = await this.requesterAgentOf(task, rules, ...args);
    const next =
      requester && requester !== row.author && requester !== target
        ? requester
        : "person";
    const profiles =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const callNames = agentCallNames(profiles);
    const label = next === "person" ? "person" : callNames.get(next) ?? next;
    const updated = await this.redirectQuestionTo(
      task,
      row,
      next,
      `The agent cannot answer: the question goes to ${label}`,
      ...args
    );
    await this.routeQuestion(task, updated, next, true, ...args);
  }

  /** Starts a lead turn with the question message when the lead rests; at work it waits for the turn end. */
  private async deliverQuestionToLead(
    task: TaskView,
    row: TaskMessageView,
    leadSessionId: string,
    leadAgentId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.deps.sessions.isTurnRunning?.(leadSessionId)) return;
    const askedId = `${row.id}-asked`;
    const held = await this.heldByPause(leadAgentId, ...args);
    if (held) {
      const tasks = await this.deps.tasks.list({}, ...args);
      const root = this.mainRootOf(tasks, task);
      await this.keepForPause(
        root,
        questionMessageText(task.title, row),
        askedId,
        held,
        leadAgentId,
        ...args
      );
      return;
    }
    await startLeadTurn(
      this.deps,
      leadSessionId,
      questionMessageText(task.title, row),
      askedId,
      { kind: "task", taskId: task.id },
      {
        inputGuard: async () => {
          const thread = await this.deps.tasks
            .wholeThread(task.id, ...args)
            .catch(() => []);
          const current = thread.find((entry) => entry.id === row.id);
          return Boolean(
            current?.question &&
              current.question.answer === undefined &&
              current.question.to === leadAgentId
          );
        },
      },
      ...args
    );
  }

  /** Changes where an open question waits and says so in a status row. */
  private async redirectQuestionTo(
    task: TaskView,
    row: TaskMessageView,
    to: string,
    why: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView> {
    const updated = await this.deps.tasks.redirectQuestion(
      row.id,
      to,
      ...args
    );
    await this.deps.tasks.settle(
      task.id,
      {
        waiting: {
          on: to === "person" ? "person" : "agent",
          who: to,
          why: row.text.slice(0, 200),
          messageId: row.id,
        },
      },
      ...args
    );
    await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "status",
        author: "program",
        text: why,
      },
      ...args
    );
    return updated;
  }

  /** Questions addressed to the lead of a resting lead conversation: deliver one or pass it to the person. */
  private async leadQuestions(
    session: Session,
    requester: string,
    above: TaskView | undefined,
    tasks: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (!session?.orchestration || !above || !this.deps.hierarchies) {
      return false;
    }
    if (this.deps.sessions.isTurnRunning?.(requester)) return false;
    let rules: TeamRules;
    try {
      rules = await this.deps.hierarchies.rulesOf(
        session.orchestration.teamId,
        ...args
      );
    } catch {
      return false;
    }
    const leadId = rules.leadAgentId;
    const root = this.mainRootOf(tasks, above);
    const entries = await this.openQuestionsByTask(
      tasks.filter((entry) => this.mainRootOf(tasks, entry).id === root.id),
      ...args
    );
    const history = await this.historyOf(requester, ...args);
    const stored = new Set<string>();
    for (const event of history) {
      if (
        event.type === "user/message" &&
        typeof event.payload?.id === "string"
      ) {
        stored.add(event.payload.id);
      }
    }
    for (const entry of entries) {
      if (entry.row.question?.to !== leadId) continue;
      const askedId = `${entry.row.id}-asked`;
      if (!stored.has(askedId)) {
        const held = await this.heldByPause(leadId, ...args);
        if (held) {
          await this.keepForPause(
            above,
            questionMessageText(entry.task.title, entry.row),
            askedId,
            held,
            leadId,
            ...args
          );
          return true;
        }
        await startLeadTurn(
          this.deps,
          requester,
          questionMessageText(entry.task.title, entry.row),
          askedId,
          { kind: "task", taskId: entry.task.id },
          {
            inputGuard: async () => {
              const thread = await this.deps.tasks
                .wholeThread(entry.task.id, ...args)
                .catch(() => []);
              const current = thread.find(
                (row) => row.id === entry.row.id
              );
              return Boolean(
                current?.question &&
                  current.question.answer === undefined &&
                  current.question.to === leadId
              );
            },
          },
          ...args
        );
        return true;
      }
      await this.redirectQuestionTo(
        entry.task,
        entry.row,
        "person",
        "The agent did not answer: the question goes to the person",
        ...args
      );
      return true;
    }
    return false;
  }

  /**
   * Questions addressed to the agent of a task whose turn ended: delivers one not yet
   * read (true, so its end stops there) or passes one already read to the person.
   */
  private async answerQuestionsAtEnd(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (!task.agentProfileId || !task.sessionId) return false;
    const tasks = await this.deps.tasks.list({}, ...args);
    const root = this.mainRootOf(tasks, task);
    const entries = await this.openQuestionsByTask(
      tasks.filter((entry) => this.mainRootOf(tasks, entry).id === root.id),
      ...args
    );
    if (!entries.length) return false;
    const history = await this.historyOf(task.sessionId, ...args).catch(
      () => []
    );
    const stored = new Set<string>();
    for (const event of history) {
      if (
        event.type === "user/message" &&
        typeof event.payload?.id === "string"
      ) {
        stored.add(event.payload.id);
      }
    }
    for (const entry of entries) {
      if (entry.row.question?.to !== task.agentProfileId) continue;
      const askedId = `${entry.row.id}-asked`;
      if (!stored.has(askedId)) {
        const outcome = await this.tellNow(
          task.id,
          questionMessageText(entry.task.title, entry.row),
          askedId,
          { status: "in_progress", by: "program" },
          ...args
        );
        if (outcome === "delivered" || outcome === "kept") return true;
        continue;
      }
      await this.redirectQuestionTo(
        entry.task,
        entry.row,
        "person",
        "The agent did not answer: the question goes to the person",
        ...args
      );
    }
    return false;
  }

  /**
   * Arms the one timer of the nearest recommendation to follow; reads the open
   * questions of the thread rows again, so a restart recovers what was due.
   */
  private async armFollow(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.followStopped) return;
    let tasks: TaskView[];
    try {
      tasks = await this.deps.tasks.list({}, ...args);
    } catch {
      return;
    }
    let nearest: number | undefined;
    for (const entry of await this.openQuestionsByTask(tasks, ...args)) {
      const at = entry.row.question?.followAt;
      if (
        typeof at === "number" &&
        entry.row.question?.recommendation &&
        (nearest === undefined || at < nearest)
      ) {
        nearest = at;
      }
    }
    if (this.followTimer) {
      clearTimeout(this.followTimer);
      this.followTimer = undefined;
    }
    if (nearest === undefined || this.followStopped) return;
    const delay = Math.max(0, nearest - Date.now());
    const timer = setTimeout(() => {
      if (this.followTimer === timer) this.followTimer = undefined;
      this.follow(this.runFollow(...args));
    }, delay);
    if (typeof (timer as { unref?: () => void }).unref === "function") {
      (timer as unknown as { unref: () => void }).unref();
    }
    this.followTimer = timer;
  }

  /** Follows the recommendation of every open question whose time came. */
  private async runFollow(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.followStopped) return;
    let tasks: TaskView[];
    try {
      tasks = await this.deps.tasks.list({}, ...args);
    } catch {
      return;
    }
    const now = Date.now();
    for (const entry of await this.openQuestionsByTask(tasks, ...args)) {
      const at = entry.row.question?.followAt;
      const recommendation = entry.row.question?.recommendation;
      if (typeof at !== "number" || at > now || !recommendation) continue;
      try {
        await this.answer(
          entry.task.id,
          entry.row.id,
          { option: recommendation, by: "program" },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    }
    await this.armFollow(...args);
  }

  /**
   * @description Wake a conversation whose subtasks have notices due
   * @summary Runs in one queue by the conversation until the wake message is
   * stored, never until the turn ends. It starts nothing while the requester
   * works or while a subtask can still move by itself, unless a due task is
   * blocked or asks. The message carries one line for each due task and never
   * the text of a report; its id is `task-wake-` and the SHA-1 of the ids of
   * those tasks with their revisions. A wake already in the log only settles its
   * tasks. When the lead does not work and nothing is due, its main task is read
   * from its last `turn/end` and ends as that turn says.
   * @param {string} requesterSessionId - the conversation that asked for the tasks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once this pass settled.
   * @category Tasks
   */
  async wake(
    requesterSessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.wakePass(requesterSessionId, ...args);
  }

  /** One wake pass, answering whether it started a turn. */
  private async wakePass(
    requesterSessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const requester = String(requesterSessionId ?? "");
    if (!requester) return false;
    return this.serial(this.wakeQueues, requester, () =>
      runWithDeviceOrigin(false, () => this.wakeNow(requester, ...args))
    );
  }

  /**
   * Wakes the requester after a settle took a talk or card's power to move,
   * notifying `session/live` when the wake starts no turn.
   */
  private async wakeAndNotify(
    requesterSessionId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const requester = String(requesterSessionId ?? "");
    if (!requester) return;
    const started = await this.wakePass(requester, ...args).catch(
      () => false
    );
    if (started) return;
    if (this.deps.sessions.isClosing?.()) return;
    await this.notifyIdle(requester, ...args);
  }

  /**
   * @description Move the tasks of a rewound conversation to the new one and wake it
   * @summary The talks of `from` are cancelled, silent, and their due notices
   * settle to `sent`: they answer a message the person took back. Every other
   * task whose `sessionId` or `requesterSessionId` is `from`, open or with a
   * notice `due`, takes `to`; then `wake(to)` runs. It runs in the queue of the
   * wake of `from`, so no wake of the old conversation slips in.
   * @param {string} from - the conversation that was rewound.
   * @param {string} to - the conversation that goes on.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once the tasks moved and the wake of `to` ran.
   * @category Tasks
   */
  async moveRequester(
    from: string,
    to: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "moveRequester", true);
    if (!from || !to || from === to) return;
    await this.serial(this.wakeQueues, from, () =>
      runWithDeviceOrigin(false, async () => {
        await this.conversationClosed(from, {}, ...args);
        const tasks = await this.deps.tasks.list(
          { kinds: ["work", "code"] },
          ...args
        );
        for (const task of tasks) {
          const touches =
            task.sessionId === from || task.requesterSessionId === from;
          if (!touches) continue;
          const ended = task.status === "done" || task.status === "cancelled";
          if (ended && task.notice !== "due") continue;
          const patch: {
            sessionId?: string;
            requesterSessionId?: string;
          } = {};
          if (task.sessionId === from) patch.sessionId = to;
          if (task.requesterSessionId === from) patch.requesterSessionId = to;
          try {
            await this.deps.tasks.settle(task.id, patch, ...args);
          } catch (error: unknown) {
            if (!(error instanceof TaskTransitionError)) throw error;
          }
        }
        await this.wake(to, ...args);
      })
    );
  }

  /**
   * @description Ends what a closed conversation asked
   * @summary Cancels, silent, each open talk this conversation asked, and
   * settles the notices of its talks to `sent`. Called by a Stop (`stop: true`),
   * a main conversation (`agentMain`, with neither `orchestration` nor `taskId`)
   * also marks its open cards `quiet` and settles the due notices of its cards
   * to `sent`, so the end of a card wakes it no more until the person writes
   * again; the Stop of a lead stops its turn alone. The cards a lead or an agent
   * gave are not touched otherwise, and their notices stay as they are.
   * @param {string} sessionId - the conversation that stopped, was archived or was deleted.
   * @param {{ stop?: boolean }} [options] - `stop: true` when a Stop of the person closed its turn.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once done.
   * @category Tasks
   */
  async conversationClosed(
    sessionId: string,
    options: { stop?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const id = String(sessionId ?? "");
    if (!id) return;
    await this.logCtx(args, "conversationClosed", true);
    const raw = await this.deps.sessions
      .getSession(id, ...args)
      .catch(() => undefined);
    const roomConversation = Boolean(raw?.room);
    if (roomConversation) {
      await this.closeRoom(id, "cancelled", ...args);
    }
    const talks = await this.deps.tasks.list(
      { kinds: ["talk"], requesterSessionId: id },
      ...args
    );
    const mine = talks.filter((task) => task.requesterSessionId === id);
    if (!mine.length && !options?.stop && !roomConversation) return;
    for (const task of mine) {
      if (task.status === "done" || task.status === "cancelled") continue;
      await this.enqueueTask(task.id, () =>
        this.cancelNow(
          task.id,
          { by: "program", reason: "The conversation was closed" },
          { silent: true },
          ...args
        )
      );
    }
    const fresh = await this.deps.tasks.list(
      { kinds: ["talk"], requesterSessionId: id },
      ...args
    );
    const due = fresh.filter(
      (task) => task.requesterSessionId === id && task.notice === "due"
    );
    if (due.length) await this.settleNotices(due, ...args);
    if (roomConversation) {
      const cards = await this.deps.tasks.list(
        { kinds: ["work", "code"], requesterSessionId: id },
        ...args
      );
      const dueCards = cards.filter(
        (task) => task.requesterSessionId === id && task.notice === "due"
      );
      if (dueCards.length) await this.settleNotices(dueCards, ...args);
    }
    if (!options?.stop) return;
    const session = await this.sessionOf(id, ...args);
    if (!session || session.orchestration || session.taskId) return;
    const cards = await this.deps.tasks.list(
      { kinds: ["work", "code"], requesterSessionId: id },
      ...args
    );
    const open = cards.filter(
      (task) =>
        task.requesterSessionId === id &&
        task.status !== "done" &&
        task.status !== "cancelled" &&
        task.quiet !== true
    );
    for (const card of open) {
      try {
        await this.deps.tasks.settle(card.id, { quiet: true }, ...args);
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    }
    const dueCards = cards.filter(
      (task) => task.requesterSessionId === id && task.notice === "due"
    );
    if (dueCards.length) await this.settleNotices(dueCards, ...args);
  }

  /**
   * @description The task of a conversation and every task below it
   * @summary For a conversation with `orchestration`, its open main task (a task
   * with no parent whose `sessionId` is this one); for the conversation of a task,
   * that task. The tasks below it follow `parentId` at any depth. A task of no
   * team answers no task below it. A conversation with no task of its own answers
   * the tasks that asked from it (`requesterSessionId`) and everything below them,
   * so a main conversation reads, cancels and lists what it asked.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskBelow>} the caller task and the tasks strictly below it.
   * @category Tasks
   */
  async below(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskBelow> {
    const sessions = this.deps.sessions;
    const session =
      typeof sessions.getSession === "function"
        ? await sessions.getSession(sessionId, ...args).catch((error: unknown) => {
            if (error instanceof HarnessError && error.code === 404) {
              return undefined;
            }
            throw error;
          })
        : undefined;
    if (!session) return { below: [] };
    const tasks = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    let caller: TaskView | undefined;
    if (session.orchestration) {
      caller = tasks.find(
        (task) =>
          !task.parentId &&
          task.sessionId === sessionId &&
          task.status !== "done" &&
          task.status !== "cancelled"
      );
    } else if (session.taskId) {
      caller = await this.deps.tasks
        .get(session.taskId, ...args)
        .catch((error: unknown) => {
          if (error instanceof HarnessError && error.code === 404) {
            return undefined;
          }
          throw error;
        });
      if (!caller?.teamId) {
        return { ...(caller ? { task: caller } : {}), below: [] };
      }
    }
    if (!caller && !session.orchestration && !session.taskId) {
      const roots = tasks.filter((task) => task.requesterSessionId === sessionId);
      if (roots.length === 0) return { below: [] };
      const ids = new Set<string>();
      for (const root of roots) {
        ids.add(root.id);
        for (const item of descendantsOf(tasks, root.id)) ids.add(item.id);
      }
      return { below: tasks.filter((task) => ids.has(task.id)) };
    }
    if (!caller) return { below: [] };
    return { task: caller, below: this.belowOf(caller, tasks, sessionId) };
  }

  /**
   * @description Divide a request of a lead, or of an agent on a team task, into tasks
   * @summary Who calls must be a lead conversation or the conversation of a task
   * with a team. Every check runs before anything is stored: the number of tasks,
   * unique keys and titles, agents under the caller (an agent above it or itself is
   * refused), needs that name keys of the call or ids of siblings, and no circle.
   * A task with an equal title still open under the same parent is answered as it
   * is. A lead with no open main task creates it from `main`.
   * @param {{ sessionId: string }} caller - the conversation that asks.
   * @param {TaskPlanRequest} request - main task and items.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskPlanAnswer>} the main task id and the stored tasks.
   * @throws {TaskError} (400) when the caller or the request is refused.
   * @throws {TaskCycleError} (422) when the needs form a circle.
   * @category Tasks
   */
  async plan(
    caller: { sessionId: string },
    request: TaskPlanRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskPlanAnswer> {
    const session = await this.deps.sessions.getSession(
      caller.sessionId,
      ...args
    );
    const settings = this.settings();
    if (!request || typeof request !== "object" || !Array.isArray(request.tasks)) {
      throw new TaskError("A plan request is required");
    }
    const rawTasks = request.tasks;
    if (rawTasks.length < 1) {
      throw new TaskError("A plan takes at least one task");
    }
    if (rawTasks.length > settings.maxChildren) {
      throw new TaskError(
        `A plan takes at most ${settings.maxChildren} tasks`
      );
    }
    const allTasks = await this.deps.tasks.list({}, ...args);
    const isLead = Boolean(session.orchestration);
    let teamId: string;
    let worktrees: boolean;
    let rules: TeamRules;
    let callerAgentId: string;
    let parentTask: TaskView | undefined;
    if (session.orchestration) {
      teamId = session.orchestration.teamId;
      worktrees = session.orchestration.worktrees;
      if (!this.deps.hierarchies) {
        throw new TaskError("Only an agent of a team may divide work");
      }
      rules = await this.deps.hierarchies.rulesOf(teamId, ...args);
      callerAgentId = rules.leadAgentId;
      parentTask = allTasks.find(
        (task) =>
          !task.parentId &&
          task.sessionId === caller.sessionId &&
          task.status !== "done" &&
          task.status !== "cancelled"
      );
      if (!parentTask && !request.main) {
        throw new TaskError(
          "A main task is required when the lead has no open main task"
        );
      }
    } else if (session.taskId) {
      const task = await this.deps.tasks.get(session.taskId, ...args);
      if (!task.teamId || !task.agentProfileId || !this.deps.hierarchies) {
        throw new TaskError("Only an agent of a team may divide work");
      }
      rules = await this.deps.hierarchies.rulesOf(task.teamId, ...args);
      teamId = task.teamId;
      worktrees = task.worktrees ?? settings.worktrees;
      callerAgentId = task.agentProfileId;
      parentTask = task;
    } else {
      throw new TaskError("Only an agent of a team may divide work");
    }
    const profiles =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const callNames = agentCallNames(profiles);
    const idByCallName = new Map<string, string>();
    for (const [id, name] of callNames) idByCallName.set(name, id);
    const callerAskCode = profiles.find(
      (profile) => profile.id === callerAgentId
    )?.askCode;
    const underIds = rules.under(callerAgentId);
    const underNames = underIds.map((id) => callNames.get(id) ?? id);
    const aboveChain = new Set<string>();
    let above = rules.above(callerAgentId);
    while (above) {
      aboveChain.add(above);
      above = rules.above(above);
    }
    const keys = new Set<string>();
    const titles = new Set<string>();
    const items: Array<{
      item: TaskPlanItemRequest;
      agentProfileId: string;
      kind: "code" | "work";
      acceptance: string[];
      writeScopes?: string[];
      needs: string[];
      priority?: TaskPriority;
    }> = [];
    for (const raw of rawTasks) {
      if (!raw || typeof raw !== "object") {
        throw new TaskError("Each task of a plan must be an object");
      }
      const key = typeof raw.key === "string" ? raw.key.trim() : "";
      if (!key.length || key.length > 120) {
        throw new TaskError("Each task of a plan needs a key");
      }
      if (keys.has(key)) {
        throw new TaskError(`duplicate task key "${key}"`);
      }
      keys.add(key);
      const title = typeof raw.title === "string" ? raw.title.trim() : "";
      if (!title.length || title.length > 240) {
        throw new TaskError("Each task of a plan needs a title");
      }
      if (titles.has(title.toLowerCase())) {
        throw new TaskError(`duplicate task title "${title}"`);
      }
      titles.add(title.toLowerCase());
      if (raw.description !== undefined && typeof raw.description !== "string") {
        throw new TaskError("description must be a string");
      }
      const agent = typeof raw.agent === "string" ? raw.agent.trim() : "";
      if (!agent.length) {
        throw new TaskError("Each task of a plan needs an agent");
      }
      const agentProfileId = idByCallName.get(agent);
      if (
        agentProfileId &&
        (agentProfileId === callerAgentId || aboveChain.has(agentProfileId))
      ) {
        throw new TaskError("It waits for you: the result returns by itself");
      }
      if (!agentProfileId || !underIds.includes(agentProfileId)) {
        throw new TaskError(
          `The agent "${agent}" is not under you. Agents under you: ${
            underNames.length ? underNames.join(", ") : "none"
          }`
        );
      }
      if (
        raw.kind !== undefined &&
        raw.kind !== "code" &&
        raw.kind !== "work"
      ) {
        throw new TaskError('kind must be one of code, work');
      }
      if (
        (raw.kind ?? "work") === "code" &&
        callerAskCode !== undefined &&
        !mayAskCode(callerAgentId, callerAskCode, [rules])
      ) {
        throw new TaskError(
          "You may not ask for code: the person turned it off for this agent."
        );
      }
      const acceptance =
        raw.acceptance === undefined
          ? []
          : stringList(raw.acceptance, "acceptance");
      const writeScopes =
        raw.writes === undefined
          ? undefined
          : stringList(raw.writes, "writes");
      if (
        raw.priority !== undefined &&
        !TASK_PRIORITIES.includes(raw.priority)
      ) {
        throw new TaskError(
          `priority must be one of ${TASK_PRIORITIES.join(", ")}`
        );
      }
      const needs =
        raw.needs === undefined ? [] : stringList(raw.needs, "needs");
      if (
        raw.estimateMinutes !== undefined &&
        raw.estimateMinutes !== null &&
        (typeof raw.estimateMinutes !== "number" ||
          !Number.isInteger(raw.estimateMinutes) ||
          raw.estimateMinutes < 1 ||
          raw.estimateMinutes > 10_080)
      ) {
        throw new TaskError(
          "estimateMinutes must be a whole number from 1 to 10080"
        );
      }
      items.push({
        item: raw,
        agentProfileId,
        kind: raw.kind ?? "work",
        acceptance,
        writeScopes,
        needs,
        priority: raw.priority,
      });
    }
    const siblingIds = new Set(
      parentTask
        ? allTasks
            .filter((task) => task.parentId === parentTask!.id)
            .map((task) => task.id)
        : []
    );
    const edges: Array<{ from: string; to: string }> = [];
    for (const entry of items) {
      for (const rawNeed of entry.needs) {
        const need = rawNeed.trim();
        if (!keys.has(need) && !siblingIds.has(need)) {
          throw new TaskError(
            `The need "${need}" is not a task of this plan or a sibling`
          );
        }
        if (keys.has(need)) edges.push({ from: entry.item.key.trim(), to: need });
      }
    }
    if (edges.length) {
      const report = findCycle([...keys], edges);
      if (report.hasCycle) {
        throw new TaskCycleError(
          `A plan cannot wait in a circle: ${report.cycle.join(" -> ")}`
        );
      }
    }
    const mainInput =
      isLead && !parentTask ? request.main : undefined;
    if (isLead && !parentTask && !mainInput) {
      throw new TaskError(
        "A main task is required when the lead has no open main task"
      );
    }
    const { chain, depth } = await this.chainOf(caller.sessionId, ...args);
    const planInput: TaskPlanInput = {
      ...(mainInput
        ? {
            main: {
              title: mainInput.title,
              ...(mainInput.description !== undefined
                ? { description: mainInput.description }
                : {}),
              ...(mainInput.acceptance !== undefined
                ? { acceptance: mainInput.acceptance }
                : {}),
            },
          }
        : {}),
      ...(parentTask ? { parentId: parentTask.id } : {}),
      items: items.map((entry) => ({
        key: entry.item.key.trim(),
        title: entry.item.title.trim(),
        ...(entry.item.description !== undefined
          ? { description: entry.item.description }
          : {}),
        agentProfileId: entry.agentProfileId,
        kind: entry.kind,
        acceptance: entry.acceptance,
        needs: entry.needs.map((need) => need.trim()),
        ...(entry.writeScopes !== undefined
          ? { writeScopes: entry.writeScopes }
          : {}),
        ...(entry.priority !== undefined ? { priority: entry.priority } : {}),
        ...(entry.item.estimateMinutes !== undefined &&
        entry.item.estimateMinutes !== null
          ? { estimateMinutes: entry.item.estimateMinutes }
          : {}),
        chain,
        chainDepth: depth,
      })),
      owner: {
        requesterSessionId: caller.sessionId,
        teamId,
        worktrees,
        ...(session.workspaceId ?? parentTask?.workspaceId
          ? {
              workspaceId:
                session.workspaceId ?? parentTask?.workspaceId,
            }
          : {}),
        ...(isLead ? { leadAgentId: callerAgentId } : {}),
      },
    };
    const stored = await this.serial(this.chainQueues, chain, async () => {
      const stopText = chainStop(
        "plan",
        depth,
        await this.chainCount(chain, ...args),
        this.chainLimits()
      );
      if (stopText) throw new TaskTransitionError(stopText);
      return this.deps.tasks.plan(planInput, ...args);
    });
    if (
      isLead &&
      parentTask &&
      (parentTask.status === "in_review" || parentTask.status === "blocked") &&
      !(await this.hasOpenQuestion(parentTask.id, ...args))
    ) {
      try {
        await this.deps.tasks.settle(
          parentTask.id,
          { status: "in_progress", waiting: null },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    }
    void this.follow(this.next(...args));
    return {
      main: { id: stored.mainId },
      tasks: stored.tasks.map((task, index) => ({
        key: items[index].item.key.trim(),
        id: task.id,
        title: task.title,
        agent: items[index].item.agent.trim(),
        status: task.status,
      })),
    };
  }

  /**
   * @description The difference a new plan would make to the subtasks of a task, storing nothing
   * @summary Runs the checks of a plan with one shared function: a list of 1 to `maxChildren`
   * tasks with unique titles, an agent under the agent of the task when it has a team (else any
   * agent that exists), needs that exist and no circle. A malformed request (no list, an empty
   * one, a field of the wrong type) is `400`; a refused plan is `422`; a task that ended is `409`.
   * @param {string} taskId - the task whose subtasks are planned again.
   * @param {unknown} tasks - the proposed plan.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<PlanDiff>} what applying the plan would add, change and cancel, and the token.
   * @throws {TaskError} (400) when the request is malformed.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @throws {TaskTransitionError} (409) when the task ended.
   * @throws {TaskError|TaskCycleError} (422) when the plan is refused.
   * @category Tasks
   */
  async previewPlan(
    taskId: string,
    tasks: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanDiff> {
    const task = await this.assertReplanTask(taskId, ...args);
    return (await this.interpretReplan(task, tasks, ...args)).diff;
  }

  /**
   * @description Apply a plan again to the subtasks of a task
   * @summary Makes the checks and the difference, then stores it in one change through
   * {@link TaskService.replan}; an old token is `409`. After it: a row `status` in the thread of
   * the task with `facts: { step: "plan" }`; the waiting of an open proposal leaves; a main task
   * that was in review or blocked goes back to in progress when something was added; `next()`;
   * the wake of the requester; then item 9 of the wake for the main task of a lead that rests.
   * @param {string} taskId - the task whose subtasks are planned again.
   * @param {{ tasks: unknown; token?: unknown }} request - the plan and the token of the difference seen.
   * @param {TaskOrder} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView[]>} the direct subtasks after the change, without the cancelled ones.
   * @throws {TaskError} (400) when the request is malformed.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @throws {TaskTransitionError} (409) when the task ended or the token is old.
   * @throws {TaskError|TaskCycleError} (422) when the plan is refused.
   * @category Tasks
   */
  async applyPlan(
    taskId: string,
    request: { tasks: unknown; token?: unknown },
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const task = await this.assertReplanTask(taskId, ...args);
    const token = typeof request?.token === "string" ? request.token : "";
    const interpreted = await this.interpretReplan(task, request?.tasks, ...args);
    const requester = task.requesterSessionId ?? task.sessionId;
    const settings = this.settings();
    const owner: TaskPlanOwner = {
      requesterSessionId: requester ?? "",
      teamId: task.teamId ?? "",
      worktrees: task.worktrees ?? settings.worktrees,
      ...(task.workspaceId ? { workspaceId: task.workspaceId } : {}),
    };
    const openProposal = await this.openPlanProposal(task.id, ...args);
    const result = await this.deps.tasks.replan(
      taskId,
      token,
      interpreted.tasks,
      owner,
      ...args
    );
    await this.deps.tasks.say(
      {
        taskId,
        kind: "status",
        author: order?.by ?? "person",
        text: `Plan applied: ${result.added} added, ${interpreted.diff.change.length} changed, ${interpreted.diff.cancel.length} cancelled`,
        facts: { step: "plan" },
      },
      ...args
    );
    if (openProposal) {
      try {
        await this.deps.tasks.settle(taskId, { waiting: null }, ...args);
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    }
    if (
      result.added > 0 &&
      !task.parentId &&
      (task.status === "in_review" || task.status === "blocked") &&
      !(await this.hasOpenQuestion(taskId, ...args))
    ) {
      try {
        await this.deps.tasks.settle(
          taskId,
          { status: "in_progress", waiting: null },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    }
    void this.follow(this.next(...args));
    if (requester) void this.follow(this.wake(requester, ...args));
    const main = await this.mainOf(task, ...args);
    if (main && !this.deps.sessions.isTurnRunning?.(main.sessionId ?? "")) {
      const fresh = await this.deps.tasks
        .get(main.id, ...args)
        .catch(() => undefined);
      if (fresh?.sessionId) {
        const all = await this.deps.tasks.list({}, ...args);
        await this.finishMainIfEnded(fresh.sessionId, fresh, all, ...args);
      }
    }
    return result.tasks;
  }

  /**
   * @description Move a task that did not begin under another task, or to the top
   * @summary Reads the task, the new task above and the rules of the team (when it has one);
   * stores the change through {@link TaskService.setParent}, which reads every task again,
   * refuses an old revision and asks {@link parentRefusal} again with `409` and its reason.
   * The requester of the task becomes the conversation of the new task above (none for a card
   * with no team). A row `status` with `facts: { step: "parent" }` records the move; then, as
   * `applyPlan`, a task above of kind `work` that receives a `code` one becomes `code` up to the
   * main one, a main task that was `in_review` or `blocked` waiting for the person goes back to
   * `in_progress` when it has no open question, `next()` runs, the requester of before is woken
   * and the end of the main task of before is checked. No task that works is touched.
   * @param {string} taskId - the task to move.
   * @param {string | null} parentId - the new task above, or `null` for the top.
   * @param {TaskOrder & { revision: number }} order - who asks and the revision read.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task after the move.
   * @throws {TaskNotFoundError} (404) when the task or the new parent is unknown.
   * @throws {TaskTransitionError} (409) when the revision is old or the move is refused.
   * @category Tasks
   */
  async moveUnder(
    taskId: string,
    parentId: string | null,
    order: TaskOrder & { revision: number },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const nextParentId =
      typeof parentId === "string" && parentId.trim().length
        ? parentId.trim()
        : null;
    const task = await this.deps.tasks.get(taskId, ...args);
    const parent = nextParentId
      ? await this.deps.tasks.get(nextParentId, ...args)
      : null;
    const rules =
      task.teamId && this.deps.hierarchies
        ? await this.deps.hierarchies.rulesOf(task.teamId, ...args)
        : undefined;
    const oldMain = task.parentId
      ? await this.mainOf(task, ...args)
      : undefined;
    const oldRequester = task.requesterSessionId ?? oldMain?.sessionId;
    const moved = await this.deps.tasks.setParent(
      taskId,
      nextParentId,
      {
        revision: order?.revision,
        requesterSessionId: task.teamId ? (parent?.sessionId ?? null) : null,
      },
      ({ task: fresh, parent: freshParent, tasks, edges }) =>
        parentRefusal({
          task: fresh,
          parent: freshParent,
          tasks,
          edges,
          under:
            rules && freshParent
              ? rules.under(freshParent.agentProfileId ?? "")
              : undefined,
        }),
      ...args
    );
    await this.deps.tasks.say(
      {
        taskId,
        kind: "status",
        author: order?.by ?? "person",
        text: parent
          ? `Moved under "${parent.title}"`
          : "Moved to the top",
        facts: { step: "parent" },
      },
      ...args
    );
    if (moved.kind === "code" && parent) {
      const all = await this.deps.tasks.list({}, ...args);
      const byId = new Map(all.map((entry) => [entry.id, entry]));
      const seen = new Set<string>();
      let cursor: TaskView | undefined = byId.get(parent.id) ?? parent;
      while (
        cursor &&
        !seen.has(cursor.id) &&
        (cursor.kind ?? "work") === "work"
      ) {
        seen.add(cursor.id);
        try {
          await this.deps.tasks.settle(cursor.id, { kind: "code" }, ...args);
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
      }
    }
    if (parent) {
      const main = await this.mainOf(parent, ...args);
      if (
        main &&
        (main.status === "in_review" || main.status === "blocked") &&
        main.waiting?.on === "person" &&
        !(await this.hasOpenQuestion(main.id, ...args))
      ) {
        try {
          await this.deps.tasks.settle(
            main.id,
            { status: "in_progress", waiting: null },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      }
    }
    void this.follow(this.next(...args));
    if (oldRequester) void this.follow(this.wake(oldRequester, ...args));
    if (
      oldMain?.sessionId &&
      !this.deps.sessions.isTurnRunning?.(oldMain.sessionId)
    ) {
      const fresh = await this.deps.tasks
        .get(oldMain.id, ...args)
        .catch(() => undefined);
      if (fresh?.sessionId) {
        const all = await this.deps.tasks.list({}, ...args);
        await this.finishMainIfEnded(fresh.sessionId, fresh, all, ...args);
      }
    }
    return moved;
  }

  /**
   * @description The tasks a task may move under, and the top when it has a task above
   * @summary Every task that {@link parentRefusal} allows, in the order of the store,
   * preceded by `{ id: "", title: "" }` (the top) for a card with no team that has a
   * task above; a task of a team never moves to the top and only sees tasks of its main
   * task after the check.
   * @param {string} taskId - the task to move.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ id: string; title: string }[]>} the allowed parents; the empty id is the top.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @category Tasks
   */
  async parentsOf(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; title: string }[]> {
    const task = await this.deps.tasks.get(taskId, ...args);
    const tasks = await this.deps.tasks.list({}, ...args);
    const graph = await this.deps.tasks.graph({}, ...args);
    const rules =
      task.teamId && this.deps.hierarchies
        ? await this.deps.hierarchies.rulesOf(task.teamId, ...args)
        : undefined;
    const out: { id: string; title: string }[] = [];
    if (!task.teamId && task.parentId) out.push({ id: "", title: "" });
    for (const candidate of tasks) {
      if (candidate.id === taskId) continue;
      if (
        parentRefusal({
          task,
          parent: candidate,
          tasks,
          edges: graph.edges,
          under: rules
            ? rules.under(candidate.agentProfileId ?? "")
            : undefined,
        }) === undefined
      ) {
        out.push({ id: candidate.id, title: candidate.title });
      }
    }
    return out;
  }

  /**
   * @description A proposal of the lead for a new plan of the tasks that did not start
   * @summary Changes nothing but a row `status` of the task, never a row `message`, with the
   * list as JSON text in `facts.plan` and one line for each task. The task keeps its status
   * and waits for the person, with no `messageId`. Open while no row with `step: "plan"` comes
   * after it. Answers the row id and the note the lead ends its turn with.
   * @param {{ sessionId: string }} caller - the conversation that asks.
   * @param {{ tasks: PlanTask[] }} request - the whole new plan, with agent profile ids and needs by title.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ proposed: string; note: string }>} the row and the note to the lead.
   * @throws {TaskError} (400) when there is no task to plan again or the request is malformed.
   * @throws {TaskError} (422) when the plan is refused.
   * @category Tasks
   */
  async proposeReplan(
    caller: { sessionId: string },
    request: { tasks: PlanTask[] },
    ...args: MaybeContextualArg<any>
  ): Promise<{ proposed: string; note: string }> {
    const session = await this.deps.sessions.getSession(
      caller.sessionId,
      ...args
    );
    const allTasks = await this.deps.tasks.list({}, ...args);
    let task: TaskView | undefined;
    if (session.orchestration) {
      task = allTasks.find(
        (entry) =>
          !entry.parentId &&
          entry.sessionId === caller.sessionId &&
          entry.status !== "done" &&
          entry.status !== "cancelled"
      );
    } else if (session.taskId) {
      task = await this.deps.tasks.get(session.taskId, ...args);
    } else {
      throw new TaskError("Only an agent of a team may divide work");
    }
    if (!task) {
      throw new TaskError("There is no open task to plan again");
    }
    const interpreted = await this.interpretReplan(
      task,
      request?.tasks,
      ...args
    );
    const author = session.agentProfileId ?? task.agentProfileId ?? "program";
    const text = interpreted.tasks
      .map((item) => {
        const needs = (item.needs ?? []).join(", ");
        return `- ${item.title} (${item.agentProfileId ?? "no agent"})${needs ? ` needs ${needs}` : ""}`;
      })
      .join("\n");
    const row = await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "status",
        author,
        text,
        facts: { plan: JSON.stringify(interpreted.tasks) },
      },
      ...args
    );
    try {
      await this.park(
        task.id,
        {
          waiting: {
            on: "person",
            who: "person",
            why: PLAN_PROPOSAL_WAITING,
          },
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
    return { proposed: row.id, note: "The person decides. End your turn." };
  }

  /** The task a plan again speaks of, refused with 409 when it ended. */
  private async assertReplanTask(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.status === "done" || task.status === "cancelled") {
      throw new TaskTransitionError(
        `Task "${taskId}" ended and cannot be planned again`
      );
    }
    return task;
  }

  /** The row of the open proposal of a task, if one waits for the person. */
  private async openPlanProposal(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView | undefined> {
    const thread = await this.deps.tasks
      .wholeThread(taskId, ...args)
      .catch(() => []);
    let open: TaskMessageView | undefined;
    for (const row of thread) {
      if (typeof row.facts?.plan === "string") open = row;
      else if (row.facts?.step === "plan") open = undefined;
    }
    return open;
  }

  /** The main task above a task, the task itself when it is the main one. */
  private async mainOf(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    if (!task.parentId) return task;
    const all = await this.deps.tasks
      .list({}, ...args)
      .catch(() => [] as TaskView[]);
    const byId = new Map(all.map((entry) => [entry.id, entry]));
    const seen = new Set<string>();
    let cursor: TaskView | undefined = task;
    while (cursor?.parentId && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      cursor = byId.get(cursor.parentId);
    }
    return cursor && !cursor.parentId ? cursor : undefined;
  }

  /** Parses and checks a proposed plan of the subtasks of one task. */
  private async interpretReplan(
    task: TaskView,
    rawTasks: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<{ diff: PlanDiff; tasks: PlanTask[]; current: PlanCurrent[] }> {
    if (!Array.isArray(rawTasks)) {
      throw new TaskError("tasks must be a list");
    }
    if (!rawTasks.length) {
      throw new TaskError("A plan takes at least one task");
    }
    const settings = this.settings();
    const tasks = rawTasks.map((raw, index) => parsePlanTask(raw, index));
    if (tasks.length > settings.maxChildren) {
      throw new TaskError(
        `A plan takes at most ${settings.maxChildren} tasks`,
        422
      );
    }
    const titles = new Set<string>();
    for (const item of tasks) {
      const key = item.title.trim().toLowerCase();
      if (titles.has(key)) {
        throw new TaskError(`duplicate task title "${item.title}"`, 422);
      }
      titles.add(key);
    }
    const allTasks = await this.deps.tasks.list({}, ...args);
    const graph = await this.deps.tasks.graph({}, ...args);
    const nodeTitles = new Map(graph.nodes.map((node) => [node.id, node.title]));
    const needsById = new Map<string, string[]>();
    for (const edge of graph.edges) {
      if (edge.kind !== "depends") continue;
      const title = nodeTitles.get(edge.to);
      if (title === undefined) continue;
      const list = needsById.get(edge.from) ?? [];
      list.push(title);
      needsById.set(edge.from, list);
    }
    const parents = new Set(
      allTasks
        .filter((entry) => Boolean(entry.parentId))
        .map((entry) => entry.parentId as string)
    );
    const current: PlanCurrent[] = allTasks
      .filter(
        (entry) => entry.parentId === task.id && entry.status !== "cancelled"
      )
      .map((entry) => ({
        ...entry,
        needs: needsById.get(entry.id) ?? [],
        hasSubtasks: parents.has(entry.id),
      }));
    for (const item of tasks) {
      if (
        item.id !== undefined &&
        !current.some((entry) => entry.id === item.id)
      ) {
        throw new TaskError(
          `Task "${item.id}" is not a subtask of "${task.id}"`
        );
      }
    }
    const diff = diffPlan(current, tasks);
    for (const item of diff.add) {
      if (typeof item.description !== "string" || !item.description.trim()) {
        throw new TaskError(
          `The task "${item.title}" needs a description`,
          422
        );
      }
      if (!item.agentProfileId) {
        throw new TaskError(`The task "${item.title}" needs an agent`, 422);
      }
    }
    const profiles =
      typeof this.deps.profiles.list === "function"
        ? await this.deps.profiles.list(...args)
        : [];
    const knownAgents = new Set(profiles.map((profile) => profile.id));
    let allowed: Set<string> | undefined;
    let taskAgentId = task.agentProfileId;
    if (task.teamId && this.deps.hierarchies) {
      const rules = await this.deps.hierarchies.rulesOf(task.teamId, ...args);
      taskAgentId = task.agentProfileId ?? rules.leadAgentId;
      allowed = new Set(rules.under(taskAgentId));
    }
    for (const item of tasks) {
      if (!item.agentProfileId) continue;
      if (taskAgentId && item.agentProfileId === taskAgentId) {
        throw new TaskError(
          "It waits for you: the result returns by itself",
          422
        );
      }
      if (allowed) {
        if (!allowed.has(item.agentProfileId) || !knownAgents.has(item.agentProfileId)) {
          throw new TaskError(
            `The agent "${item.agentProfileId}" is not under the agent of this task`,
            422
          );
        }
      } else if (knownAgents.size && !knownAgents.has(item.agentProfileId)) {
        throw new TaskError(
          `The agent "${item.agentProfileId}" does not exist`,
          422
        );
      }
    }
    const keptTitles = new Set(
      current
        .filter((entry) => diff.keep.includes(entry.id))
        .map((entry) => entry.title.trim().toLowerCase())
    );
    const nodeKeys = new Map<string, string>();
    const idByTitle = new Map<string, string>();
    for (const entry of current) {
      idByTitle.set(entry.title.trim().toLowerCase(), entry.id);
    }
    const keyFor = (item: PlanTask, index: number): string => {
      if (item.id) return item.id;
      const match = idByTitle.get(item.title.trim().toLowerCase());
      return match ?? `new:${index}`;
    };
    tasks.forEach((item, index) => {
      nodeKeys.set(item.title.trim().toLowerCase(), keyFor(item, index));
    });
    const edges: Array<{ from: string; to: string }> = [];
    for (const item of tasks) {
      const from = nodeKeys.get(item.title.trim().toLowerCase()) as string;
      for (const rawNeed of item.needs ?? []) {
        const need = rawNeed.trim().toLowerCase();
        if (need === item.title.trim().toLowerCase()) {
          throw new TaskError(
            `The need "${rawNeed}" is not a task of this plan or a task that is kept`,
            422
          );
        }
        const target = nodeKeys.get(need);
        if (target) {
          edges.push({ from, to: target });
          continue;
        }
        const kept = keptTitles.has(need) ? idByTitle.get(need) : undefined;
        if (kept) {
          edges.push({ from, to: kept });
          continue;
        }
        throw new TaskError(
          `The need "${rawNeed}" is not a task of this plan or a task that is kept`,
          422
        );
      }
    }
    if (edges.length) {
      const report = findCycle(
        [...new Set(edges.flatMap((edge) => [edge.from, edge.to]))],
        edges
      );
      if (report.hasCycle) {
        throw new TaskCycleError(
          `A plan cannot wait in a circle: ${report.cycle.join(" -> ")}`
        );
      }
    }
    return { diff, tasks, current };
  }

  /**
   * @description The skills the phases of the team of a conversation name
   * @summary For a conversation with `orchestration`, the phases of the lead; for
   * the conversation of a task with a team, the phases of its position (`middle`
   * when the position answers `lead`). Each name once, in phase order. Any other
   * conversation answers `[]`; a failure answers `[]` and warns.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<readonly string[]>} the skill names.
   * @category Tasks
   */
  async skillsOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<readonly string[]> {
    try {
      const session = await this.deps.sessions.getSession(sessionId, ...args);
      let position: TeamPosition;
      let rules: TeamRules | undefined;
      if (session.orchestration) {
        if (!this.deps.hierarchies) return [];
        rules = await this.deps.hierarchies.rulesOf(
          session.orchestration.teamId,
          ...args
        );
        position = "lead";
      } else if (session.taskId) {
        const task = await this.deps.tasks
          .get(session.taskId, ...args)
          .catch((error: unknown) => {
            if (error instanceof HarnessError && error.code === 404) {
              return undefined;
            }
            throw error;
          });
        if (!task?.teamId || !this.deps.hierarchies) return [];
        rules = await this.deps.hierarchies.rulesOf(task.teamId, ...args);
        const review = await this.isReview(sessionId, ...args);
        const found: TeamPosition = review
          ? "reviewer"
          : task.agentProfileId
            ? rules.positionOf(task.agentProfileId)
            : "worker";
        position = found === "lead" ? "middle" : found;
      } else {
        return [];
      }
      if (!rules) return [];
      const skills: string[] = [];
      for (const phase of rules.phasesOf(position)) {
        for (const skill of phase.skills) {
          if (!skills.includes(skill)) skills.push(skill);
        }
      }
      return skills;
    } catch (error: unknown) {
      const { log } = this.logCtx(withHarnessContext(args), this.skillsOf);
      log.warn("Could not read the skills of the team of a conversation", {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  /**
   * @description The open work of a team, for the guard of its changes
   * @summary The title of its first open main task, its lead and the agents of
   * its open tasks; `undefined` when it has no open main task.
   * @param {string} teamId - the team.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TeamAtWork | undefined>} the open work, when there is one.
   * @category Tasks
   */
  async teamAtWork(
    teamId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamAtWork | undefined> {
    const tasks = await this.deps.tasks.list({}, ...args);
    const open = tasks.filter(
      (task) =>
        task.teamId === teamId &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    const main = [...open]
      .filter((task) => !task.parentId)
      .sort(
        (left, right) =>
          left.createdAt - right.createdAt ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
      )[0];
    if (!main) return undefined;
    let leadAgentId = main.agentProfileId;
    if (!leadAgentId && this.deps.hierarchies) {
      try {
        leadAgentId = (
          await this.deps.hierarchies.rulesOf(teamId, ...args)
        ).leadAgentId;
      } catch {
        return undefined;
      }
    }
    if (!leadAgentId) return undefined;
    const agents: string[] = [];
    for (const task of open) {
      if (task.agentProfileId && !agents.includes(task.agentProfileId)) {
        agents.push(task.agentProfileId);
      }
    }
    return { title: main.title, leadAgentId, agents };
  }

  /** The rules of the team of a task, or `undefined` when it has no team or its team is gone. */
  private async rulesFor(
    task: Pick<TaskView, "teamId">,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamRules | undefined> {
    if (!task.teamId || !this.deps.hierarchies) return undefined;
    try {
      return await this.deps.hierarchies.rulesOf(task.teamId, ...args);
    } catch (error: unknown) {
      if (error instanceof HarnessError && error.code === 404) return undefined;
      throw error;
    }
  }

  /** Whether the task is the main task of the lead of a team. */
  private async isLeadMain(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (task.runId || !task.sessionId) return false;
    if (typeof this.deps.sessions.getSession !== "function") return false;
    const session = await this.sessionOf(task.sessionId, ...args);
    return Boolean(session?.orchestration);
  }

  /**
   * @description Store the collaborators and listen to the end of every run
   * @summary Besides the end of a run, with a bus it listens to `session/event`
   * (the `user/message` of a wake and the message of a person that lets a
   * blocked main task go on; and the activity of a watched run, re-arming its
   * stall timer on any event of the conversation, on a different count of
   * `partialText` pieces, on `tool/call`/`tool/result` and `ai/routing-fallback`,
   * and clearing the reserve and tools of a call at `turn/start`), to
   * `session/live` (the wake of a lead when its turn ends, and a lead turn
   * watched at `turn/start`) and to `workspace/session-deleted` (the open tasks
   * of a deleted conversation and the ones below are cancelled without a
   * notice). Every listener runs as the program, outside any device request.
   * @param {TaskFlowDependencies} deps - task store, runs, profiles (with `list`), session log, teams and permissions (when wired), agent loop and bus (when wired).
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {function(): void} stops listening to the ends of runs, the session events and the bus.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  initialize(
    deps: TaskFlowDependencies,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.deps = deps;
    this.wireChecksMainFolder();
    this.flowArgs = args;
    this.missingAsked.clear();
    this.cancelledByFlow.clear();
    this.reviews.clear();
    this.pendingWakes.clear();
    this.checkAborts.clear();
    this.pullRequestChecks.clear();
    this.pullRequestStates.clear();
    this.failingSince.clear();
    this.givenHolders.clear();
    this.clearActivity();
    this.notes.clear();
    this.models.clear();
    this.plainHeaders.clear();
    this.talkAskers.clear();
    this.stalled.clear();
    this.followStopped = false;
    if (this.followTimer) {
      clearTimeout(this.followTimer);
      this.followTimer = undefined;
    }
    const stops: Array<() => void> = [];
    stops.push(() => {
      this.followStopped = true;
      if (this.followTimer) {
        clearTimeout(this.followTimer);
        this.followTimer = undefined;
      }
      this.clearActivity();
    });
    stops.push(() => {
      for (const controller of this.checkAborts.values()) controller.abort();
      this.checkAborts.clear();
    });
    stops.push(
      deps.runs.onRunEnd((view) => {
        if (!view.taskId) return;
        const taskId = view.taskId;
        this.follow(
          this.enqueueTask(taskId, () =>
            runWithDeviceOrigin(false, async () => {
              await this.ended(view, ...args);
              await this.resumeFolderApprovals(taskId, ...args);
              await this.resumeFolderWaiters(taskId, ...args);
              const task = await this.deps.tasks
                .get(taskId, ...args)
                .catch(() => undefined);
              this.syncTalkAsker(task);
              if (task?.requesterSessionId) {
                this.follow(this.wakeAndNotify(task.requesterSessionId, ...args));
              }
              const own = task?.sessionId ?? view.rootSessionId;
              if (own) this.follow(this.wake(own, ...args));
              this.follow(this.next(...args));
            })
          )
        );
      })
    );
    if (deps.workflows) {
      const workflows = deps.workflows;
      stops.push(
        workflows.onRunState((view, taskId) => {
          if (!taskId) return;
          this.follow(
            this.enqueueTask(taskId, () =>
              runWithDeviceOrigin(false, () =>
                this.onWorkflowRunState(taskId, view, ...args)
              )
            )
          );
        })
      );
    }
    const bus = deps.bus;
    if (bus) {
      stops.push(
        bus.register<{ sessionId?: string }>(
          SESSION_LIVE_CHANNEL,
          "emit",
          (change) => {
            if (!change?.sessionId) return;
            const asker = this.talkAskerOf(change.sessionId as string);
            notifySessionLive(bus, asker);
            this.follow(
              runWithDeviceOrigin(false, () =>
                this.wake(change.sessionId as string, ...args)
              )
            );
          },
          ...args
        ),
        bus.register<{
          type?: string;
          sessionId?: string;
          payload?: Record<string, any>;
        }>(
          SESSION_EVENT_CHANNEL,
          "emit",
          (event) => {
            if (event?.sessionId) {
              this.onActivityEvent(
                event.sessionId,
                event.type,
                event.payload ?? {}
              );
              if (event.type === "request/header") {
                const sessionId = event.sessionId;
                this.follow(
                  runWithDeviceOrigin(false, () =>
                    this.onRequestHeader(
                      sessionId,
                      event.payload ?? {},
                      ...args
                    )
                  )
                );
              }
              if (event.type === "turn/start") {
                const sessionId = event.sessionId;
                this.follow(
                  runWithDeviceOrigin(false, () =>
                    this.watchLeadTurn(sessionId, ...args)
                  )
                );
              }
            }
            if (event?.type !== "user/message" || !event.sessionId) return;
            const sessionId = event.sessionId;
            this.follow(
              runWithDeviceOrigin(false, () =>
                this.onSessionEvent(sessionId, event.payload ?? {}, ...args)
              )
            );
          },
          ...args
        ),
        bus.register<{
          sessionId?: string;
          chunk?: { type?: string; text?: string };
        }>(
          LLM_STREAM_CHANNEL,
          "emit",
          (frame) => {
            if (frame?.sessionId) this.onStreamChunk(frame.sessionId, frame.chunk);
          },
          ...args
        ),
        bus.register<{ sessionId?: string }>(
          WORKSPACE_SESSION_DELETED_CHANNEL,
          "parallel",
          async (payload) => {
            if (!payload?.sessionId) return;
            try {
              await runWithDeviceOrigin(false, () =>
                this.cancelConversation(payload.sessionId as string, ...args)
              );
            } catch (error: unknown) {
              log.warn("Could not cancel the tasks of a deleted conversation", {
                sessionId: payload.sessionId,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          },
          ...args
        ),
        bus.register<{ type?: string; sessionId?: string }>(
          SESSION_CHANGE_CHANNEL,
          "parallel",
          async (change) => {
            if (!change?.sessionId) return;
            if (change.type !== "removed" && change.type !== "deleted") return;
            try {
              await runWithDeviceOrigin(false, () =>
                this.conversationClosed(change.sessionId as string, {}, ...args)
              );
            } catch (error: unknown) {
              log.warn("Could not cancel the talks of a closed conversation", {
                sessionId: change.sessionId,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          },
          ...args
        )
      );
    }
    log.info("Initialized task flow");
    if (typeof deps.tasks.onChange === "function") {
      stops.push(
        deps.tasks.onChange(() => {
          if (this.followStopped || this.announcing) return;
          this.follow(
            runWithDeviceOrigin(false, () => this.armLeadChecks(...args))
          );
        })
      );
    }
    if (typeof deps.profiles?.useOpenWork === "function") {
      stops.push(
        deps.profiles.useOpenWork(async (agentId: string) => {
          const open = await deps.tasks.list(
            { kinds: TASK_KINDS },
            ...args
          );
          return open
            .filter(
              (task) =>
                task.agentProfileId === agentId &&
                task.status !== "done" &&
                task.status !== "cancelled"
            )
            .map((task) => task.title);
        })
      );
    }
    if (typeof deps.profiles?.onPause === "function") {
      stops.push(
        deps.profiles.onPause((agentId, paused) => {
          if (paused) return;
          this.follow(
            runWithDeviceOrigin(false, () => this.agentResumed(agentId, ...args))
          );
        })
      );
    }
    this.follow(this.armFollow(...args));
    return () => {
      this.followStopped = true;
      if (this.followTimer) {
        clearTimeout(this.followTimer);
        this.followTimer = undefined;
      }
      while (stops.length) stops.pop()!();
    };
  }

  /**
   * @description Start a task on its agent, or continue the conversation of its run
   * @param {string} taskId - the task.
   * @param {TaskOrder & { force?: boolean }} order - who asks, the human check and a forced restart.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task settled in progress, or blocked when the program failed to start it.
   * @throws {TaskTransitionError} (409) when the task has no agent, has open needs, is held or was moved before the claim.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async start(
    taskId: string,
    order: TaskOrder & { force?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "start", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () => this.startNow(id, order, ...args));
  }

  /**
   * @description Gives a task to a workflow and starts its run
   * @summary The task is claimed as the flow does for an agent, its route is set to the
   * workflow, and the run starts in the background with the task's context, criteria and
   * thread as input. The caller gets the task once the run id is stored; the run end is
   * applied when the workflow reports it.
   * @param {string} taskId - the task.
   * @param {TaskWorkflowOrder} order - who asks, the workflow and the run options.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task with its run stored.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async startWorkflow(
    taskId: string,
    order: TaskWorkflowOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "startWorkflow", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () =>
      this.startWorkflowNow(id, order, undefined, ...args)
    );
  }

  /**
   * @description Move a task through the flow
   * @summary To `in_progress` starts it, `done` from `in_review` approves it, `cancelled` cancels it;
   * leaving `in_progress` by hand to `todo` or `blocked`, or a workflow task at a gate in
   * `in_review` to `blocked`, cancels its run first, and to `in_review` lets the end of the
   * run store only its report; any other move goes through the task store.
   * With `order.column` the move runs to that column's status and stores the column as
   * the place of the card (a plugin `blocked` column also gives the reason it waits for);
   * a move to the status the card already has changes only the place.
   * @param {string} taskId - the task.
   * @param {TaskStatus} status - the target status.
   * @param {TaskOrder} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the moved task.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async move(
    taskId: string,
    status: TaskStatus,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "move", true);
    const id = String(taskId ?? "");
    const column = order?.column;
    let placedOnly = false;
    const moved = await this.enqueueTask(id, async () => {
      if (column) {
        const current = await this.deps.tasks.get(id, ...args);
        if (current.status === status) {
          placedOnly = true;
          return this.deps.tasks.place(
            id,
            { columnId: column.id, status },
            ...args
          );
        }
      }
      const result = await this.moveNow(id, status, order, ...args);
      if (column && result.status === status) {
        return this.deps.tasks.place(
          id,
          {
            columnId: column.id,
            status,
            ...(status === "blocked" && column.origin !== "core"
              ? { why: column.title }
              : {}),
          },
          ...args
        );
      }
      return result;
    });
    if (placedOnly) return moved;
    if (status === "cancelled") {
      await this.cancelBelow(id, order, ...args);
      void this.follow(this.next(...args));
    } else if (status === "done") {
      if (moved.requesterSessionId) {
        void this.follow(this.wake(moved.requesterSessionId, ...args));
      }
      await this.resumeFolderWaiters(id, ...args);
      void this.follow(this.next(...args));
    }
    return moved;
  }

  /**
   * @description Cancel a task, its run and the open tasks below it
   * @summary Stores the cancellation of the task in its own queue, then cancels each open
   * child in its own queue, deepest first, one after the other, and chooses what starts next.
   * @param {string} taskId - the task.
   * @param {TaskOrder & { reason?: string }} order - who asks and the reason of the stop.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the cancelled task.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async cancel(
    taskId: string,
    order: TaskOrder & { reason?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "cancel", true);
    const id = String(taskId ?? "");
    const cancelled = await this.enqueueTask(id, () =>
      this.cancelNow(id, order, {}, ...args)
    );
    await this.cancelBelow(id, order, ...args);
    await this.resumeFolderWaiters(id, ...args);
    void this.follow(this.next(...args));
    return cancelled;
  }

  /**
   * @description Try a blocked or reviewed task again
   * @summary Only from `blocked` or `in_review` with no holder, or from `todo` waiting on a budget cap; resets the attempts and starts it, or
   * runs the checks again when the task waits for the person to approve its checks file.
   * @param {string} taskId - the task.
   * @param {TaskOrder} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task settled in progress, or blocked when the program failed to start it.
   * @throws {TaskTransitionError} (409) when the task is not blocked, in review or a budget-waiting todo, has a holder, or its cap is still reached.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async retry(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "retry", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () => this.retryNow(id, order, ...args));
  }

  /**
   * @description Approve a task in review
   * @summary Only from `in_review` and with no open child; a program approval of a code task whose branch or content moved after the approving review re-runs its checks and review instead (once, then waits for the person); a workflow run that holds the task at a gate is refused: its answer is given in the workflow; a main task with a pull request reads the site, sends its commits and stays `in_review` (or finishes when the pull request was merged); otherwise cancels a run still active, closes the task with a `status`
   * row in the thread and starts what waited.
   * @param {string} taskId - the task.
   * @param {TaskOrder & { note?: string }} order - who approves and an optional note.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the done task.
   * @throws {TaskTransitionError} (409) when the task is not in review, or when a workflow holds it at a gate.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async approve(
    taskId: string,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "approve", true);
    const id = String(taskId ?? "");
    const approved = await this.enqueueTask(id, () =>
      this.approveNow(id, order, ...args)
    );
    if (approved.requesterSessionId) {
      void this.follow(this.wake(approved.requesterSessionId, ...args));
    }
    await this.resumeFolderWaiters(id, ...args);
    void this.follow(this.next(...args));
    return approved;
  }

  /**
   * @description Hand the text of the person to the agent of a task
   * @summary Only from `in_review` or `blocked` with no holder. Stores a
   * `message` row of the person, resets the rounds and the attempts, and tells
   * the agent in the same conversation with `The person asks for changes:` and
   * the text; the row is told by that message, so it does not wait.
   * @param {string} taskId - the task.
   * @param {TaskOrder & { text: string }} order - who asks and what has to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task after the request.
   * @throws {TaskTransitionError} (409) when the task is not in review nor blocked, or has a holder.
   * @category Tasks
   */
  async requestChanges(
    taskId: string,
    order: TaskOrder & { text: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "requestChanges", true);
    const id = String(taskId ?? "");
    const updated = await this.enqueueTask(id, () =>
      this.requestChangesNow(id, order, ...args)
    );
    void this.follow(this.next(...args));
    return updated;
  }

  /**
   * @description Ask the reviewer of a task to review its present change again
   * @summary Only for a code task `in_review` with no holder, of a team whose
   * `reviewerOf` gives a reviewer. An empty change is refused. Resets the
   * rounds and the attempts, leaves a `status` row that the person asked for
   * another review and starts the review of the present change; the checks do
   * not run again.
   * @param {string} taskId - the task.
   * @param {TaskOrder} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task in review under the new review.
   * @throws {TaskTransitionError} (409) with no reviewer, not in review, or nothing to review.
   * @category Tasks
   */
  async review(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "review", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () => this.reviewNow(id, order, ...args));
  }

  /**
   * @description Wait until every queued change of one task has finished
   * @summary A drop in a column stores the status and then the place in one
   * entry of the task queue; whoever acts on the column after a task event
   * awaits this first, so the card read afterwards is the one the person sees.
   * @param {string} taskId - the task whose queue is awaited.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves when the queued changes of the task finished.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async settled(taskId: string, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.logCtx(args, "settled", true);
    const id = String(taskId ?? "");
    await this.enqueueTask(id, async () => undefined);
  }

  /**
   * @description What a card shows as evidence: checks, verdicts, the change and the summary
   * @summary Made from the thread and, while the folder exists, from
   * `delivery.changes`. When the folder is gone the files come from the last
   * `merge` row that has them, with no `stat` and no `patch`. Each check carries
   * the kept run its thread row names, when it has one. `finished` is
   * the summary stored at the end of the task, when there is one.
   * @param {string} taskId - the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskEvidence>} the evidence of the task.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @category Tasks
   */
  async evidence(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskEvidence> {
    await this.logCtx(args, "evidence", true);
    const id = String(taskId ?? "");
    const task = await this.deps.tasks.get(id, ...args);
    const thread = await this.deps.tasks.wholeThread(id, ...args);
    const checks: TaskEvidenceCheck[] = [];
    for (const row of thread) {
      if (row.kind !== "check") continue;
      const name = row.facts?.name;
      const result = row.facts?.result;
      if (typeof name !== "string" || typeof result !== "string") continue;
      checks.push({
        name,
        result,
        seconds: Number(row.facts?.seconds ?? 0),
        ...(row.text ? { tail: row.text } : {}),
        ...(typeof row.facts?.run === "string" ? { run: row.facts.run } : {}),
      });
    }
    const verdicts: TaskEvidenceVerdict[] = [];
    for (const row of thread) {
      if (row.kind !== "verdict") continue;
      verdicts.push({
        id: row.id,
        author: row.author,
        verdict: String(row.facts?.verdict ?? "failed"),
        round: Number(row.facts?.round ?? 0),
        text: row.text,
        ...(typeof row.facts?.sessionId === "string"
          ? { sessionId: row.facts.sessionId }
          : {}),
        createdAt: row.createdAt,
      });
    }
    const change = await this.changeEvidence(task, thread, ...args);
    return {
      checks,
      verdicts,
      ...(change ? { change } : {}),
      ...(task.finished ? { finished: task.finished } : {}),
    };
  }

  /**
   * @description Give a task to an agent, a workflow or a chat, or take it away
   * @summary The only place that changes who has a task. In the queue of the task: it reads
   * the task and refuses a closed one; checks what may refuse (the agent exists, the open
   * needs of an agent start, the human check of a wide agent, the check a workflow target
   * gives); stops what the task had (an active run is cancelled, a claim not yet started is lost); writes the new route once,
   * with `runId` and `sessionId` clear, `todo` when the old status was `in_progress`,
   * `blocked` or `in_review`, and a new holder for an agent (the old one is gone); then starts
   * an agent as {@link start} without waiting for its run, runs the start given for a
   * workflow or a chat and stores the run or session it answers. A refusal leaves the old
   * route, run and holder as they were. Waiting for the started run is the caller's job,
   * outside the queue of the task.
   * @param {string} taskId - the task.
   * @param {TaskAssignTarget} target - the agent, workflow or chat to give it to, or `null` to unassign.
   * @param {TaskOrder} order - who asks and the human check.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task with its new route.
   * @throws {TaskTransitionError} (409) when the task is done or cancelled, or a check refuses the change.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async assign(
    taskId: string,
    target: TaskAssignTarget,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "assign", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () => this.assignNow(id, target, order, ...args));
  }

  private enqueueTask<T>(taskId: string, work: () => Promise<T>): Promise<T> {
    return this.serial(this.taskQueues, taskId, work);
  }

  private serial<T>(
    queues: Map<string, Promise<void>>,
    key: string,
    work: () => Promise<T>
  ): Promise<T> {
    const previous = queues.get(key) ?? Promise.resolve();
    const result = previous.then(work, work);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    queues.set(key, tail);
    void tail.then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    return result;
  }

  private choose<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.choosing;
    const result = previous.then(work, work);
    this.choosing = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private follow(work: Promise<unknown>): void {
    void work.catch((error: unknown) => {
      const { log } = this.logCtx(withHarnessContext([]), this.follow);
      log.error("Task flow step failed", error);
    });
  }

  /** Whether a task has a folder of its own: one that is not the folder of the workspace. */
  private hasOwnFolder(
    task: Pick<TaskView, "worktree" | "workspaceId">
  ): boolean {
    return (
      Boolean(task.worktree) &&
      task.worktree!.workspaceId !== task.workspaceId
    );
  }

  /** Key of the folder queue of a workspace. */
  private folderKey(task: Pick<TaskView, "workspaceId">): string {
    return task.workspaceId ?? "";
  }

  /** Root folder of the workspace of a task. */
  private async workspaceRoot(workspaceId: string | undefined): Promise<string> {
    if (!workspaceId) throw new TaskError("The task has no workspace");
    const registry = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    return registry.requireRoot(workspaceId);
  }

  /** Whether a code task runs in the folder of its workspace (no folder of its own). */
  private async usesWorkspaceFolder(
    task: TaskView,
    ..._args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (task.kind !== "code") return false;
    if (this.hasOwnFolder(task)) return false;
    if (task.worktree && task.worktree.workspaceId === task.workspaceId) {
      return true;
    }
    const wants = task.worktrees ?? this.settings().worktrees;
    if (!this.activeDelivery || !wants) return true;
    const available = await this.activeDelivery.available(task.workspaceId ?? "");
    return !available.ok;
  }

  /** Another code task of the same workspace that holds the folder of the workspace. */
  private async folderHolderFor(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    if (this.hasOwnFolder(task)) return undefined;
    const key = this.folderKey(task);
    const tasks = await this.deps.tasks.list({}, ...args);
    for (const other of tasks) {
      if (other.id === task.id) continue;
      if (other.status === "done" || other.status === "cancelled") continue;
      if (this.folderKey(other) !== key) continue;
      const inReviewCode =
        other.status === "in_review" &&
        other.kind === "code" &&
        Boolean(other.worktree);
      if (!other.holder && !inReviewCode) continue;
      if (await this.usesWorkspaceFolder(other, ...args)) return other;
    }
    return undefined;
  }

  /** Settles a task blocked waiting on its folder, for the person. */
  private async blockOnFolder(
    taskId: string,
    who: string,
    why: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    const waiting: TaskWaiting = { on: "folder", who, why };
    try {
      return await this.park(
        taskId,
        { status: "blocked", holder: null, waiting },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError && task.status === "backlog") {
        await this.deps.tasks.settle(taskId, { status: "todo" }, ...args);
        return await this.park(
          taskId,
          { status: "blocked", holder: null, waiting },
          ...args
        );
      }
      if (error instanceof TaskTransitionError) {
        return this.deps.tasks.get(taskId, ...args);
      }
      throw error;
    }
  }

  /**
   * Makes sure the task has its own folder, going up the tasks above it.
   * @summary A parent without a folder gets one first (from the branch of the
   * task above it, or the branch checked out for the main task); when the agent
   * of the task above worked before it divided its work is committed there
   * first; the folder of the task opens from the branch of the task above and
   * is stored on it.
   * @private
   */
  private async ensureFolder(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const delivery = this.activeDelivery;
    if (!delivery) {
      throw new TaskError("Git is off, and this task has a folder of its own");
    }
    if (this.hasOwnFolder(task)) {
      const present = await delivery.present(task.worktree!);
      if (!present) {
        throw new TaskError(
          `The folder of this task is gone: ${task.worktree!.path}`
        );
      }
      return task;
    }
    let parent: TaskView | undefined;
    if (task.parentId) {
      parent = await this.deps.tasks.get(task.parentId, ...args);
      if (parent.kind !== "code") {
        throw new TaskError(
          "The task above this one is not a code task, so it has no folder"
        );
      }
      parent = await this.ensureFolder(parent, ...args);
      if (parent.runId) {
        const committed = await delivery.commitAll(
          parent.worktree!,
          parent.title
        );
        if (committed.movedFrom) {
          await this.warningRow(
            parent.id,
            `The work was on the branch ${committed.movedFrom} and was brought to ${parent.worktree!.branch}.`,
            ...args
          );
        }
        if (committed.problem) {
          throw new TaskError(committed.problem);
        }
      }
    }
    const from = parent?.worktree?.branch;
    const opened = await delivery.open({
      taskId: task.id,
      workspaceId: task.workspaceId ?? parent?.workspaceId ?? "",
      ...(from ? { from } : {}),
    });
    const updated = await this.deps.tasks.settle(
      task.id,
      { worktree: opened, branch: opened.branch },
      ...args
    );
    await this.applyBringIn(updated, opened, ...args);
    return this.deps.tasks.get(task.id, ...args);
  }

  /** Leaves a `warning` row in the thread of a task, never failing the caller. */
  private async warningRow(
    taskId: string,
    text: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.deps.tasks.say(
        { taskId, kind: "warning", author: "program", text },
        ...args
      );
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "warningRow", true)).for(
        this.warningRow
      );
      log.warn("Could not store a warning row of a task", {
        taskId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * The first code subtask created after a conflict of a main task takes the
   * base branch the program kept in the `merge` row of that main task.
   * @private
   */
  private async applyBringIn(
    task: TaskView,
    worktree: TaskWorktree,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const delivery = this.activeDelivery;
    if (!delivery) return;
    let main: TaskView = task;
    const seen = new Set<string>([task.id]);
    while (main.parentId) {
      const above = await this.deps.tasks
        .get(main.parentId, ...args)
        .catch(() => undefined);
      if (!above || seen.has(above.id)) break;
      seen.add(above.id);
      main = above;
    }
    if (main.id === task.id) return;
    const thread = await this.deps.tasks
      .wholeThread(main.id, ...args)
      .catch(() => []);
    const pending = [...thread]
      .reverse()
      .find(
        (row) =>
          row.kind === "merge" && typeof row.facts?.bringIn === "string"
      );
    if (!pending) return;
    const into = pending.facts!.bringIn as string;
    const tasks = await this.deps.tasks.list({}, ...args);
    const under = tasks.filter((candidate) => {
      if (candidate.kind !== "code" || candidate.id === main.id) return false;
      if (candidate.createdAt < pending.createdAt) return false;
      let cursor = candidate;
      const walked = new Set<string>();
      while (cursor.parentId && !walked.has(cursor.id)) {
        walked.add(cursor.id);
        if (cursor.parentId === main.id) return true;
        const next = tasks.find((entry) => entry.id === cursor.parentId);
        if (!next) return false;
        cursor = next;
      }
      return false;
    });
    under.sort(
      (left, right) =>
        left.createdAt - right.createdAt ||
        (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
    );
    if (under[0]?.id !== task.id) return;
    try {
      await delivery.merge({
        path: worktree.path,
        into: worktree.branch,
        branch: into,
        message: `Merge task: ${main.title}`,
        leaveConflict: true,
      });
    } catch (error: unknown) {
      await this.warningRow(
        task.id,
        `The branch ${into} could not be brought in: ${
          error instanceof Error ? error.message : String(error)
        }`,
        ...args
      );
    }
  }

  /** Prepares the folder a code task runs in; false when it waits instead. */
  private async prepareCodeFolder(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const delivery = this.activeDelivery;
    const own = this.hasOwnFolder(task);
    if (own && !delivery) {
      await this.blockOnFolder(
        task.id,
        "person",
        "Git is off, and this task has a folder of its own",
        ...args
      );
      return false;
    }
    if (own && delivery) {
      if (!(await delivery.present(task.worktree!))) {
        await this.blockOnFolder(
          task.id,
          "person",
          `The folder of this task is gone: ${task.worktree!.path}`,
          ...args
        );
        return false;
      }
      return true;
    }
    const wants = task.worktrees ?? this.settings().worktrees;
    let available: { ok: boolean; branch?: string } = { ok: false };
    if (delivery && wants) {
      available = await delivery.available(task.workspaceId ?? "");
    }
    if (delivery && wants && available.ok) {
      await this.ensureFolder(task, ...args);
      return true;
    }
    const key = this.folderKey(task);
    const outcome = await this.serial(this.folderQueues, key, async () => {
      const taken = await this.folderHolderFor(task, ...args);
      if (taken) return taken;
      if (delivery) {
        try {
          const root = await this.workspaceRoot(task.workspaceId);
          const baseCommit = await delivery.snapshot(root);
          const branch =
            available.branch ??
            task.worktree?.branch ??
            task.branch ??
            "HEAD";
          await this.deps.tasks.settle(
            task.id,
            {
              worktree: {
                path: root,
                branch,
                base: branch,
                baseCommit,
                workspaceId: task.workspaceId ?? "",
              },
            },
            ...args
          );
          const main = await this.mainTaskOf(task, ...args);
          if (main && main.id !== task.id && !main.worktree) {
            await this.deps.tasks.settle(
              main.id,
              {
                worktree: {
                  path: root,
                  branch,
                  base: branch,
                  baseCommit,
                  workspaceId: task.workspaceId ?? "",
                },
              },
              ...args
            );
          }
        } catch (error: unknown) {
          const { log } = (
            await this.logCtx(args, "prepareCodeFolder", true)
          ).for(this.prepareCodeFolder);
          log.warn("Could not snapshot the folder of the workspace", {
            taskId: task.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return undefined;
    });
    if (outcome) {
      await this.deps.tasks.settle(
        task.id,
        {
          holder: null,
          waiting: {
            on: "folder",
            who: outcome.id,
            why: `${outcome.title} is using the folder`,
          },
        },
        ...args
      );
      return false;
    }
    return true;
  }

  /** The task at the root above a task, reading the parents by their ids. */
  private async mainTaskOf(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    let current: TaskView | undefined = task;
    const seen = new Set<string>([task.id]);
    while (current?.parentId) {
      const parent: TaskView | undefined = await this.deps.tasks
        .get(current.parentId, ...args)
        .catch(() => undefined);
      if (!parent || seen.has(parent.id)) break;
      seen.add(parent.id);
      current = parent;
    }
    return current && current.id !== task.id ? current : undefined;
  }

  /**
   * Settles a task that waits for the folder another code task uses, without
   * a holder, keeping its status.
   */
  private async waitForFolderHolder(
    taskId: string,
    holder: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.deps.tasks.settle(
      taskId,
      {
        holder: null,
        waiting: {
          on: "folder",
          who: holder.id,
          why: `${holder.title} is using the folder`,
        },
      },
      ...args
    );
  }

  /** The text of a merge that was refused for the branch or the files of the person. */
  private mergeRefusalText(
    task: TaskView,
    targetPath: string,
    into: string,
    reason: "wrong-branch" | "dirty" | "busy",
    detail: string,
    files: string[],
    ownFolder = false
  ): string {
    if (reason === "wrong-branch") {
      const who =
        task.parentId && !ownFolder
          ? `The folder of the task above (${targetPath})`
          : "Your copy of the project";
      const detached = detail === "" || detail === "no branch";
      return detached
        ? `${who} is on no branch, and the task goes to ${into}. Change to it and approve again.`
        : `${who} is on the branch ${detail}, and the task goes to ${into}. Change to it and approve again.`;
    }
    if (reason === "dirty") {
      return `You have changes in files that this task also changed: ${files.join(", ")}. Commit or put them away, and approve again.`;
    }
    return `A git operation is open in ${targetPath}. Finish it and approve again.`;
  }

  /** Messages of the checks, verdict and report of a task, for its finished summary. */
  private async summaryParts(
    task: TaskView,
    thread: readonly TaskMessageView[]
  ): Promise<Pick<TaskFinished, "checks" | "rounds" | "verdict" | "report">> {
    const checks = new Map<string, string>();
    for (const row of thread) {
      if (row.kind !== "check") continue;
      const name = row.facts?.name;
      const result = row.facts?.result;
      if (typeof name === "string" && typeof result === "string") {
        checks.set(name, result);
      }
    }
    const verdict = [...thread]
      .reverse()
      .find(
        (row) => row.kind === "verdict" && row.facts?.verdict === "approve"
      );
    const report = [...thread].reverse().find((row) => row.kind === "report");
    return {
      checks: [...checks.entries()].map(([name, result]) => ({
        name,
        result,
      })),
      rounds: task.rounds ?? 0,
      ...(verdict
        ? { verdict: { by: verdict.author, text: verdict.text.slice(-4000) } }
        : {}),
      ...(report ? { report: report.text.slice(-20000) } : {}),
    };
  }

  /** The finished summary of a code task with its own folder, made before its merge. */
  private async summarize(
    task: TaskView,
    worktree: TaskWorktree,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskFinished> {
    const delivery = this.activeDelivery;
    if (!delivery) throw new TaskError("Git is off, so no summary can be made");
    const summary = await delivery.summary(worktree, worktree.baseCommit);
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    const parts = await this.summaryParts(task, thread);
    return {
      at: Date.now(),
      into: worktree.base,
      base: worktree.baseCommit,
      commits: summary.commits,
      files: summary.files,
      ...(summary.filesTruncated ? { filesTruncated: true as const } : {}),
      ...parts,
    };
  }

  /** The finished summary of a task that runs in the folder of the workspace. */
  private async summaryFromChange(
    task: TaskView,
    worktree: TaskWorktree,
    change: TaskChange,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskFinished> {
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    const parts = await this.summaryParts(task, thread);
    const files = change.files
      .slice(0, 100)
      .map((path) => ({ path }));
    return {
      at: Date.now(),
      into: worktree.base,
      base: worktree.baseCommit,
      commits: 0,
      files,
      ...(change.files.length > 100 ? { filesTruncated: true as const } : {}),
      ...parts,
    };
  }

  /** Cancels a run and remembers it as the flow's own only when the run was active. */
  private async cancelRun(
    runId: string,
    reason: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const result = await this.deps.runs.cancel(runId, reason, ...args);
    if (result?.cancelled) this.cancelledByFlow.add(runId);
  }

  /** Cancels the run a task has, an agent run or a workflow run, remembering it as the flow's own. */
  private async stopRun(
    task: Pick<TaskView, "runId" | "workflowId" | "agentProfileId">,
    reason: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const runId = task.runId;
    if (!runId) return;
    if (task.workflowId && !task.agentProfileId && this.deps.workflows) {
      this.cancelledByFlow.add(runId);
      await this.deps.workflows.cancelRun(runId, reason, ...args);
      return;
    }
    await this.cancelRun(runId, reason, ...args);
  }

  private async assignNow(
    taskId: string,
    target: TaskAssignTarget,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.status === "done" || task.status === "cancelled") {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot be claimed from ${task.status}`
      );
    }
    const targetAgentId =
      target?.kind === "agent" ? target.agentProfileId : undefined;
    const held = await this.heldByPause(targetAgentId, ...args);
    if (held && targetAgentId) {
      if (order.by === "person") throw new TaskTransitionError(held);
      await this.markPausedWaiting(task, targetAgentId, held, ...args);
      return this.deps.tasks.get(taskId, ...args);
    }
    if (target?.kind === "agent") {
      if (await this.refusedByProject(task, order, ...args)) return task;
    }
    if (await this.isLeadMain(task, ...args)) {
      throw new TaskTransitionError(
        "The lead works on this task: write to it in its conversation"
      );
    }
    await this.assertNoOpenQuestion(taskId, ...args);
    const approveOnce = this.memoizedApproval(order);
    if (target?.kind === "agent") {
      const runtime = await this.deps.profiles.runtimeForRun(
        target.agentProfileId,
        undefined,
        ...args
      );
      await this.assertNoOpenNeeds(taskId, ...args);
      await this.checkApproval(order, runtime.approvalMode, approveOnce);
    }
    if (target?.kind === "workflow" && target.check) {
      await target.check();
    }
    await this.stopReviewHolder(task, undefined, ...args);
    if (task.runId) {
      await this.stopRun(task, undefined, ...args);
    }
    const agentTarget = target?.kind === "agent";
    const reset =
      task.status === "in_progress" ||
      task.status === "blocked" ||
      task.status === "in_review"
        ? "todo"
        : undefined;
    // An agent route claims the task in the same write, so the choosing queue never sees a
    // free slot while the new run starts; every other target frees it here.
    const holder = agentTarget ? this.newHolder() : null;
    await this.deps.tasks.settle(
      taskId,
      {
        agentProfileId: target?.kind === "agent" ? target.agentProfileId : null,
        workflowId: target?.kind === "workflow" ? target.workflowId : null,
        sessionId: null,
        runId: null,
        holder,
        ...(reset ? { status: reset } : {}),
      },
      ...args
    );
    if (!target) return this.deps.tasks.get(taskId, ...args);
    if (target.kind === "agent") {
      return this.runStart(taskId, order, holder as string, ...args);
    }
    const fresh = await this.deps.tasks.get(taskId, ...args);
    if (target.kind === "workflow") {
      const started = await target.start(fresh);
      return this.deps.tasks.setRoute(
        taskId,
        { runId: started.runId },
        ...args
      );
    }
    const started = await target.start(fresh);
    return this.deps.tasks.setRoute(
      taskId,
      { sessionId: started.sessionId },
      ...args
    );
  }

  /**
   * @description Whether the project of a task starts nothing now
   * @summary Asked only for a task that is not at work: `in_progress`,
   * `in_review` or a task whose `waiting.who` is `program` goes on. For a task
   * in `todo`, `backlog` or `blocked` of a stopped project, an order of the
   * person throws `409` with the text of {@link ProjectPausedError}; any other
   * order answers `true` and the caller leaves the task as it is.
   * @param {TaskView} task - the task.
   * @param {{ by?: string }} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} true when the caller must not write or deliver.
   * @throws {TaskTransitionError} (409) for an order of the person.
   * @private
   */
  private async refusedByProject(
    task: TaskView,
    order: { by?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (
      task.status === "in_progress" ||
      task.status === "in_review" ||
      task.waiting?.who === "program"
    ) {
      return false;
    }
    if (
      task.status !== "todo" &&
      task.status !== "backlog" &&
      task.status !== "blocked"
    ) {
      return false;
    }
    if (!this.deps.projects) return false;
    const stop = await this.deps.projects.stopped(
      {
        ...(task.projectId ? { projectId: task.projectId } : {}),
        ...(task.workspaceId ? { workspaceId: task.workspaceId } : {}),
      },
      ...args
    );
    if (!stop) return false;
    if (order?.by === "person") {
      throw new TaskTransitionError(projectPausedText(stop));
    }
    return true;
  }

  /**
   * @description Start what may start, and tell the tasks whose messages waited
   * @summary Calls {@link next}. With a project, first tells each `blocked`
   * task of it with no `stoppedBy` and messages waiting (`heldOf` above 0):
   * releases it with what waited, in the order said, through the release path
   * of a task the person stopped.
   * @param {string} [projectId] - the project whose blocked tasks are released first.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves when the releases and the choosing pass end.
   * @category Tasks
   */
  async startReady(
    projectId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "startReady", true);
    if (projectId) {
      const tasks = await this.deps.tasks.list({ projectId }, ...args);
      for (const task of tasks) {
        if (task.status !== "blocked" || task.stoppedBy) continue;
        if ((await this.heldOf(task.id, ...args)) <= 0) continue;
        await this.enqueueTask(task.id, async () => {
          const fresh = await this.deps.tasks.get(task.id, ...args);
          if (fresh.status !== "blocked" || fresh.stoppedBy) return;
          if ((await this.waitingMessages(fresh, ...args)).length === 0) return;
          await this.releaseStopped(fresh, undefined, undefined, ...args);
        });
      }
    }
    await this.next(...args);
  }

  private async startNow(
    taskId: string,
    order: TaskOrder & { force?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (await this.refusedByProject(task, order, ...args)) return task;
    const startAgent = await this.agentIdForTask(task, ...args);
    const held = await this.heldByPause(startAgent, ...args);
    if (held) {
      if (order.by === "person") throw new TaskTransitionError(held);
      await this.markPausedWaiting(task, startAgent!, held, ...args);
      return this.deps.tasks.get(taskId, ...args);
    }
    await this.assertNoOpenQuestion(taskId, ...args);
    if (await this.isLeadMain(task, ...args)) {
      await this.tellNow(
        taskId,
        "The person asks you to go on with this task.",
        `task-message-${taskId}`,
        { status: "in_progress" },
        ...args
      );
      return this.deps.tasks.get(taskId, ...args);
    }
    if (task.stoppedBy === "person" && order.by === "person") {
      await this.releaseStopped(task, undefined, undefined, ...args);
      return this.deps.tasks.get(taskId, ...args);
    }
    return this.runStart(taskId, order, undefined, ...args);
  }

  /** The body of {@link TaskFlowService.stop}, already in the queue of the task. */
  private async stopNow(
    taskId: string,
    order: TaskOrder & { reason?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (task.workflowId) {
      throw new TaskTransitionError(
        "A workflow is not stopped: cancel the task, or the run in the workflow"
      );
    }
    if (!task.runId || !(await this.runActive(task, ...args))) {
      throw new TaskTransitionError("Nothing of this task is running");
    }
    await this.cancelRun(task.runId, order.reason, ...args);
    const byPerson = order.by === "person";
    const reason = order.reason?.trim() ? order.reason : undefined;
    const messageId = task.waiting?.messageId;
    const stopped = await this.park(
      taskId,
      {
        status: "blocked",
        holder: null,
        stoppedBy: byPerson ? "person" : "agent",
        waiting: byPerson
          ? {
              on: "person",
              who: "person",
              why: "Stopped by the person",
              ...(messageId ? { messageId } : {}),
            }
          : {
              on: "agent",
              who: order.by,
              why: `Stopped: ${reason ?? ""}`.trim(),
              ...(messageId ? { messageId } : {}),
            },
      },
      ...args
    );
    await this.deps.tasks.say(
      {
        taskId,
        kind: "status",
        author: order.by,
        text: byPerson
          ? `Stopped by the person${reason ? `: ${reason}` : ""}`
          : `Stopped by ${order.by}${reason ? `: ${reason}` : ""}`,
      },
      ...args
    );
    if (!byPerson) {
      const waiting = await this.waitingMessages(stopped, ...args);
      if (waiting.length > 0) {
        const text = waiting.map((row) => row.text).join("\n\n");
        const last = waiting[waiting.length - 1];
        await this.tellNow(
          taskId,
          text,
          `task-message-${last.id}`,
          { by: order.by },
          ...args
        );
      }
    }
    return this.deps.tasks.get(taskId, ...args);
  }

  /**
   * Tells one released agent in one turn: the first line (the answer, or the
   * person's release text), then what waited in the order said. Every text
   * that waited is cut to its last 10,000 characters when the whole passes
   * 200,000.
   */
  private async releaseText(
    first: string,
    waited: readonly TaskMessageView[],
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    return this.releaseTextWith(
      first,
      "This waited for you while you were stopped, in the order it was said:",
      waited,
      ...args
    );
  }

  /**
   * Tells one released agent in one turn: the first line, then the header and
   * what waited in the order said. Every text that waited is cut to its last
   * 10,000 characters when the whole passes 200,000.
   */
  private async releaseTextWith(
    first: string,
    header: string,
    waited: readonly TaskMessageView[],
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    if (!waited.length) return first;
    const form = await this.releaseForm(header, waited, ...args);
    return [first, "", form].join("\n");
  }

  /** The header and the waited rows of a release form, in the order said. */
  private async releaseForm(
    header: string,
    waited: readonly TaskMessageView[],
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    if (!waited.length) return "";
    const names = await this.profileNameMap(...args);
    const line = (row: TaskMessageView, text: string): string => {
      const label =
        WAITED_LABELS[row.kind] ??
        (row.author === "person"
          ? "From the person"
          : `From ${names.get(row.author) ?? row.author}`);
      return `- ${label}: ${text}`;
    };
    const compose = (texts: readonly string[]): string =>
      [header, ...waited.map((row, index) => line(row, texts[index]))].join("\n");
    let texts = waited.map((row) => row.text);
    let whole = compose(texts);
    if (whole.length > 200_000) {
      texts = texts.map((text) => `(cut)\n${text.slice(-10_000)}`);
      whole = compose(texts);
    }
    return whole;
  }

  /** The name of an agent profile, its id when it cannot be read. */
  private async agentNameOf(
    agentId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    return this.deps.profiles.displayName(agentId, ...args);
  }

  /**
   * The agent profile that runs or leads the work of a task: its own, or the
   * lead of the team of its main task.
   * @private
   */
  private async agentIdForTask(
    task: Pick<TaskView, "agentProfileId" | "sessionId" | "runId" | "teamId">,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (task.agentProfileId) return task.agentProfileId;
    if (task.sessionId && !task.runId) {
      const session = await this.sessionOf(task.sessionId, ...args).catch(
        () => undefined
      );
      if (
        session?.agentProfileId &&
        (session.orchestration || session.agentMain)
      ) {
        return session.agentProfileId;
      }
    }
    if (task.teamId && this.deps.hierarchies) {
      const rules = await this.rulesFor({ teamId: task.teamId }, ...args).catch(
        () => undefined
      );
      if (rules) return rules.leadAgentId;
    }
    return undefined;
  }

  /**
   * Why the program must not start work on an agent now, when a person paused it
   * @summary `<name> is paused`, with `: <reason>` when the pause has one; an
   * agent that is not paused, or does not exist, answers `undefined`.
   * @private
   */
  private async heldByPause(
    agentId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (!agentId) return undefined;
    let pause: AgentPause | undefined;
    try {
      const pausedOf = this.deps.profiles.pausedOf;
      pause =
        typeof pausedOf === "function"
          ? await pausedOf.call(this.deps.profiles, agentId, ...args)
          : (await this.deps.profiles.getStored(agentId, ...args))?.paused;
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "heldByPause", true)).for(
        this.heldByPause
      );
      log.warn("Could not read the pause of an agent; the work goes on", {
        agentId,
        error: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
    if (!pause) return undefined;
    return agentPausedText(await this.agentNameOf(agentId, ...args), pause);
  }

  /** Keeps a task waiting for the pause of its agent, without changing its status. */
  private async markPausedWaiting(
    task: TaskView,
    agentId: string,
    why: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    if (task.kind === "talk") {
      await this.endTalk(task, why, ...args);
      return this.deps.tasks.get(task.id, ...args);
    }
    if (
      task.waiting?.on === "paused" &&
      task.waiting?.who === agentId &&
      task.waiting?.why === why &&
      !task.holder
    ) {
      return this.deps.tasks.get(task.id, ...args);
    }
    try {
      await this.deps.tasks.settle(
        task.id,
        {
          holder: null,
          waiting: { on: "paused", who: agentId, why },
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
    if (task.requesterSessionId) {
      this.follow(this.notifyIdle(task.requesterSessionId, ...args));
    }
    return this.deps.tasks.get(task.id, ...args);
  }

  /**
   * Keeps a text that was to be told while the agent is paused: the thread row
   * it names stays, or a `message` row `kept-<id>` is written; a `status` row
   * with `facts.held` names it, and the task waits `blocked` on the pause.
   * Answers the id of the row whose text waits.
   * @private
   */
  private async keepForPause(
    task: TaskView,
    text: string,
    messageId: string,
    why: string,
    agentId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    if (task.kind === "talk") {
      await this.endTalk(task, why, ...args);
      return messageId;
    }
    const thread = await this.threadOf(task.id, ...args);
    const prefixed = messageId.startsWith("task-message-");
    const base = prefixed
      ? messageId.slice("task-message-".length)
      : messageId;
    let rowId: string;
    if (prefixed && thread.some((row) => row.id === base)) {
      rowId = base;
    } else {
      const keptId = `kept-${base}`;
      if (!thread.some((row) => row.id === keptId)) {
        await this.deps.tasks.say(
          {
            id: keptId,
            taskId: task.id,
            kind: "message",
            author: "program",
            text,
          },
          ...args
        );
      }
      rowId = keptId;
    }
    const heldId = `held-${rowId}`;
    if (!thread.some((row) => row.id === heldId)) {
      await this.deps.tasks.say(
        {
          id: heldId,
          taskId: task.id,
          kind: "status",
          author: "program",
          text: "Held while the agent is paused",
          facts: { held: rowId },
        },
        ...args
      );
    }
    try {
      await this.park(
        task.id,
        {
          status: "blocked",
          holder: null,
          waiting: { on: "paused", who: agentId, why },
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
    return rowId;
  }

  /** The note `task_message` answers when a paused agent keeps the row for later. */
  private async keptNote(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const name = task.agentProfileId
      ? await this.agentNameOf(task.agentProfileId, ...args)
      : "The agent";
    return `${name} is paused. It reads your message when it is resumed.`;
  }

  /** Agent profile names by id, for the text of a release. */
  private async profileNameMap(
    ...args: MaybeContextualArg<any>
  ): Promise<Map<string, string>> {
    const profiles = this.deps.profiles;
    if (typeof profiles.list !== "function") return new Map();
    try {
      return new Map(
        (await profiles.list(...args)).map((profile) => [
          profile.id,
          profile.name,
        ])
      );
    } catch {
      return new Map();
    }
  }

  /**
   * Releases a task the person stopped: one turn with what waited (a fresh
   * message id when no row was told); `true` when told.
   */
  private async releaseStopped(
    task: TaskView,
    personText: string | undefined,
    personRow: TaskMessageView | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const waiting = await this.waitingMessages(task, ...args);
    const first =
      personText !== undefined
        ? `From the person: ${personText}`
        : "The person asks you to go on.";
    const text = await this.releaseText(
      first,
      waiting.filter((row) => row.id !== personRow?.id),
      ...args
    );
    const last = waiting[waiting.length - 1] ?? personRow;
    // With no row told a fresh id keeps a second release from colliding with the first.
    const id = last ? `task-message-${last.id}` : `task-message-${randomUUID()}`;
    const outcome = await this.tellNow(
      task.id,
      text,
      id,
      { status: "in_progress", by: "person" },
      ...args
    );
    return outcome === "delivered";
  }

  private memoizedApproval(
    order: TaskOrder
  ): (() => Promise<unknown>) | undefined {
    const approve = order.approve;
    if (!approve) return undefined;
    let called: Promise<unknown> | undefined;
    return () => {
      called ??= approve();
      return called;
    };
  }

  private approveFor(
    task: TaskView,
    order: TaskOrder,
    approveOnce: (() => Promise<unknown>) | undefined
  ): (() => Promise<unknown>) | undefined {
    if (order.by === "person") return approveOnce;
    if (task.requesterSessionId) return undefined;
    return async () => {
      throw new TaskTransitionError(
        "This agent has a wider mode: start it yourself"
      );
    };
  }

  private assertAgent(task: TaskView): void {
    if (!task.agentProfileId) {
      throw new TaskTransitionError("Choose an agent first");
    }
  }

  private async assertNoOpenNeeds(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const open = (await this.deps.tasks.dependenciesOf(taskId, ...args)).filter(
      (need) => need.status !== "done"
    );
    if (open.length > 0) {
      throw new TaskTransitionError(
        `Waits for: ${open.map((need) => need.title).join(", ")}`
      );
    }
  }

  private async checkApproval(
    order: TaskOrder,
    mode: string | undefined,
    approve: (() => Promise<unknown>) | undefined
  ): Promise<void> {
    if (order.by !== "person" || !approve || !mode) return;
    const permissions =
      this.deps.permissions ??
      Service.get<PermissionPresetService>("harness-permissions");
    await permissions.approveAgentStart(
      mode as Parameters<PermissionPresetService["approveAgentStart"]>[0],
      approve
    );
  }

  /**
   * Claims a task for a run: checks its open needs and budget, and a forced
   * start cancels the old run and clears the route fields before claiming with
   * a new holder.
   */
  private async claimForRun(
    task: TaskView,
    order: TaskOrder & { force?: boolean },
    onForce: (() => Promise<void>) | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ holder?: string; early?: TaskView }> {
    await this.assertNoOpenNeeds(task.id, ...args);
    const stop = await this.budgetStop(task, ...args);
    if (stop) {
      if (order.by === "person") {
        throw new TaskTransitionError(budgetReachedText(stop));
      }
      return { early: await this.markBudgetWaiting(task, stop, ...args) };
    }
    if (order.force) {
      if (onForce) await onForce();
      const current = await this.deps.tasks.get(task.id, ...args);
      if (!CLAIMABLE.includes(current.status)) {
        throw new TaskTransitionError(
          `Task "${task.id}" cannot be claimed from ${current.status}`
        );
      }
      const holder = this.newHolder();
      if (current.runId) {
        await this.stopRun(current, undefined, ...args);
      }
      await this.deps.tasks.settle(
        task.id,
        {
          holder,
          runId: null,
          sessionId: null,
          ...(current.status === "in_progress" ? { status: "todo" } : {}),
          expectedHolder: current.holder ?? null,
        },
        ...args
      );
      return { holder };
    }
    const holder = this.newHolder();
    await this.deps.tasks.claim(
      task.id,
      { holder, from: ["backlog", "todo", "blocked", "in_review"] },
      ...args
    );
    return { holder };
  }

  /** Starts the workflow run of a task, once its route and holder are set. */
  private async startWorkflowNow(
    taskId: string,
    order: TaskWorkflowOrder,
    preclaimed: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    const workflowId = order.workflowId ?? task.workflowId;
    if (!workflowId) {
      throw new TaskTransitionError("Choose a workflow first");
    }
    const workflows = this.deps.workflows;
    if (!workflows) {
      throw new TaskTransitionError("Workflows are not available");
    }
    if (task.teamId && this.deps.hierarchies) {
      const rules = await this.rulesFor(task, ...args);
      if (!rules) {
        return await this.lostTeam(taskId, ...args);
      }
    }
    const approveOnce = this.memoizedApproval(order);
    let holder: string;
    if (preclaimed) {
      const folderWait = task.waiting?.on === "folder";
      if (
        (!folderWait &&
          task.status !== "todo" &&
          task.status !== "backlog") ||
        task.holder !== preclaimed
      ) {
        return task;
      }
      holder = preclaimed;
    } else {
      const claimed = await this.claimForRun(
        task,
        order,
        undefined,
        ...args
      );
      if (claimed.early) return claimed.early;
      holder = claimed.holder!;
    }
    try {
      const fresh = await this.deps.tasks.get(taskId, ...args);
      if (
        fresh.holder !== holder ||
        fresh.status === "done" ||
        fresh.status === "cancelled"
      ) {
        return fresh;
      }
      await this.deps.tasks.setRoute(
        taskId,
        { workflowId, agentProfileId: null, runId: null, sessionId: null },
        ...args
      );
      const input =
        order.input !== undefined
          ? order.input
          : await this.workflowInput(fresh, ...args);
      const approve = this.approveFor(fresh, order, approveOnce);
      const workflow = workflows.get
        ? await workflows.get(workflowId, ...args).catch(() => undefined)
        : undefined;
      const run = await workflows.run(
        workflowId,
        {
          input,
          variables: { ...(order.variables ?? {}), taskId: fresh.id },
          ...(order.provider ? { provider: order.provider } : {}),
          ...(order.model ? { model: order.model } : {}),
          ...(order.agentProfileId
            ? { agentProfileId: order.agentProfileId }
            : {}),
          ...(fresh.workspaceId ? { workspaceId: fresh.workspaceId } : {}),
          ...(workflow?.publishedRevision !== undefined
            ? { revision: "published" as const }
            : {}),
          wait: false,
        },
        {
          ...(approve ? { approve } : {}),
          cause: { kind: "task", text: fresh.title },
        },
        ...args
      );
      const after = await this.deps.tasks.get(taskId, ...args);
      if (after.status === "cancelled") {
        this.cancelledByFlow.add(run.id);
        await workflows.cancelRun(run.id, undefined, ...args);
        return this.deps.tasks.settle(taskId, { runId: run.id }, ...args);
      }
      return await this.deps.tasks.settle(
        taskId,
        { runId: run.id, status: "in_progress" },
        ...args
      );
    } catch (error: unknown) {
      return this.failStart(
        taskId,
        order,
        task.status === "in_progress" ? "todo" : task.status,
        error,
        ...args
      );
    }
  }

  /** The text a workflow run receives: the task, its criteria and the messages of its thread. */
  private async workflowInput(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const parts: string[] = [taskContext(task)];
    if (task.acceptance?.length) {
      parts.push(
        ["Criteria:", ...task.acceptance.map((item) => `- ${item}`)].join("\n")
      );
    }
    const thread = await this.threadOf(task.id, ...args);
    const messages = thread
      .filter((row) => row.kind === "message")
      .map((row) => row.text);
    if (messages.length) parts.push(messages.join("\n\n"));
    const whole = parts.join("\n\n");
    return whole.length <= 20000 ? whole : whole.slice(-20000);
  }

  private async runStart(
    taskId: string,
    order: TaskOrder & { force?: boolean },
    preclaimed: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.workflowId && !task.agentProfileId) {
      return this.startWorkflowNow(taskId, order, preclaimed, ...args);
    }
    const held = await this.heldByPause(task.agentProfileId, ...args);
    if (held) {
      if (task.kind === "talk") {
        await this.endTalk(task, held, ...args);
        return this.deps.tasks.get(taskId, ...args);
      }
      if (order.by === "person" && !preclaimed) {
        throw new TaskTransitionError(held);
      }
      await this.markPausedWaiting(task, task.agentProfileId!, held, ...args);
      return this.deps.tasks.get(taskId, ...args);
    }
    if (task.teamId && this.deps.hierarchies) {
      const rules = await this.rulesFor(task, ...args);
      if (!rules) {
        return await this.lostTeam(taskId, ...args);
      }
    }
    const approveOnce = this.memoizedApproval(order);
    if (!preclaimed) this.assertAgent(task);
    let holder: string;
    if (preclaimed) {
      const folderWait = task.waiting?.on === "folder";
      if (
        (!folderWait &&
          task.status !== "todo" &&
          task.status !== "backlog") ||
        task.holder !== preclaimed
      ) {
        return task;
      }
      holder = preclaimed;
    } else {
      const claimed = await this.claimForRun(
        task,
        order,
        async () => {
          const runtime = await this.deps.profiles.runtimeForRun(
            task.agentProfileId!,
            undefined,
            ...args
          );
          await this.checkApproval(order, runtime.approvalMode, approveOnce);
        },
        ...args
      );
      if (claimed.early) return claimed.early;
      holder = claimed.holder!;
    }

    try {
      let fresh = await this.deps.tasks.get(taskId, ...args);
      if (
        fresh.holder !== holder ||
        fresh.status === "done" ||
        fresh.status === "cancelled"
      ) {
        return fresh;
      }
      if (
        preclaimed &&
        fresh.status !== "todo" &&
        fresh.status !== "backlog" &&
        fresh.waiting?.on !== "folder"
      ) {
        return fresh;
      }
      this.assertAgent(fresh);
      if (fresh.kind === "code") {
        const ready = await this.prepareCodeFolder(fresh, ...args);
        if (!ready) {
          return this.deps.tasks.get(taskId, ...args);
        }
        fresh = await this.deps.tasks.get(taskId, ...args);
        if (
          fresh.holder !== holder ||
          fresh.status === "done" ||
          fresh.status === "cancelled"
        ) {
          return fresh;
        }
        if (this.deps.checks && this.hasOwnFolder(fresh)) {
          const handed = await this.startSetupPhase(
            fresh,
            holder!,
            order,
            Boolean(preclaimed),
            ...args
          );
          if (handed) return handed;
        }
      }
      return await this.launchAgent(
        taskId,
        order,
        holder!,
        Boolean(preclaimed),
        ...args
      );
    } catch (error: unknown) {
      return this.failStart(
        taskId,
        order,
        task.status === "in_progress" ? "todo" : task.status,
        error,
        ...args
      );
    }
  }

  /** Starts or continues the run of a task, once its folder and setup are ready. */
  private async launchAgent(
    taskId: string,
    order: TaskOrder & { force?: boolean; preferredRunId?: string },
    holder: string,
    preclaimed: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    const held = await this.heldByPause(task.agentProfileId, ...args);
    if (held) {
      if (task.kind === "talk") {
        await this.endTalk(task, held, ...args);
        return this.deps.tasks.get(taskId, ...args);
      }
      if (order.by === "person" && !preclaimed) {
        throw new TaskTransitionError(held);
      }
      await this.markPausedWaiting(task, task.agentProfileId!, held, ...args);
      return this.deps.tasks.get(taskId, ...args);
    }
    const fallbackStatus: TaskStatus =
      task.status === "in_progress" ? "todo" : task.status;
    const force = Boolean(order.force) && !preclaimed;
    const approveOnce = this.memoizedApproval(order);
    try {
      if (preclaimed) this.assertAgent(task);
      if (!force) {
        await this.deps.profiles.runtimeForRun(
          task.agentProfileId!,
          undefined,
          ...args
        );
        await this.assertNoOpenNeeds(taskId, ...args);
      }
      const fresh = await this.deps.tasks.get(taskId, ...args);
      if (
        fresh.holder !== holder ||
        fresh.status === "done" ||
        fresh.status === "cancelled"
      ) {
        return fresh;
      }
      if (
        preclaimed &&
        fresh.status !== "todo" &&
        fresh.status !== "backlog" &&
        fresh.waiting?.on !== "folder"
      ) {
        return fresh;
      }
      this.assertAgent(fresh);
      let prompt: string;
      if (fresh.kind === "talk") {
        const roomId = await this.roomOfTalk(fresh, ...args);
        if (roomId) {
          const runId =
            fresh.runId ??
            (await this.continuableTalkRunOf(fresh, undefined, ...args)).runId;
          const prepared = await this.prepareRoomTurn(
            fresh,
            roomId,
            runId,
            ...args
          );
          if ("nothing" in prepared) {
            const settled = await this.quiet(() =>
              this.deps.tasks.settle(
                fresh.id,
                {
                  status: "done",
                  holder: null,
                  waiting: null,
                  notice: "due",
                },
                ...args
              )
            );
            void this.follow(this.wake(roomId, ...args));
            return settled ?? fresh;
          }
          await this.beginRoomTurn(roomId, fresh, prepared.openingId, ...args);
          prompt = prepared.prompt;
          if (runId && !fresh.runId) {
            order = { ...order, preferredRunId: runId };
          }
        } else {
          prompt = await this.talkPrompt(fresh, ...args);
        }
      } else {
        prompt = await this.promptOf(fresh, ...args);
      }
      const waitingNow = await this.waitingMessages(fresh, ...args);
      const messageId =
        force || !fresh.runId
          ? await this.firstWaitingMessageId(fresh, ...args)
          : waitingNow.length > 0
            ? `task-message-${waitingNow[waitingNow.length - 1].id}`
            : undefined;
      let started: { runId: string; rootSessionId: string };
      if (fresh.kind === "talk" && !fresh.runId) {
        started = await this.startTalk(
          fresh,
          prompt,
          order,
          approveOnce,
          ...args
        );
      } else if (force || !fresh.runId) {
        const approve = this.approveFor(fresh, order, approveOnce);
        const runWorkspaceId = fresh.worktree?.workspaceId ?? fresh.workspaceId;
        started = await this.deps.runs.start(
          {
            taskId,
            attempt: (fresh.attempts ?? 0) + 1,
            rootAgentId: fresh.agentProfileId!,
            prompt,
            ...(messageId ? { messageId } : {}),
            label: fresh.title,
            ...(runWorkspaceId ? { workspaceId: runWorkspaceId } : {}),
            ...(fresh.workspaceId
              ? { scopeWorkspaceId: fresh.workspaceId }
              : {}),
            ...(fresh.requesterSessionId
              ? { parentSessionId: fresh.requesterSessionId }
              : {}),
            ...(fresh.projectId ? { projectId: fresh.projectId } : {}),
            ...(approve ? { approve } : {}),
          },
          ...args
        );
      } else {
        started = await this.deps.runs.continueRun(
          fresh.runId,
          {
            prompt,
            messageId: messageId ?? `task-${randomUUID()}`,
            source: { kind: "task", taskId },
            attempt: (fresh.attempts ?? 0) + 1,
          },
          ...args
        );
      }
      this.trackRun(
        started.rootSessionId ?? fresh.sessionId ?? started.runId,
        taskId,
        started.runId
      );
      const after = await this.deps.tasks.get(taskId, ...args);
      if (after.status === "cancelled") {
        await this.cancelRun(started.runId, undefined, ...args);
        return await this.deps.tasks.settle(
          taskId,
          { runId: started.runId },
          ...args
        );
      }
      const running = await this.deps.tasks.settle(
        taskId,
        {
          runId: started.runId,
          sessionId: started.rootSessionId,
          status: "in_progress",
          waiting: null,
        },
        ...args
      );
      this.syncTalkAsker(running);
      return running;
    } catch (error: unknown) {
      return this.failStart(taskId, order, fallbackStatus, error, ...args);
    }
  }

  /** One private method leaves a failed start out of `in_progress` and free. */
  private async failStart(
    taskId: string,
    order: TaskOrder,
    fallbackStatus: TaskStatus,
    error: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const reason = error instanceof Error ? error.message : String(error);
    try {
      await this.deps.tasks.say(
        { taskId, kind: "warning", author: order.by, text: reason },
        ...args
      );
    } catch {
      // A failed warning never hides why the start failed.
    }
    if (order.by === "person") {
      await this.deps.tasks.settle(
        taskId,
        {
          status: fallbackStatus === "in_progress" ? "todo" : fallbackStatus,
          holder: null,
        },
        ...args
      );
      throw error;
    }
    if (fallbackStatus === "backlog") {
      await this.deps.tasks.settle(taskId, { status: "todo" }, ...args);
    }
    const known = await this.deps.tasks
      .get(taskId, ...args)
      .catch(() => undefined);
    if (known?.kind === "talk") {
      const roomId = await this.roomOfTalk(known, ...args).catch(
        () => undefined
      );
      if (roomId) {
        const ended = await this.endTalk(known, reason, ...args).catch(
          () => undefined
        );
        void this.follow(this.wake(roomId, ...args));
        return ended ?? known;
      }
    }
    const requester = known?.requesterSessionId;
    const blocked = await this.park(
      taskId,
      {
        status: "blocked",
        holder: null,
        waiting: {
          on: "person",
          who: "person",
          why: `It could not start: ${reason}`,
        },
        ...(requester ? { notice: "due" as const } : {}),
      },
      ...args
    );
    if (requester) this.follow(this.wake(requester, ...args));
    return blocked;
  }

  /**
   * @description The run a talk can go on in: the newest earlier talk of the same agent that can be continued
   * @summary The run the room feed reads from and the run {@link startTalk} continues are chosen here,
   * once: the newest earlier talk of the same conversation, agent and answer mode whose run has
   * no open task, whose conversation exists, is not archived, is in the workspace the run would
   * work in and runs the revision of the agent now. `preferredRunId` is tried before the newest
   * candidate.
   * @param {TaskView} task - the talk about to run.
   * @param {string | undefined} preferredRunId - a run the caller already chose, tried first.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ runId?: string; workspaceId?: string }>} the run to continue, when one can, and the workspace a new run would work in.
   * @category Tasks
   */
  private async continuableTalkRunOf(
    task: TaskView,
    preferredRunId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ runId?: string; workspaceId?: string }> {
    const agentId = task.agentProfileId;
    const requester = task.requesterSessionId;
    if (!agentId) return task.workspaceId ? { workspaceId: task.workspaceId } : {};
    const runtime = await this.deps.profiles.runtimeForRun(
      agentId,
      undefined,
      ...args
    );
    const requesterSession = requester
      ? await this.sessionOf(requester, ...args)
      : undefined;
    const workspaceId = requesterSession?.workspaceId ?? task.workspaceId;
    const all = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    const candidates = all
      .filter(
        (entry) =>
          entry.kind === "talk" &&
          Boolean(entry.runId) &&
          entry.id !== task.id &&
          entry.requesterSessionId === requester &&
          entry.agentProfileId === agentId &&
          Boolean(entry.answerOnly) === Boolean(task.answerOnly)
      )
      .sort(
        (left, right) =>
          Number(right.runId === preferredRunId) -
            Number(left.runId === preferredRunId) ||
          right.createdAt - left.createdAt ||
          right.id.localeCompare(left.id)
      );
    for (const candidate of candidates) {
      const runId = candidate.runId!;
      if (
        all.some(
          (entry) =>
            entry.runId === runId &&
            entry.status !== "done" &&
            entry.status !== "cancelled"
        )
      ) {
        continue;
      }
      const session = await this.sessionOf(runId, ...args);
      if (!session) continue;
      if (await this.archived(runId, ...args)) continue;
      if ((session.workspaceId ?? undefined) !== (workspaceId ?? undefined)) {
        continue;
      }
      if (session.agentRevision !== runtime.revision) continue;
      return workspaceId ? { runId, workspaceId } : { runId };
    }
    return workspaceId ? { workspaceId } : {};
  }

  /**
   * Starts a talk, or goes on in the work conversation of the same pair.
   * @summary Inside one queue for the pair, {@link continuableTalkRunOf} chooses the run to
   * continue among the earlier talks of the same conversation, agent and answer mode that have
   * a run (the preferred run first). Found, it continues that run; none, or `BUSY`, starts a
   * new one in the workspace of who asked with the scope of the workspace of the task.
   * @private
   */
  private async startTalk(
    task: TaskView,
    prompt: string,
    order: TaskOrder & { force?: boolean; preferredRunId?: string },
    approveOnce: (() => Promise<unknown>) | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ runId: string; rootSessionId: string }> {
    const agentId = task.agentProfileId!;
    const requester = task.requesterSessionId;
    const key = `${requester ?? ""}|${agentId}`;
    return this.serial(this.pairQueues, key, async () => {
      const choice = await this.continuableTalkRunOf(
        task,
        order.preferredRunId,
        ...args
      );
      const workspaceId = choice.workspaceId;
      const messageId = `task-${task.id}-ask`;
      if (choice.runId) {
        try {
          const continued = await this.deps.runs.continueRun(
            choice.runId,
            {
              prompt,
              messageId,
              source: { kind: "task", taskId: task.id },
              attempt: (task.attempts ?? 0) + 1,
            },
            ...args
          );
          return {
            runId: continued.runId,
            rootSessionId: continued.rootSessionId,
          };
        } catch (error: unknown) {
          if (!isBusyError(error)) throw error;
        }
      }
      const approve = this.approveFor(task, order, approveOnce);
      return this.deps.runs.start(
        {
          taskId: task.id,
          attempt: (task.attempts ?? 0) + 1,
          rootAgentId: agentId,
          prompt,
          messageId,
          label: task.title,
          ...(workspaceId ? { workspaceId } : {}),
          ...(task.workspaceId ? { scopeWorkspaceId: task.workspaceId } : {}),
          ...(requester ? { parentSessionId: requester } : {}),
          ...(task.projectId ? { projectId: task.projectId } : {}),
          ...(task.answerOnly ? { role: "answer" as const } : {}),
          ...(approve ? { approve } : {}),
        },
        ...args
      );
    });
  }

  /**
   * The text a talk reads: who asks, the text, and how the answer comes back.
   * @summary A talk asks for no status line. With `answerOnly` the last
   * paragraph starts by telling the agent not to change anything nor give work
   * to anybody.
   * @private
   */
  private async talkPrompt(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    let from = "The person's conversation";
    const requester = task.requesterSessionId
      ? await this.sessionOf(task.requesterSessionId, ...args)
      : undefined;
    if (requester?.agentProfileId) {
      from = await this.agentNameOf(requester.agentProfileId, ...args);
    }
    const tail = `Your last message goes to ${from} as it is, up to 4,000 characters: put the result first. If you need something from ${from}, ask it there; ${from} can write to you here again. You do not talk to the person.`;
    const last = task.answerOnly
      ? `Answer from what you know or can quickly read. Change nothing and give work to nobody. ${tail}`
      : tail;
    return `${from} asks you:\n\n${task.description ?? ""}\n\n${last}`;
  }

  private async promptOf(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const lines: string[] = [`Title: ${task.title}`];
    if (task.description) lines.push("", task.description);
    if (task.acceptance?.length) {
      lines.push("", "Criteria:");
      for (const item of task.acceptance) lines.push(`- ${item}`);
    }
    const done = (await this.deps.tasks.dependenciesOf(task.id, ...args)).filter(
      (need) => need.status === "done"
    );
    if (done.length) {
      lines.push("", "Done needs:");
      for (const need of done) {
        const thread = await this.deps.tasks
          .wholeThread(need.id, ...args)
          .catch(() => []);
        const report = [...thread]
          .reverse()
          .find((row) => row.kind === "report");
        const line = this.lastStatusLineOf(report?.text ?? "");
        lines.push(`- ${need.title}${line ? `: ${line}` : ""}`);
      }
    }
    if (task.kind === "code") {
      const branch = task.worktree?.branch ?? task.branch;
      if (this.hasOwnFolder(task) && branch) {
        lines.push(
          "",
          `You work in the folder of this conversation, which is already on the branch ${branch} of this task. Stay on it: do not create, change or name a branch. Do not commit: the program commits what you leave there.`
        );
      } else {
        lines.push(
          "",
          "You work in the folder of this conversation. Stay on it: do not create, change or name a branch. Do not commit: the program commits what you leave there."
        );
      }
      if (this.deps.checks) {
        const runs = await this.runnableChecks(task, ...args);
        if (runs.length) {
          lines.push(
            "",
            `When you say you are done, the program runs these checks in this folder: ${runs
              .map((check) => `${check.name}: ${check.run}`)
              .join("; ")}. Run them before that.`
          );
        }
      }
    }
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    const history = task.sessionId
      ? await this.historyOf(task.sessionId, ...args)
      : [];
    const waiting = waitingRows(thread, storedMessageIds(history));
    if (waiting.length || (!task.runId && task.stoppedBy === "person")) {
      if (task.stoppedBy === "person") {
        lines.push(
          "",
          await this.releaseText(
            "The person asks you to go on.",
            waiting,
            ...args
          )
        );
      } else {
        lines.push("", "Messages:");
        for (const row of waiting) lines.push(`- ${row.text}`);
      }
    }
    if (task.kind === "code") {
      const gone = thread.some(
        (row) =>
          row.kind === "warning" &&
          row.text.startsWith("The work done before is on the branch ")
      );
      if (gone) {
        const report = [...thread]
          .reverse()
          .find((row) => row.kind === "report");
        if (report) {
          lines.push(
            "",
            "What was done before, in a folder that is gone:",
            report.text.slice(-20000)
          );
        }
      }
    }
    lines.push("", PROMPT_END);
    return lines.join("\n");
  }

  private lastStatusLineOf(text: string): string {
    return (
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .reverse()
        .find((line) => line.length > 0) ?? ""
    );
  }

  private async ended(
    view: AgenticRunView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const taskId = view.taskId;
    if (!taskId) return;
    // A closing server writes no end: the turn was stopped by the close, not by the task.
    if (view.status === "cancelled" && this.deps.sessions.isClosing?.()) {
      this.endActivity(view.runId);
      return;
    }
    if (view.role === "review") {
      await this.finishReview(view, ...args);
      return;
    }
    const byFlow =
      view.status === "cancelled"
        ? this.cancelledByFlow.delete(view.runId)
        : false;
    const task = await this.deps.tasks.get(taskId, ...args);
    this.syncTalkAsker(task);
    if (task.runId !== view.runId) {
      this.endActivity(view.runId);
      this.clearStalledTimer(view.runId);
      return;
    }
    if (
      task.kind === "talk" &&
      (task.status === "done" || task.status === "cancelled")
    ) {
      this.endActivity(view.runId);
      this.clearStalledTimer(view.runId);
      return;
    }
    this.endActivity(view.runId);
    this.clearStalledTimer(view.runId);
    const rowId = `report-${view.runId}-${view.turn}`;
    const thread = await this.deps.tasks.wholeThread(taskId, ...args);
    if (thread.some((row) => row.id === rowId)) return;
    const current = await this.deps.runs.get(view.runId, ...args);
    if (view.turn < current.turn) return;
    try {
      await this.deps.tasks.say(
        {
          id: rowId,
          taskId,
          kind: "report",
          author: view.rootAgentId,
          text: view.content ?? view.error ?? "",
        },
        ...args
      );
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "ended", true)).for(this.ended);
      log.error("Could not store the report of a task run", error);
    }
    this.endActivity(view.runId);
    this.clearStalledTimer(view.runId);
    if (task.status === "blocked" && task.waiting?.on === "budget") {
      // A task stopped by a cap counts no failure and keeps the messages that waited.
      this.stalled.delete(view.runId);
      if (task.holder) {
        try {
          await this.deps.tasks.settle(taskId, { holder: null }, ...args);
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      }
      return;
    }
    if (view.status === "cancelled" && task.status === "blocked") {
      this.stalled.delete(view.runId);
      if (task.holder) {
        try {
          await this.deps.tasks.settle(taskId, { holder: null }, ...args);
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      }
      return;
    }
    const stalled =
      view.status === "cancelled" ? this.stalled.get(view.runId) : undefined;
    const stalledMinutes = stalled?.minutes;
    if (stalledMinutes !== undefined) {
      this.stalled.delete(view.runId);
      const rules =
        task.teamId && this.deps.hierarchies
          ? await this.rulesFor(task, ...args)
          : undefined;
      await this.failed(
        task,
        `No activity for ${stalledMinutes} minutes`,
        rules,
        {},
        ...args
      );
      return;
    }
    await this.afterReport(task, view, byFlow, ...args);
  }

  /**
   * What follows the row `report` of a run of a talk.
   * @summary The waiting messages are told and an agent that asked others rests
   * first. Then, in place of the status line: `done` settles the talk `done`
   * with its notice due, and an empty answer ends it with "it wrote nothing";
   * `error` counts as a failure; a stop from the conversation ends the talk
   * with its reason.
   * @private
   */
  private async afterTalkReport(
    task: TaskView,
    view: AgenticRunView,
    byFlow: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const taskId = task.id;
    const fresh =
      (await this.deps.tasks
        .get(taskId, ...args)
        .catch(() => undefined)) ?? task;
    if (fresh.status !== "in_progress" && fresh.status !== "in_review") return;
    const stoppedByPerson =
      fresh.stoppedBy === "person" ||
      (view.status === "cancelled" &&
        !byFlow &&
        !this.deps.sessions.isClosing?.());
    const waiting = stoppedByPerson
      ? []
      : await this.waitingMessages(fresh, ...args);
    if (waiting.length > 0) {
      const text = waiting.map((row) => row.text).join("\n\n");
      const messageId = `task-message-${waiting[waiting.length - 1].id}`;
      await this.tellNow(taskId, text, messageId, {}, ...args);
      return;
    }
    if (fresh.status !== "in_progress") return;
    if (view.status === "done") {
      const subtasks = await this.subtasksOf(fresh, ...args);
      if (
        subtasks.some(
          (entry) => entry.status !== "done" && entry.status !== "cancelled"
        )
      ) {
        await this.quiet(() =>
          this.deps.tasks.settle(taskId, { holder: null }, ...args)
        );
        return;
      }
      const content = view.content ?? "";
      if (!content.trim().length) {
        await this.endTalk(fresh, "it wrote nothing", ...args);
        return;
      }
      const settled = await this.quiet(() =>
        this.deps.tasks.settle(
          taskId,
          {
            status: "done",
            holder: null,
            waiting: null,
            ...(fresh.requesterSessionId ? { notice: "due" as const } : {}),
          },
          ...args
        )
      );
      if (settled?.notice === "due" && settled.requesterSessionId) {
        this.follow(this.wake(settled.requesterSessionId, ...args));
      }
      return;
    }
    if (view.status === "error") {
      await this.failed(fresh, view.error ?? "The run failed", undefined, {}, ...args);
      return;
    }
    if (view.status === "cancelled") {
      if (byFlow) return;
      if (this.deps.sessions.isClosing?.()) return;
      await this.park(
        taskId,
        {
          status: "blocked",
          holder: null,
          stoppedBy: "person",
          waiting: {
            on: "person",
            who: "person",
            why: "Stopped from its conversation",
          },
        },
        ...args
      );
      return;
    }
    await this.failed(fresh, view.error ?? "The run stopped", undefined, {}, ...args);
  }

  /** What follows the row `report` of a run: its end, also found again after a restart. */
  private async afterReport(
    task: TaskView,
    view: AgenticRunView,
    byFlow: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const taskId = task.id;
    if (task.kind === "talk") {
      await this.afterTalkReport(task, view, byFlow, ...args);
      const ended = await this.deps.tasks
        .get(taskId, ...args)
        .catch(() => undefined);
      this.syncTalkAsker(ended);
      return;
    }
    const thread = await this.deps.tasks
      .wholeThread(taskId, ...args)
      .catch(() => []);
    if (openQuestionRows(thread).length > 0) {
      if (task.status !== "done" && task.status !== "cancelled") {
        try {
          await this.deps.tasks.settle(taskId, { holder: null }, ...args);
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      }
      return;
    }
    if (task.status !== "in_progress" && task.status !== "in_review") return;
    let rules: TeamRules | undefined;
    if (task.teamId && this.deps.hierarchies) {
      rules = await this.rulesFor(task, ...args);
      if (!rules) {
        await this.lostTeam(taskId, ...args);
        return;
      }
    }
    if (await this.answerQuestionsAtEnd(task, ...args)) return;
    const stoppedByPerson =
      task.stoppedBy === "person" ||
      (view.status === "cancelled" &&
        !byFlow &&
        !this.deps.sessions.isClosing?.());
    const waiting = stoppedByPerson
      ? []
      : await this.waitingMessages(task, ...args);
    if (waiting.length > 0) {
      const text = waiting.map((row) => row.text).join("\n\n");
      const messageId = `task-message-${
        waiting[waiting.length - 1].id
      }`;
      await this.tellNow(taskId, text, messageId, {}, ...args);
      return;
    }
    if (task.status !== "in_progress") return;
    if (view.status === "done") {
      const subtasks = await this.subtasksOf(task, ...args);
      if (
        subtasks.some(
          (entry) => entry.status !== "done" && entry.status !== "cancelled"
        )
      ) {
        try {
          await this.deps.tasks.settle(taskId, { holder: null }, ...args);
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        return;
      }
    }
    const holder = task.holder;
    if (view.status === "done") {
      const ending = readStatusLine(view.content ?? "");
      if (ending.status === "done") {
        await this.finished(task, view.content ?? "", {}, ...args);
        return;
      }
      if (ending.status === "blocked") {
        await this.endedWaiting(task, ending, rules, ...args);
        return;
      }
      if (ending.status === "question") {
        // An unfilled template line is not a question to answer.
        if (/^<[^<>]*>?$/.test(ending.reason.trim())) {
          await this.finished(task, view.content ?? "", {}, ...args);
          return;
        }
        await this.questionFromEnd(task, ending.reason, rules, ...args);
        return;
      }
      if (!this.missingAsked.has(view.runId)) {
        this.missingAsked.add(view.runId);
        await this.continueTask(
          task,
          view.runId,
          MISSING_STATUS_PROMPT,
          holder,
          ...args
        );
        return;
      }
      await this.failed(task, "The report has no status line", rules, {}, ...args);
      return;
    }
    if (view.status === "error") {
      await this.failed(task, view.error ?? "The run failed", rules, {}, ...args);
      return;
    }
    if (view.status === "cancelled") {
      if (byFlow) return;
      if (this.deps.sessions.isClosing?.()) return;
      await this.park(
        taskId,
        {
          status: "blocked",
          holder: null,
          stoppedBy: "person",
          waiting: {
            on: "person",
            who: "person",
            why: "Stopped from its conversation",
          },
        },
        ...args
      );
      return;
    }
    await this.failed(task, view.error ?? "The run stopped", rules, {}, ...args);
  }

  /** Refuses what starts or tells a task while one of its questions waits. */
  private async assertNoOpenQuestion(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (await this.hasOpenQuestion(taskId, ...args)) {
      throw new TaskTransitionError("It waits for an answer");
    }
  }

  /** Whether the task has a question without an answer. */
  private async hasOpenQuestion(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const thread = await this.deps.tasks
      .wholeThread(taskId, ...args)
      .catch(() => []);
    return openQuestionRows(thread).length > 0;
  }

  /** The stored messages that wait for the agent of a task. */
  private async waitingMessages(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView[]> {
    if (!task.sessionId) return [];
    if (typeof this.deps.sessions.history !== "function") return [];
    const thread = await this.deps.tasks.wholeThread(task.id, ...args).catch(() => []);
    if (!thread.length) return [];
    const history = await this.historyOf(task.sessionId, ...args);
    return waitingRows(thread, storedMessageIds(history));
  }

  /** The message id that marks the waiting rows as told by the first prompt of a task. */
  private async firstWaitingMessageId(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (task.runId) return undefined;
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    const waiting = waitingRows(thread, new Set());
    if (!waiting.length) return undefined;
    return `task-message-${waiting[waiting.length - 1].id}`;
  }

  /**
   * Every task below one task: its descendants by `parentId` and the tasks its
   * conversation asked (talks, calls and cards).
   * @private
   */
  private belowOf(
    task: TaskView,
    tasks: readonly TaskView[],
    conversation?: string
  ): TaskView[] {
    const below = descendantsOf(tasks, task.id);
    const seen = new Set(below.map((entry) => entry.id));
    const owner = conversation ?? task.sessionId;
    if (owner) {
      for (const entry of tasks) {
        if (
          entry.id !== task.id &&
          entry.requesterSessionId === owner &&
          !seen.has(entry.id)
        ) {
          seen.add(entry.id);
          below.push(entry);
        }
      }
    }
    return below;
  }

  /** Every task strictly below one task. */
  private async subtasksOf(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const tasks = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    return this.belowOf(task, tasks);
  }

  /**
   * A question made by a `STATUS: QUESTION` line with no question asked yet: a
   * `question` row goes to who gave the work (or to the person), the task waits
   * `in_review` with its holder freed, and an agent target is woken.
   */
  private async questionFromEnd(
    task: TaskView,
    reason: string,
    rules: TeamRules | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const requester = await this.requesterAgentOf(task, rules, ...args);
    const to =
      requester && requester !== task.agentProfileId ? requester : "person";
    const question =
      typeof reason === "string" && reason.trim().length
        ? reason.trim()
        : "Question";
    const row = await this.deps.tasks.say(
      {
        id: `question-${randomUUID()}`,
        taskId: task.id,
        kind: "question",
        author: task.agentProfileId ?? "program",
        text: question,
        question: { to, options: [] },
      },
      ...args
    );
    await this.deps.tasks.settle(
      task.id,
      {
        status: "in_review",
        holder: null,
        waiting: {
          on: to === "person" ? "person" : "agent",
          who: to,
          why: question.slice(0, 200),
          messageId: row.id,
        },
      },
      ...args
    );
    await this.routeQuestion(task, row, to, false, ...args);
  }

  /** Settles a task that ended with a `blocked` status line. */
  private async endedWaiting(
    task: TaskView,
    ending: { status: string; reason: string },
    _rules: TeamRules | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const waiting: TaskWaiting = {
      on: "external",
      who: "person",
      why: ending.reason,
    };
    await this.park(
      task.id,
      {
        status: "blocked",
        holder: null,
        waiting,
        ...(task.requesterSessionId ? { notice: "due" as const } : {}),
      },
      ...args
    );
  }

  /**
   * The first step of {@link finished} for a code task: commits and records
   * what the folder changed. Returns `undefined` when the task failed instead.
   * @private
   */
  private async finishCodeFolder(
    fresh: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<{ finished?: TaskFinished; changed?: boolean } | undefined> {
    if (fresh.kind !== "code") return {};
    const delivery = this.activeDelivery;
    if (!delivery) return {};
    const worktree = fresh.worktree;
    if (!worktree) return {};
    const own = this.hasOwnFolder(fresh);
    if (own && !(await delivery.present(worktree))) {
      await this.blockOnFolder(
        fresh.id,
        "person",
        `The folder of this task is gone: ${worktree.path}`,
        ...args
      );
      return undefined;
    }
    try {
      if (own) {
        const commit = await delivery.commitAll(worktree, fresh.title);
        if (commit.movedFrom) {
          await this.warningRow(
            fresh.id,
            `The work was on the branch ${commit.movedFrom} and was brought to ${worktree.branch}.`,
            ...args
          );
        }
        if (commit.problem) {
          const rules = await this.rulesFor(fresh, ...args);
          await this.failed(fresh, commit.problem, rules, {}, ...args);
          return undefined;
        }
        const baseCommit = await delivery.start(worktree);
        const updated = { ...worktree, baseCommit };
        await this.deps.tasks.settle(fresh.id, { worktree: updated }, ...args);
        const change = await delivery.changes(updated.path, baseCommit);
        await this.deps.tasks.say(
          {
            taskId: fresh.id,
            kind: "merge",
            author: "program",
            text: change.files.join("\n"),
            facts: { files: change.files, bytes: change.bytes },
          },
          ...args
        );
        return {
          changed:
            commit.committed ||
            Boolean(commit.movedFrom) ||
            change.files.length > 0 ||
            !change.empty,
        };
      }
      const change = await delivery.changes(
        worktree.path,
        worktree.baseCommit
      );
      await this.deps.tasks.say(
        {
          taskId: fresh.id,
          kind: "merge",
          author: "program",
          text: change.files.join("\n"),
          facts: { files: change.files, bytes: change.bytes },
        },
        ...args
      );
      const finished = await this.summaryFromChange(
        fresh,
        worktree,
        change,
        ...args
      );
      return {
        finished,
        changed: change.files.length > 0 || !change.empty,
      };
    } catch (error: unknown) {
      // The folder went away or git failed at the end of the run: the task
      // waits for the person instead of staying in progress for ever.
      const reason = error instanceof Error ? error.message : String(error);
      let there: boolean;
      try {
        there = await delivery.present(worktree);
      } catch {
        there = false;
      }
      if (own && !there) {
        await this.blockOnFolder(
          fresh.id,
          "person",
          `The folder of this task is gone: ${worktree.path}`,
          ...args
        );
      } else {
        await this.blockOnFolder(
          fresh.id,
          "person",
          `The folder could not be read: ${reason}`,
          ...args
        );
      }
      return undefined;
    }
  }

  /**
   * The one way on after a `done`, of an agent or of the lead
   * @summary Stores the report row when `rowId` is given (so it counts once),
   * commits and records the folder of a code task, runs its checks when it
   * changed something (or with no delivery the change is not known) and hands
   * the task to `settleReady`, which starts the review or applies the rule of
   * approvals (waits for the person or approves as the program).
   */
  private async finished(
    task: TaskView,
    report: string,
    options: { rowId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (options.rowId) {
      try {
        await this.deps.tasks.say(
          {
            id: options.rowId,
            taskId: task.id,
            kind: "report",
            author: task.agentProfileId ?? "program",
            text: report,
          },
          ...args
        );
      } catch (error: unknown) {
        const { log } = (await this.logCtx(args, "finished", true)).for(
          this.finished
        );
        log.error("Could not store the report of a task run", error);
      }
    }
    const fresh = await this.deps.tasks
      .get(task.id, ...args)
      .catch(() => undefined);
    if (!fresh || fresh.status !== "in_progress") return;
    if (await this.openPlanProposal(fresh.id, ...args)) {
      try {
        await this.park(
          fresh.id,
          {
            holder: null,
            waiting: {
              on: "person",
              who: "person",
              why: PLAN_PROPOSAL_WAITING,
            },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    const summaryPatch = await this.finishCodeFolder(fresh, ...args);
    if (summaryPatch === undefined) return;
    const reloaded =
      (await this.deps.tasks.get(task.id, ...args).catch(() => undefined)) ??
      fresh;
    const runChecks =
      reloaded.kind === "code" &&
      Boolean(this.deps.checks) &&
      (summaryPatch.changed === undefined || summaryPatch.changed);
    if (runChecks) {
      await this.finishedChecks(reloaded, summaryPatch, {}, ...args);
      return;
    }
    await this.settleReady(reloaded, summaryPatch, ...args);
  }

  /**
   * Settles a finished task after its checks passed: asks the reviewer of its
   * agent, when the team has one and there is a change to review, or applies
   * the approval rule when there is no reviewer, no change, or the change is
   * the one the last review already asked to change.
   */
  private async settleReady(
    task: TaskView,
    summaryPatch: { finished?: TaskFinished } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const fresh =
      (await this.deps.tasks.get(task.id, ...args).catch(() => undefined)) ??
      task;
    if (fresh.status === "done" || fresh.status === "cancelled") return;
    let rules: TeamRules | undefined;
    if (fresh.teamId && this.deps.hierarchies) {
      rules = await this.rulesFor(fresh, ...args);
      if (!rules) {
        await this.lostTeam(fresh.id, ...args);
        return;
      }
    }
    const isMain = !fresh.parentId;
    const reviewerId = rules
      ? rules.reviewerOf(
          isMain ? rules.leadAgentId : fresh.agentProfileId ?? ""
        )
      : undefined;
    const info = await this.reviewInfo(fresh, ...args);
    if (info.noReview) {
      await this.settleNoChange(
        fresh,
        info.noReview === "no-change"
          ? "No change was made"
          : "Nothing changed since the last review",
        summaryPatch,
        ...args
      );
      return;
    }
    if (!rules || !reviewerId) {
      await this.reviewed(fresh, rules, false, summaryPatch, ...args);
      return;
    }
    await this.startReview(
      fresh,
      rules,
      reviewerId,
      info,
      summaryPatch,
      ...args
    );
  }

  /**
   * What a review reads when it begins: the change since the base, its content
   * id and head (only for a folder of its own), or that there is nothing new
   * to review.
   * @private
   */
  private async reviewInfo(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<{
    change: TaskChange;
    since: string;
    content?: string;
    head?: string;
    noReview?: "no-change" | "same-change";
  }> {
    const empty: TaskChange = {
      patch: "",
      stat: "",
      files: [],
      empty: true,
      bytes: 0,
    };
    const delivery = this.activeDelivery;
    const since = task.worktree?.baseCommit ?? "";
    if (task.kind !== "code" || !delivery) return { change: empty, since };
    const folder = await this.checksFolder(task, ...args);
    if (!folder || !since) return { change: empty, since };
    let change: TaskChange;
    try {
      change = await delivery.changes(folder, since);
    } catch {
      return { change: empty, since };
    }
    if (change.empty) return { change, since, noReview: "no-change" };
    let content: string | undefined;
    try {
      content = await delivery.snapshot(folder);
    } catch {
      content = undefined;
    }
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    const lastVerdict = [...thread]
      .reverse()
      .find(
        (row) => row.kind === "verdict" && row.facts?.verdict !== "failed"
      );
    if (
      lastVerdict?.facts?.verdict === "changes" &&
      content !== undefined &&
      lastVerdict.facts?.content === content
    ) {
      return { change, since, content, noReview: "same-change" };
    }
    let head: string | undefined;
    if (this.hasOwnFolder(task) && task.worktree) {
      try {
        head = await delivery.head(task.worktree);
      } catch {
        head = undefined;
      }
    }
    return {
      change,
      since,
      ...(content !== undefined ? { content } : {}),
      ...(head !== undefined ? { head } : {}),
    };
  }

  /** Settles a finished task that waits for the person for a change that was not made. */
  private async settleNoChange(
    task: TaskView,
    why: string,
    summaryPatch: { finished?: TaskFinished } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.park(
        task.id,
        {
          status: "blocked",
          holder: null,
          waiting: { on: "person", who: "person", why },
          attempts: 0,
          ...(task.requesterSessionId ? { notice: "due" as const } : {}),
          ...(summaryPatch.finished !== undefined
            ? { finished: summaryPatch.finished }
            : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) return;
      throw error;
    }
  }

  /**
   * Settles a task the approval rule lets through as the program, and applies
   * the rule: a subtask (a task with a parent) with `approveSubtasks: "reviewer"`
   * is approved at once (also with no reviewer); the main task (a task with no
   * parent) is approved only with `approveMain: "reviewer"` and a reviewer that
   * approved; every other task waits for the person. A main task with a pull
   * request that the last reading does not show merged or closed sends with
   * `fix`, else waits for the person with "Corrected...".
   * @private
   */
  private async reviewed(
    task: TaskView,
    rules: TeamRules | undefined,
    reviewerApproved: boolean,
    summaryPatch: { finished?: TaskFinished } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const fresh =
      (await this.deps.tasks.get(task.id, ...args).catch(() => undefined)) ??
      task;
    if (fresh.status === "done" || fresh.status === "cancelled") return;
    if (!fresh.parentId && fresh.pullRequest) {
      const lastReading = this.pullRequestStates.get(fresh.id);
      if (
        !lastReading ||
        lastReading.number !== fresh.pullRequest.number ||
        (lastReading.state !== "merged" && lastReading.state !== "closed")
      ) {
        const number = fresh.pullRequest.number;
        const setting = this.flowSettings.followPullRequests ?? "fix";
        if (setting === "fix") {
          let current = fresh;
          if (summaryPatch.finished !== undefined) {
            current =
              (await this.settleQuiet(
                fresh.id,
                { finished: summaryPatch.finished },
                ...args
              )) ?? fresh;
          }
          await this.sendCommits(current, { by: "program" }, true, ...args);
          return;
        }
        try {
          await this.deps.tasks.settle(
            fresh.id,
            {
              status: "in_review",
              holder: null,
              waiting: {
                on: "person",
                who: "person",
                why: `Corrected. Approve to send it to pull request #${number}.`,
              },
              attempts: 0,
              ...(summaryPatch.finished !== undefined
                ? { finished: summaryPatch.finished }
                : {}),
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        return;
      }
    }
    try {
      await this.park(
        fresh.id,
        {
          status: "in_review",
          holder: null,
          waiting: {
            on: "person",
            who: "person",
            why: "Ready for approval",
          },
          attempts: 0,
          ...(summaryPatch.finished !== undefined
            ? { finished: summaryPatch.finished }
            : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) return;
      throw error;
    }
    const isMain = !fresh.parentId;
    const approvedByProgram = isMain
      ? Boolean(rules?.approveMain === "reviewer" && reviewerApproved)
      : Boolean(
          fresh.parentId && rules?.approveSubtasks === "reviewer"
        );
    if (!approvedByProgram) return;
    try {
      await this.approveNow(fresh.id, { by: "program" }, ...args);
      void this.follow(this.next(...args));
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /**
   * Starts the reviewer of a task in a conversation of its own that only reads:
   * the task waits on the reviewer with the review run as holder, and its agent
   * keeps its own run and conversation.
   * @private
   */
  private async startReview(
    task: TaskView,
    rules: TeamRules,
    reviewerId: string,
    info: {
      change: TaskChange;
      since: string;
      content?: string;
      head?: string;
    },
    summaryPatch: { finished?: TaskFinished } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const heldReview = await this.heldByPause(reviewerId, ...args);
    if (heldReview) {
      try {
        await this.deps.tasks.settle(
          task.id,
          {
            status: "in_review",
            holder: null,
            waiting: { on: "paused", who: reviewerId, why: heldReview },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    const round = (task.rounds ?? 0) + 1;
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    const lastReport = thread
      .map((row) => row.kind)
      .lastIndexOf("report");
    const report =
      lastReport >= 0 ? thread[lastReport].text : "";
    const checks: CheckResult[] = thread
      .slice(lastReport + 1)
      .filter((row) => row.kind === "check")
      .map((row) => ({
        name: String(row.facts?.name ?? "check"),
        result:
          row.facts?.result === "pass" ||
          row.facts?.result === "timeout"
            ? row.facts.result
            : "fail",
        seconds: Number(row.facts?.seconds ?? 0),
        tail: row.text,
      }));
    const prompt = reviewPrompt({
      task,
      teamCriteria: rules.reviewCriteria,
      report,
      checks,
      change: info.change,
      since: info.since,
      round,
    });
    const runWorkspaceId = task.worktree?.workspaceId ?? task.workspaceId;
    let view: AgenticRunView;
    try {
      view = await this.deps.runs.start(
        {
          taskId: task.id,
          attempt: (task.attempts ?? 0) + 1,
          rootAgentId: reviewerId,
          prompt,
          label: `Review: ${task.title}`,
          ...(runWorkspaceId ? { workspaceId: runWorkspaceId } : {}),
          ...(task.workspaceId
            ? { scopeWorkspaceId: task.workspaceId }
            : {}),
          ...(task.requesterSessionId
            ? { parentSessionId: task.requesterSessionId }
            : {}),
          ...(task.projectId ? { projectId: task.projectId } : {}),
          role: "review",
        },
        ...args
      );
    } catch (error: unknown) {
      await this.reviewFailed(task, rules, reviewerId, round, error, {}, ...args);
      return;
    }
    this.reviews.set(view.runId, {
      reviewer: reviewerId,
      round,
      since: info.since,
      ...(info.content !== undefined ? { content: info.content } : {}),
      ...(info.head !== undefined ? { head: info.head } : {}),
    });
    try {
      await this.deps.tasks.settle(
        task.id,
        {
          status: "in_review",
          holder: view.runId,
          waiting: {
            on: "reviewer",
            who: reviewerId,
            why: `Review, round ${round}`,
          },
          ...(summaryPatch.finished !== undefined
            ? { finished: summaryPatch.finished }
            : {}),
        },
        ...args
      );
      this.trackRun(view.rootSessionId ?? view.runId, task.id, view.runId);
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) {
        this.reviews.delete(view.runId);
        await this.cancelRun(view.runId, undefined, ...args);
        return;
      }
      throw error;
    }
  }

  /**
   * The end of one review run: approves, sends the findings back, asks once for
   * a missing verdict, or records a failed or stopped review.
   * @private
   */
  private async finishReview(
    view: AgenticRunView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const taskId = view.taskId!;
    const byFlow =
      view.status === "cancelled"
        ? this.cancelledByFlow.delete(view.runId)
        : false;
    const stalled =
      view.status === "cancelled" ? this.stalled.get(view.runId) : undefined;
    const stalledMinutes = stalled?.minutes;
    this.endActivity(view.runId);
    this.clearStalledTimer(view.runId);
    const task = await this.deps.tasks
      .get(taskId, ...args)
      .catch(() => undefined);
    const record = this.reviews.get(view.runId);
    if (!task || task.holder !== view.runId) {
      this.reviews.delete(view.runId);
      this.stalled.delete(view.runId);
      return;
    }
    if (task.status === "blocked" && task.waiting?.on === "budget") {
      // A review stopped by a cap only frees the holder: no verdict, no new review.
      this.reviews.delete(view.runId);
      this.stalled.delete(view.runId);
      try {
        await this.deps.tasks.settle(taskId, { holder: null }, ...args);
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    if (byFlow && stalledMinutes === undefined) {
      this.reviews.delete(view.runId);
      this.stalled.delete(view.runId);
      return;
    }
    const reviewer = record?.reviewer ?? view.rootAgentId;
    const round = record?.round ?? (task.rounds ?? 0) + 1;
    const since = record?.since ?? task.worktree?.baseCommit ?? "";
    const rowId = `verdict-${view.runId}-${view.turn}`;
    let rules: TeamRules | undefined;
    if (task.teamId && this.deps.hierarchies) {
      rules = await this.rulesFor(task, ...args);
      if (!rules) {
        this.reviews.delete(view.runId);
        this.stalled.delete(view.runId);
        await this.lostTeam(taskId, ...args);
        return;
      }
    }
    if (stalledMinutes !== undefined) {
      this.reviews.delete(view.runId);
      this.stalled.delete(view.runId);
      if (rules) {
        await this.reviewFailed(
          task,
          rules,
          reviewer,
          round,
          new TaskError(`No activity for ${stalledMinutes} minutes`),
          { rowId },
          ...args
        );
        return;
      }
    }
    const content = view.content ?? "";
    const facts = {
      round,
      since,
      sessionId: view.runId,
      ...(record?.content !== undefined ? { content: record.content } : {}),
      ...(record?.head !== undefined ? { head: record.head } : {}),
    };
    if (view.status === "done") {
      const verdict = readVerdict(content);
      if (verdict.verdict === "approve") {
        this.reviews.delete(view.runId);
        await this.sayVerdict(
          task,
          reviewer,
          content,
          {
            ...facts,
            verdict: "approve",
            // An approval is not given to the agent: marking it told keeps it from waiting.
            told: true,
          },
          rowId,
          ...args
        );
        await this.reviewed(task, rules, true, {}, ...args);
        return;
      }
      if (verdict.verdict === "changes") {
        this.reviews.delete(view.runId);
        const row = await this.sayVerdict(
          task,
          reviewer,
          content,
          {
            ...facts,
            verdict: "changes",
          },
          rowId,
          ...args
        );
        await this.reviewChanges(
          task,
          rules,
          verdict.reason,
          verdict.text,
          row,
          round,
          ...args
        );
        return;
      }
      const heldReview = await this.heldByPause(reviewer, ...args);
      if (heldReview) {
        this.reviews.delete(view.runId);
        this.stalled.delete(view.runId);
        try {
          await this.deps.tasks.settle(
            taskId,
            {
              status: "in_review",
              holder: null,
              waiting: { on: "paused", who: reviewer, why: heldReview },
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        return;
      }
      if (record && !record.missingAsked) {
        record.missingAsked = true;
        try {
          await this.deps.runs.continueRun(
            view.runId,
            {
              prompt:
                "Your review has no verdict. Repeat only the last line.",
              messageId: `task-${randomUUID()}`,
              source: { kind: "task", taskId },
              attempt: (task.attempts ?? 0) + 1,
            },
            ...args
          );
          this.trackRun(view.rootSessionId ?? view.runId, taskId, view.runId);
          return;
        } catch {
          // A review that cannot continue counts as a failed one.
        }
      }
      this.reviews.delete(view.runId);
      if (rules) {
        await this.reviewFailed(
          task,
          rules,
          reviewer,
          round,
          new TaskError("The review has no verdict"),
          { rowId },
          ...args
        );
      }
      return;
    }
    if (view.status === "cancelled") {
      this.reviews.delete(view.runId);
      await this.sayVerdict(
        task,
        reviewer,
        "The review was stopped",
        { verdict: "failed", round },
        rowId,
        ...args
      );
      try {
        await this.park(
          taskId,
          {
            status: "in_review",
            holder: null,
            waiting: {
              on: "person",
              who: "person",
              why: "The review was stopped",
            },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    this.reviews.delete(view.runId);
    if (rules) {
      await this.reviewFailed(
        task,
        rules,
        reviewer,
        round,
        new TaskError(view.error ?? "The review stopped"),
        { rowId },
        ...args
      );
    }
  }

  /**
   * Stores one `verdict` row of the thread, authored by the reviewer.
   * An id names the row of one review end (`verdict-<runId>-<turn>`), so it counts once.
   */
  private async sayVerdict(
    task: TaskView,
    author: string,
    text: string,
    facts: Record<string, string | number | boolean | string[]>,
    rowId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView> {
    return this.deps.tasks.say(
      {
        ...(rowId ? { id: rowId } : {}),
        taskId: task.id,
        kind: "verdict",
        author,
        text,
        facts,
      },
      ...args
    );
  }

  /**
   * Takes the verdict that asked for changes: sends the findings back to the
   * agent (or to the lead of a main task) up to the limit of rounds, then waits
   * for the person.
   * @private
   */
  private async reviewChanges(
    task: TaskView,
    rules: TeamRules | undefined,
    reason: string,
    text: string,
    row: TaskMessageView,
    round: number,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const max = rules?.reviewRounds ?? 0;
    if (round > max) {
      const delivered = round - 1;
      try {
        await this.park(
          task.id,
          {
            rounds: delivered,
            holder: null,
            waiting: {
              on: "person",
              who: "person",
              why: `The review ended after ${delivered} rounds: ${reason}`,
            },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    const header = Number.isFinite(max)
      ? `The reviewer asks for changes (round ${round} of ${max}):`
      : `The reviewer asks for changes (round ${round}):`;
    const waiting = await this.waitingMessages(task, ...args);
    const parts = waiting.map((entry) => entry.text);
    parts.push(`${header}\n\n${text}`);
    const outcome = await this.tellNow(
      task.id,
      parts.join("\n\n"),
      `task-message-${row.id}`,
      {},
      ...args
    );
    try {
      if (outcome === "delivered") {
        await this.deps.tasks.settle(task.id, { rounds: round }, ...args);
      } else {
        await this.park(
          task.id,
          {
            rounds: round,
            holder: null,
            ...(outcome === "held"
              ? {}
              : {
                  waiting: {
                    on: "person" as const,
                    who: "person",
                    why: `The reviewer asks for changes: ${reason}`,
                  },
                }),
          },
          ...args
        );
      }
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /**
   * Records a review that failed: a `failed` verdict row, another review at
   * once, and after three in a row the person decides.
   * @private
   */
  private async reviewFailed(
    task: TaskView,
    rules: TeamRules,
    reviewer: string,
    round: number,
    error: unknown,
    options: { rowId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const reason = error instanceof Error ? error.message : String(error);
    await this.sayVerdict(
      task,
      reviewer,
      reason,
      { verdict: "failed", round },
      options.rowId,
      ...args
    );
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    let streak = 0;
    for (let index = thread.length - 1; index >= 0; index -= 1) {
      const row = thread[index];
      if (row.kind !== "verdict") continue;
      if (row.facts?.verdict === "failed") streak += 1;
      else break;
    }
    if (streak >= MAX_FAILURES) {
      try {
        await this.park(
          task.id,
          {
            status: "in_review",
            holder: null,
            waiting: {
              on: "person",
              who: "person",
              why: `The review failed ${MAX_FAILURES} times`,
            },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    try {
      await this.deps.tasks.settle(
        task.id,
        {
          status: "in_review",
          holder: null,
          waiting: {
            on: "reviewer",
            who: reviewer,
            why: `Review, round ${round}`,
          },
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) return;
      throw error;
    }
    const fresh = await this.deps.tasks
      .get(task.id, ...args)
      .catch(() => undefined);
    if (!fresh) return;
    const info = await this.reviewInfo(fresh, ...args);
    await this.startReview(fresh, rules, reviewer, info, {}, ...args);
  }

  /**
   * Refuses to merge a code task with a folder of its own whose branch or
   * content moved after the approving review: re-runs the checks and the review
   * once, then waits for the person. Returns `undefined` when the approval may
   * go on. An approval by the person always passes.
   * @private
   */
  private async approveAfterReviewCheck(
    task: TaskView,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    if (
      task.kind !== "code" ||
      !this.hasOwnFolder(task) ||
      order.by === "person"
    ) {
      return undefined;
    }
    const delivery = this.activeDelivery;
    if (!delivery || !task.worktree) return undefined;
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    let verdictIndex = -1;
    for (let index = thread.length - 1; index >= 0; index -= 1) {
      const row = thread[index];
      if (row.kind === "verdict" && row.facts?.verdict !== "failed") {
        verdictIndex = index;
        break;
      }
    }
    if (verdictIndex < 0) return undefined;
    const verdict = thread[verdictIndex];
    if (verdict.facts?.verdict !== "approve") return undefined;
    let currentHead: string;
    let currentContent: string;
    try {
      currentHead = await delivery.head(task.worktree);
      currentContent = await delivery.snapshot(task.worktree.path);
    } catch {
      return undefined;
    }
    let reviewedHead =
      typeof verdict.facts?.head === "string" ? verdict.facts.head : undefined;
    for (let index = verdictIndex + 1; index < thread.length; index += 1) {
      const row = thread[index];
      if (row.kind === "status" && typeof row.facts?.head === "string") {
        reviewedHead = row.facts.head;
      }
    }
    const reviewedContent =
      typeof verdict.facts?.content === "string"
        ? verdict.facts.content
        : undefined;
    const headMoved =
      reviewedHead !== undefined && currentHead !== reviewedHead;
    const contentMoved =
      reviewedContent !== undefined && currentContent !== reviewedContent;
    if (!headMoved && !contentMoved) return undefined;
    let lastReport = -1;
    thread.forEach((row, index) => {
      if (row.kind === "report") lastReport = index;
    });
    const already = thread.some(
      (row, index) =>
        index > lastReport &&
        row.kind === "status" &&
        row.facts?.step === "moved"
    );
    if (already) {
      try {
        await this.park(
          task.id,
          {
            waiting: {
              on: "person",
              who: "person",
              why: "The branch changed twice after the review",
            },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return this.deps.tasks.get(task.id, ...args);
    }
    await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "status",
        author: "program",
        text: "The branch changed after the review",
        facts: { step: "moved" },
      },
      ...args
    );
    const report =
      [...thread].reverse().find((row) => row.kind === "report")?.text ?? "";
    try {
      await this.deps.tasks.settle(
        task.id,
        { status: "in_progress", holder: null, waiting: null },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) {
        return this.deps.tasks.get(task.id, ...args);
      }
      throw error;
    }
    const fresh = await this.deps.tasks.get(task.id, ...args);
    await this.finished(fresh, report, {}, ...args);
    return this.deps.tasks.get(task.id, ...args);
  }

  /** Whether a holder of a task is the program checking, reviewing or sending its folder. */
  private programHolder(holder: string | undefined): boolean {
    return Boolean(
      holder &&
        (holder.startsWith("checks-") ||
          holder.startsWith("review-") ||
          holder.startsWith("agentic-") ||
          holder.startsWith("pull-request-"))
    );
  }

  /** Whether a task waits in review for the merge of its pull request. */
  private following(task: Pick<TaskView, "status" | "holder" | "waiting">): boolean {
    return (
      task.status === "in_review" &&
      !task.holder &&
      task.waiting?.on === "external" &&
      task.waiting?.who === "pull-request"
    );
  }

  /** The last commit sent to the pull request of a task, from its thread. */
  private async lastPushed(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    for (let index = thread.length - 1; index >= 0; index -= 1) {
      const pushed = thread[index].facts?.pushed;
      if (typeof pushed === "string" && pushed) return pushed;
    }
    return undefined;
  }

  /** Whether the folder of the task has no work that was not sent. */
  private async sent(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree;
    if (!worktree || !delivery) return true;
    let present: boolean;
    try {
      present = await delivery.present(worktree);
    } catch {
      present = false;
    }
    if (!present) return true;
    let head: string;
    try {
      head = await delivery.head(worktree);
    } catch {
      return false;
    }
    const pushed = await this.lastPushed(task, ...args);
    return pushed !== undefined && pushed === head;
  }

  /** Whether the person ordered the pull request of a task after its last report. */
  private personOrdered(thread: readonly TaskMessageView[]): boolean {
    let lastReport = -1;
    let lastStep = -1;
    thread.forEach((row, index) => {
      if (row.kind === "report") lastReport = index;
      if (row.kind === "status" && row.facts?.step === "pull-request") {
        lastStep = index;
      }
    });
    if (lastStep < 0 || lastStep < lastReport) return false;
    return thread[lastStep].facts?.by === "person";
  }

  /** Fixed id of one row of a pull request in the thread of its task. */
  private pullRequestRowId(
    task: Pick<TaskView, "id">,
    number: number,
    what: string
  ): string {
    return `pr-${number}-${task.id}-${what}`;
  }

  /** Tells the follow service to watch a task's pull request. */
  private followPullRequest(taskId: string): void {
    this.pullRequests()?.follow(taskId);
  }

  /** Tells the follow service to stop watching a task's pull request. */
  private unfollowPullRequest(taskId: string): void {
    this.pullRequests()?.unfollow(taskId);
  }

  /** The folder a code task runs in: its own, else the folder of its workspace. */
  private async checksFolder(
    task: TaskView,
    ..._args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (task.worktree?.path) return task.worktree.path;
    if (!task.workspaceId) return undefined;
    try {
      return await this.workspaceRoot(task.workspaceId);
    } catch {
      return undefined;
    }
  }

  /** Hashes of the checks file approved for the request of a task (its main task's thread). */
  private async approvedChecksHashes(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    let main: TaskView = task;
    let above: TaskView | undefined = task;
    const seen = new Set<string>([task.id]);
    while (above?.parentId) {
      const parent: TaskView | undefined = await this.deps.tasks
        .get(above.parentId, ...args)
        .catch(() => undefined);
      if (!parent || seen.has(parent.id)) break;
      seen.add(parent.id);
      main = parent;
      above = parent;
    }
    const thread = await this.deps.tasks
      .wholeThread(main.id, ...args)
      .catch(() => []);
    const hashes: string[] = [];
    for (const row of thread) {
      if (row.kind !== "status") continue;
      const hash = row.facts?.checksHash;
      if (typeof hash === "string" && hash && !hashes.includes(hash)) {
        hashes.push(hash);
      }
    }
    return hashes;
  }

  /** The checks of a task that run now: approved file, or stored row; none otherwise. */
  private async runnableChecks(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<ChecksView["checks"]> {
    const checks = this.deps.checks;
    if (!checks) return [];
    const folder = await this.checksFolder(task, ...args);
    if (!folder) return [];
    try {
      const view = await checks.resolve(
        task.workspaceId ?? "",
        folder,
        await this.approvedChecksHashes(task, ...args),
        ...args
      );
      if (view.source === "file") {
        if (!view.file || view.file.error || !view.file.approved) return [];
        return view.checks;
      }
      return view.source === "stored" ? view.checks : [];
    } catch {
      return [];
    }
  }

  /** Whether the folder of a task already had its setup pass. */
  private async setupPassed(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    return thread.some(
      (row) =>
        row.kind === "check" &&
        row.facts?.name === "setup" &&
        row.facts?.result === "pass"
    );
  }

  /**
   * Whether the task waits for the person to approve its checks file after
   * the last report: the checks step row was written by {@link settleChecksWait}
   * and came after the last report.
   */
  private async checksStepAfterReport(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const waitsChecks =
      task.waiting?.on === "checks" && task.waiting?.who === "person";
    if (!waitsChecks && task.waiting?.on !== "budget") {
      return false;
    }
    const thread = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    let lastReport = -1;
    let lastStep = -1;
    thread.forEach((row, index) => {
      if (row.kind === "report") lastReport = index;
      if (row.kind === "status" && row.facts?.step === "checks") {
        lastStep = index;
      }
    });
    return lastStep >= 0 && lastStep > lastReport;
  }

  /** Context of a command of the checks: session, signal and folder of the task. */
  private async checksContext(
    task: TaskView,
    folder: string,
    signal: AbortSignal,
    ...args: MaybeContextualArg<any>
  ): Promise<ToolExecutionContext> {
    const declared = task.sessionId ?? task.requesterSessionId;
    const sessionId = declared ?? `task-${task.id}`;
    if (declared) {
      try {
        const session = await this.sessionOf(declared, ...args);
        if (session) {
          const permissions = Service.get<PermissionPresetService>(
            "harness-permissions"
          );
          await permissions.apply(declared);
        }
      } catch {
        // The mode of the session lives in memory; without it the default holds.
      }
    }
    return {
      sessionId,
      workspaceRoot: folder,
      workingDirectory: folder,
      signal,
    };
  }

  private beginCheckAbort(taskId: string): AbortController {
    this.abortChecks(taskId);
    const controller = new AbortController();
    this.checkAborts.set(taskId, controller);
    return controller;
  }

  private endCheckAbort(taskId: string, controller: AbortController): void {
    if (this.checkAborts.get(taskId) === controller) {
      this.checkAborts.delete(taskId);
    }
  }

  /** Aborts the setup or checks running for a task. */
  private abortChecks(taskId: string): void {
    const current = this.checkAborts.get(taskId);
    if (!current) return;
    this.checkAborts.delete(taskId);
    current.abort();
  }

  /** Settles a task blocked on the checks file for the person, naming the checks. */
  private async blockOnChecks(
    taskId: string,
    why: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    const waiting: TaskWaiting = { on: "checks", who: "person", why };
    try {
      return await this.park(
        taskId,
        { status: "blocked", holder: null, waiting },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError && task.status === "backlog") {
        await this.deps.tasks.settle(taskId, { status: "todo" }, ...args);
        return await this.park(
          taskId,
          { status: "blocked", holder: null, waiting },
          ...args
        );
      }
      if (error instanceof TaskTransitionError) {
        return this.deps.tasks.get(taskId, ...args);
      }
      throw error;
    }
  }

  /**
   * Takes the task for its setup before the agent starts, leaving the queue
   * for the command. Returns the task when it waits instead, `undefined` when
   * the agent may go on now.
   */
  private async startSetupPhase(
    fresh: TaskView,
    holder: string,
    order: TaskOrder & { force?: boolean },
    preclaimed: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    const checks = this.deps.checks;
    if (!checks) return undefined;
    if (await this.setupPassed(fresh, ...args)) return undefined;
    const folder = await this.checksFolder(fresh, ...args);
    if (!folder) return undefined;
    const view = await checks.resolve(
      fresh.workspaceId ?? "",
      folder,
      await this.approvedChecksHashes(fresh, ...args),
      ...args
    );
    if (view.source === "file" && view.file) {
      if (view.file.error) {
        return this.blockOnChecks(
          fresh.id,
          `The file of the checks is wrong: ${view.file.error}`,
          ...args
        );
      }
      if (!view.file.approved && view.file.setup) {
        return this.blockOnChecks(
          fresh.id,
          "The checks of the repository changed. Look at them and approve.",
          ...args
        );
      }
    }
    const checkHolder = `checks-${randomUUID()}`;
    try {
      await this.deps.tasks.settle(
        fresh.id,
        {
          holder: checkHolder,
          waiting: {
            on: "folder",
            who: "program",
            why: "Preparing the folder",
          },
          expectedHolder: holder,
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) {
        return this.deps.tasks.get(fresh.id, ...args);
      }
      throw error;
    }
    const controller = this.beginCheckAbort(fresh.id);
    const context = await this.checksContext(
      fresh,
      folder,
      controller.signal,
      ...args
    );
    this.follow(
      this.runSetupJob(
        fresh.id,
        checkHolder,
        view,
        folder,
        context,
        controller,
        { kind: "start", order, preclaimed },
        ...args
      )
    );
    return this.deps.tasks.get(fresh.id, ...args);
  }

  /** Runs the setup outside the queue of the task and puts the result back in it. */
  private async runSetupJob(
    taskId: string,
    holder: string,
    view: ChecksView,
    folder: string,
    context: ToolExecutionContext,
    controller: AbortController,
    next:
      | {
          kind: "start";
          order: TaskOrder & { force?: boolean };
          preclaimed: boolean;
        }
      | { kind: "checks"; summaryFinished?: TaskFinished },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    let result: CheckResult | undefined;
    try {
      result = await this.deps.checks!.setup(
        view,
        folder,
        context,
        { workspaceId: view.workspaceId, taskId },
        ...args
      );
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      result = {
        name: "setup",
        result: "fail",
        seconds: 0,
        tail: scrubSensitivePatterns(reason),
      };
    } finally {
      this.endCheckAbort(taskId, controller);
    }
    await this.enqueueTask(taskId, () =>
      this.afterSetupPhase(taskId, holder, result, next, ...args)
    );
  }

  /** Uses the result of the setup, back in the queue of the task. */
  private async afterSetupPhase(
    taskId: string,
    holder: string,
    result: CheckResult | undefined,
    next:
      | {
          kind: "start";
          order: TaskOrder & { force?: boolean };
          preclaimed: boolean;
        }
      | { kind: "checks"; summaryFinished?: TaskFinished },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (
      task.status === "done" ||
      task.status === "cancelled" ||
      task.holder !== holder
    ) {
      return;
    }
    if (result) {
      await this.deps.tasks.say(
        {
          taskId,
          kind: "check",
          author: "program",
          text: result.tail,
          facts: {
            name: "setup",
            result: result.result,
            seconds: result.seconds,
            ...(typeof (result as unknown as { runId?: unknown }).runId === "string"
              ? { run: (result as unknown as { runId: string }).runId }
              : {}),
          },
        },
        ...args
      );
    }
    if (result && result.result !== "pass") {
      await this.park(
        taskId,
        {
          status: "blocked",
          holder: null,
          waiting: {
            on: "folder",
            who: "person",
            why: "The setup of the folder failed",
          },
        },
        ...args
      );
      return;
    }
    if (next.kind === "start") {
      const flowHolder = this.newHolder();
      try {
        await this.deps.tasks.settle(
          taskId,
          {
            holder: flowHolder,
            waiting: null,
            ...(task.status === "blocked" ? { status: "todo" as const } : {}),
            expectedHolder: holder,
          },
          ...args
        );
      } catch (error: unknown) {
        if (error instanceof TaskTransitionError) return;
        throw error;
      }
      await this.launchAgent(
        taskId,
        next.order,
        flowHolder,
        next.preclaimed,
        ...args
      );
      return;
    }
    await this.finishedChecks(
      task,
      next.summaryFinished !== undefined
        ? { finished: next.summaryFinished }
        : {},
      { skipSetup: true },
      ...args
    );
  }

  /**
   * The checks stage of {@link finished} and of `retry`: resolves the checks
   * of the folder, waits for the person when the file is not approved or is
   * wrong (writing the checks step row only there), runs the setup when the
   * folder of a main task had none, or runs the checks outside the queue.
   */
  private async finishedChecks(
    task: TaskView,
    summaryPatch: { finished?: TaskFinished } = {},
    options: { skipSetup?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const checks = this.deps.checks;
    if (!checks) {
      await this.settleReady(task, summaryPatch, ...args);
      return;
    }
    const folder = await this.checksFolder(task, ...args);
    if (!folder) {
      await this.settleReady(task, summaryPatch, ...args);
      return;
    }
    const view = await checks.resolve(
      task.workspaceId ?? "",
      folder,
      await this.approvedChecksHashes(task, ...args),
      ...args
    );
    if (
      view.source === "file" &&
      view.file &&
      (view.file.error || !view.file.approved)
    ) {
      const why = view.file.error
        ? `The file of the checks is wrong: ${view.file.error}`
        : "The checks of the repository changed. Look at them and approve.";
      await this.settleChecksWait(task, why, summaryPatch, ...args);
      return;
    }
    if (!view.checks.length) {
      await this.settleReady(task, summaryPatch, ...args);
      return;
    }
    if (
      options.skipSetup !== true &&
      this.hasOwnFolder(task) &&
      !(await this.setupPassed(task, ...args))
    ) {
      await this.startFinishedSetup(task, view, folder, summaryPatch, ...args);
      return;
    }
    await this.startChecksRun(
      task,
      view,
      folder,
      summaryPatch,
      undefined,
      ...args
    );
  }

  /** Settles a task in review waiting for the person to approve its checks file. */
  private async settleChecksWait(
    task: TaskView,
    why: string,
    summaryPatch: { finished?: TaskFinished } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.deps.tasks.say(
        {
          taskId: task.id,
          kind: "status",
          author: "program",
          text: "Verifying the work",
          facts: { step: "checks" },
        },
        ...args
      );
    } catch {
      // A missing status row never stops the verification.
    }
    try {
      await this.park(
        task.id,
        {
          status: "in_review",
          holder: null,
          waiting: { on: "checks", who: "person", why },
          ...(summaryPatch.finished !== undefined
            ? { finished: summaryPatch.finished }
            : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /** Runs the setup of a folder before the checks of a main task. */
  private async startFinishedSetup(
    task: TaskView,
    view: ChecksView,
    folder: string,
    summaryPatch: { finished?: TaskFinished } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const checkHolder = `checks-${randomUUID()}`;
    try {
      await this.deps.tasks.settle(
        task.id,
        {
          status: "in_review",
          holder: checkHolder,
          waiting: {
            on: "folder",
            who: "program",
            why: "Preparing the folder",
          },
          expectedHolder: task.holder ?? null,
          ...(summaryPatch.finished !== undefined
            ? { finished: summaryPatch.finished }
            : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) return;
      throw error;
    }
    const controller = this.beginCheckAbort(task.id);
    const context = await this.checksContext(
      task,
      folder,
      controller.signal,
      ...args
    );
    this.follow(
      this.runSetupJob(
        task.id,
        checkHolder,
        view,
        folder,
        context,
        controller,
        {
          kind: "checks",
          ...(summaryPatch.finished !== undefined
            ? { summaryFinished: summaryPatch.finished }
            : {}),
        },
        ...args
      )
    );
  }

  /** Takes the task for its checks and leaves the queue for the commands. */
  private async startChecksRun(
    task: TaskView,
    view: ChecksView,
    folder: string,
    summaryPatch: { finished?: TaskFinished } = {},
    currentHolder?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const holder = currentHolder ?? `checks-${randomUUID()}`;
    try {
      await this.deps.tasks.settle(
        task.id,
        {
          status: "in_review",
          holder,
          waiting: {
            on: "checks",
            who: "program",
            why: "Running the checks",
          },
          expectedHolder: task.holder ?? null,
          ...(summaryPatch.finished !== undefined
            ? { finished: summaryPatch.finished }
            : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) return;
      throw error;
    }
    const settled = await this.deps.tasks.get(task.id, ...args);
    const controller = this.beginCheckAbort(task.id);
    const context = await this.checksContext(
      settled,
      folder,
      controller.signal,
      ...args
    );
    this.follow(
      this.runChecksJob(
        task.id,
        holder,
        settled.workspaceId ?? "",
        view.checks,
        folder,
        context,
        controller,
        summaryPatch.finished,
        ...args
      )
    );
  }

  /** Runs the checks outside the queue of the task and puts the results back in it. */
  private async runChecksJob(
    taskId: string,
    holder: string,
    workspaceId: string,
    list: ChecksView["checks"],
    folder: string,
    context: ToolExecutionContext,
    controller: AbortController,
    summaryFinished: TaskFinished | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    let results: CheckResult[];
    try {
      results = await this.deps.checks!.run(
        folder,
        list,
        context,
        { workspaceId, taskId },
        ...args
      );
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      results = list.map((check) => ({
        name: check.name,
        result: "fail" as const,
        seconds: 0,
        tail: scrubSensitivePatterns(reason),
      }));
    } finally {
      this.endCheckAbort(taskId, controller);
    }
    await this.enqueueTask(taskId, () =>
      this.afterChecksJob(taskId, holder, results, summaryFinished, ...args)
    );
  }

  /** Uses the results of the checks, back in the queue of the task. */
  private async afterChecksJob(
    taskId: string,
    holder: string,
    results: readonly CheckResult[],
    summaryFinished: TaskFinished | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const pullRequestChecks = this.pullRequestChecks.delete(taskId);
    const task = await this.deps.tasks.get(taskId, ...args);
    if (
      task.status === "done" ||
      task.status === "cancelled" ||
      task.holder !== holder
    ) {
      return;
    }
    const waiting = await this.waitingMessages(task, ...args);
    const rows: Array<{ result: CheckResult; row: TaskMessageView }> = [];
    for (const result of results) {
      const row = await this.deps.tasks.say(
        {
          taskId,
          kind: "check",
          author: "program",
          text: result.tail,
          facts: {
            name: result.name,
            result: result.result,
            seconds: result.seconds,
            ...(typeof (result as unknown as { runId?: unknown }).runId === "string"
              ? { run: (result as unknown as { runId: string }).runId }
              : {}),
          },
        },
        ...args
      );
      rows.push({ result, row });
    }
    const failedRows = rows.filter((entry) => entry.result.result !== "pass");
    const lastFailed = failedRows[failedRows.length - 1];
    if (waiting.length > 0) {
      const parts = waiting.map((row) => row.text);
      if (failedRows.length > 0) parts.push(this.checksFailedText(results));
      const lastRow = rows[rows.length - 1]?.row;
      const messageId = lastFailed
        ? `task-message-${lastFailed.row.id}`
        : `task-message-${(lastRow ?? waiting[waiting.length - 1]).id}`;
      const outcome = await this.tellNow(
        taskId,
        parts.join("\n\n"),
        messageId,
        {},
        ...args
      );
      if (outcome === "delivered") return;
    }
    if (lastFailed) {
      const names = failedRows.map((entry) => entry.result.name).join(", ");
      const rules = await this.rulesFor(task, ...args);
      await this.failed(
        task,
        `Checks failed: ${names}`,
        rules,
        {
          text: this.checksFailedText(results),
          messageId: `task-message-${lastFailed.row.id}`,
        },
        ...args
      );
      return;
    }
    if (pullRequestChecks) {
      const prTask = await this.deps.tasks.get(taskId, ...args);
      if (prTask.pullRequest) {
        await this.afterPullRequestChecksPassed(prTask, ...args);
        return;
      }
    }
    await this.settleReady(
      task,
      summaryFinished !== undefined ? { finished: summaryFinished } : {},
      ...args
    );
  }

  /** The text given to who works on a task when its checks failed. */
  private checksFailedText(results: readonly CheckResult[]): string {
    const failed = results.filter((result) => result.result !== "pass");
    const lines = failed.map(
      (result) =>
        `${result.name} (${result.result}):\n${result.tail || "(no output)"}`
    );
    return `These checks failed. Fix the cause, never the check.\n\n${lines.join("\n\n")}`;
  }

  /** Reads a conversation; `undefined` when it does not exist or is being deleted. */
  private async sessionOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session | undefined> {
    if (typeof this.deps.sessions.getSession !== "function") return undefined;
    try {
      const session = await this.deps.sessions.getSession(sessionId, ...args);
      if (typeof this.deps.sessions.isDeleting === "function") {
        if (this.deps.sessions.isDeleting(sessionId)) return undefined;
      }
      return session;
    } catch (error: unknown) {
      if (error instanceof SessionNotFoundError) return undefined;
      if (error instanceof HarnessError && error.code === 404) return undefined;
      throw error;
    }
  }

  /** Reads the log of a conversation; empty when there is none to read. */
  private async historyOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent[]> {
    if (typeof this.deps.sessions.history !== "function") return [];
    try {
      return await this.deps.sessions.history(sessionId, ...args);
    } catch (error: unknown) {
      if (error instanceof SessionNotFoundError) return [];
      if (error instanceof HarnessError && error.code === 404) return [];
      throw error;
    }
  }

  /** Whether the run of a task is active. */
  private async runActive(
    task: Pick<TaskView, "runId">,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (!task.runId) return false;
    try {
      const view = await this.deps.runs.get(task.runId, ...args);
      return view?.status === "running";
    } catch {
      return false;
    }
  }

  /** Marks notices `sent` with the revision they were read at; reports a 409. */
  private async settleNotices(
    tasks: readonly Pick<TaskView, "id" | "revision">[],
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    let conflict = false;
    for (const task of tasks) {
      try {
        await this.deps.tasks.settle(
          task.id,
          { notice: "sent", expectedRevision: task.revision },
          ...args
        );
      } catch (error: unknown) {
        if (error instanceof TaskTransitionError) {
          conflict = true;
          continue;
        }
        if (error instanceof HarnessError && error.code === 404) continue;
        throw error;
      }
    }
    return conflict;
  }

  /** Handles the `user/message` events the flow listens to. */
  private async onSessionEvent(
    sessionId: string,
    payload: Record<string, any>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const id = payload?.id;
    const pending =
      typeof id === "string" ? this.pendingWakes.get(id) : undefined;
    if (pending) {
      this.pendingWakes.delete(id as string);
      const conflict = await this.settleNotices(pending.tasks, ...args);
      if (conflict) this.follow(this.wake(pending.requester, ...args));
    }
    if (payload?.source === undefined || payload?.source === null) {
      await this.personContinued(sessionId, ...args);
    }
  }

  /** A message of a person clears the quiet of its open cards and lets a blocked main task of a lead go on. */
  private async personContinued(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const session = await this.sessionOf(sessionId, ...args);
    if (!session) return;
    const tasks = await this.deps.tasks.list({}, ...args);
    const quietCards = tasks.filter(
      (task) =>
        task.requesterSessionId === sessionId &&
        task.quiet === true &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    for (const card of quietCards) {
      try {
        await this.deps.tasks.settle(card.id, { quiet: null }, ...args);
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    }
    if (!session.orchestration) return;
    const main = tasks.find(
      (task) =>
        !task.parentId &&
        task.sessionId === sessionId &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    if (!main || main.status !== "blocked" || main.waiting?.on !== "person") {
      return;
    }
    if (main.waiting.why === "The team of this task was deleted") return;
    const thread = await this.deps.tasks
      .wholeThread(main.id, ...args)
      .catch(() => []);
    if (thread.some((row) => row.kind === "question" && !row.question?.answer)) {
      return;
    }
    try {
      await this.deps.tasks.settle(
        main.id,
        { status: "in_progress", waiting: null },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /** The task of a requester conversation: the open main task or the task of the agent conversation. */
  private requesterTask(
    session: Session,
    requester: string,
    tasks: readonly TaskView[]
  ): TaskView | undefined {
    if (session.orchestration) {
      return tasks.find(
        (task) =>
          !task.parentId &&
          task.sessionId === requester &&
          task.status !== "done" &&
          task.status !== "cancelled"
      );
    }
    if (session.taskId) {
      return tasks.find((task) => task.id === session.taskId);
    }
    return undefined;
  }

  /**
   * The tasks a wake reads: the ones this conversation asked for, read by
   * `requesterSessionId`; plus the open main task of a lead, read by its `sessionId`,
   * and the task of this conversation (`Session.taskId`), read by id.
   */
  private async wakeTasksOf(
    session: Session,
    requester: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const asked = await this.deps.tasks.list(
      { kinds: TASK_KINDS, requesterSessionId: requester },
      ...args
    );
    const seen = new Set(asked.map((task) => task.id));
    const extra: TaskView[] = [];
    if (session.orchestration) {
      const main = await this.deps.tasks.mainTaskOf(requester, ...args);
      if (main && !seen.has(main.id)) {
        seen.add(main.id);
        extra.push(main);
      }
    }
    if (session.taskId && !seen.has(session.taskId)) {
      const own = await this.deps.tasks
        .get(session.taskId, ...args)
        .catch(() => undefined);
      if (own) {
        seen.add(own.id);
        extra.push(own);
      }
    }
    return [...asked, ...extra];
  }

  /**
   * Settles a consult that ended: the report row, `done` or `cancelled` with
   * its notice due, and the wake of the conversation that asked. Runs in the
   * queue of the task, only while it is `in_progress`.
   */
  private async consultEnded(
    taskId: string,
    end: ConsultEnd,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const task = await this.deps.tasks
      .get(taskId, ...args)
      .catch(() => undefined);
    if (!task || task.status !== "in_progress") return;
    let status: "done" | "cancelled";
    let text: string;
    if (end.kind === "cap") {
      status = "done";
      text = `The agent stopped: ${end.text}`;
    } else if (!end.ok) {
      status = "done";
      text = `The agent failed: ${errorText(end.error)}`;
    } else if (end.result.cancelled) {
      status = "cancelled";
      text = "The agent was stopped.";
    } else {
      status = "done";
      const content = end.result.content ?? "";
      text = content.trim().length ? content : "(the agent wrote nothing)";
    }
    try {
      await this.deps.tasks.say(
        {
          id: `report-${task.sessionId ?? task.id}`,
          taskId: task.id,
          kind: "report",
          author: task.agentProfileId ?? "program",
          text,
        },
        ...args
      );
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "consultEnded", true)).for(
        this.consultEnded
      );
      log.error("Could not store the report of a consult", error);
    }
    try {
      await this.deps.tasks.settle(
        task.id,
        {
          status,
          holder: null,
          ...(task.requesterSessionId ? { notice: "due" as const } : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
    if (task.requesterSessionId) {
      this.follow(this.wake(task.requesterSessionId, ...args));
    }
  }

  /** Name shown for a task in a wake entry: the agent for a talk, the title otherwise. */
  private async wakeEntryAgent(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    if (task.kind === "talk" && task.agentProfileId) {
      return this.agentNameOf(task.agentProfileId, ...args);
    }
    return task.title;
  }

  /** The entries of a wake for the tasks that carry the answer of an agent. */
  private async talkWakeEntries(
    tasks: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<ConsultWakeEntry[]> {
    const entries: ConsultWakeEntry[] = [];
    for (const task of tasks) {
      const thread = await this.deps.tasks
        .wholeThread(task.id, ...args)
        .catch(() => []);
      const report = [...thread]
        .reverse()
        .find((row) => row.kind === "report");
      entries.push({
        id: task.id,
        agent: await this.wakeEntryAgent(task, ...args),
        answer: report?.text ?? "",
      });
    }
    return entries;
  }

  /** One pass of the wake of an ordinary conversation with called agents and cards. */
  private async wakeConsult(
    requester: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const tasks = await this.deps.tasks.list(
      {
        kinds: ["consult", "talk", "code", "work"],
        requesterSessionId: requester,
      },
      ...args
    );
    const mine = tasks.filter(
      (task) => task.requesterSessionId === requester
    );
    const quietDue = mine.filter(
      (task) => task.notice === "due" && task.quiet === true
    );
    if (quietDue.length) await this.settleNotices(quietDue, ...args);
    const due = mine.filter(
      (task) => task.notice === "due" && task.quiet !== true
    );
    if (!due.length) return false;
    if (await this.archived(requester, ...args)) {
      await this.settleNotices(due, ...args);
      return false;
    }
    if (due.every((task) => task.status === "cancelled")) return false;
    if (this.deps.sessions.isTurnRunning?.(requester)) return false;
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const dependencies = await this.deps.tasks.dependenciesOfIds(
      tasks.map((task) => task.id),
      ...args
    );
    const needs = new Map<string, string[]>();
    for (const dependency of dependencies) {
      if (!byId.has(dependency.dependsOnTaskId)) continue;
      const list = needs.get(dependency.taskId) ?? [];
      list.push(dependency.dependsOnTaskId);
      needs.set(dependency.taskId, list);
    }
    const needsOf = (taskId: string): readonly string[] =>
      needs.get(taskId) ?? [];
    const moving = mine.filter((task) => canMoveByItself(task, byId, needsOf));
    const stuck = due.some(
      (task) =>
        task.status === "blocked" ||
        (task.status === "in_review" && task.waiting?.on === "agent")
    );
    if (!stuck && moving.length > 0) return false;
    const wakeSession = await this.sessionOf(requester, ...args);
    if (await this.heldByPause(wakeSession?.agentProfileId, ...args)) {
      return false;
    }
    const ordered = [...due].sort(
      (left, right) =>
        left.updatedAt - right.updatedAt ||
        left.createdAt - right.createdAt ||
        left.id.localeCompare(right.id)
    );
    const id = wakeMessageId(ordered);
    const history = await this.historyOf(requester, ...args);
    const already = history.find(
      (event) => event.type === "user/message" && event.payload?.id === id
    );
    if (already) {
      const conflict = await this.settleNotices(ordered, ...args);
      if (conflict) this.follow(this.wake(requester, ...args));
      return false;
    }
    const talks = ordered.filter(
      (task) => task.kind === "talk" || task.kind === "consult"
    );
    const others = ordered.filter(
      (task) => task.kind !== "talk" && task.kind !== "consult"
    );
    const parts: string[] = [];
    if (talks.length) {
      parts.push(consultWakeText(await this.talkWakeEntries(talks, ...args)));
    }
    if (others.length || !talks.length) {
      parts.push(wakeText(others, moving.length));
    }
    const outcome = await startLeadTurn(
      this.deps,
      requester,
      parts.join("\n\n"),
      id,
      { kind: "consult", taskId: ordered[0].id },
      {
        inputGuard: () => this.wakeStillDue(ordered, ...args),
        onCommitted: () => this.commitWakeNotices(requester, ordered, ...args),
      },
      ...args
    );
    if (outcome.status === "refused") {
      if (this.deps.sessions.isClosing?.()) return false;
      this.follow(this.wake(requester, ...args));
      return false;
    }
    return outcome.status === "stored";
  }

  /** One pass of the wake of a requester conversation. */
  private async wakeNow(
    requester: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const session = await this.sessionOf(requester, ...args);
    if (!session) {
      const tasks = await this.deps.tasks.list(
        {
          kinds: ["work", "code", "consult", "talk"],
          requesterSessionId: requester,
        },
        ...args
      );
      const due = tasks.filter(
        (task) => task.requesterSessionId === requester && task.notice === "due"
      );
      if (due.length) await this.settleNotices(due, ...args);
      return false;
    }
    if (session.room) return this.deliverRoom(requester, ...args);
    if (
      session.agentProfileId &&
      (session.orchestration || session.agentMain) &&
      (await this.heldByPause(session.agentProfileId, ...args))
    ) {
      return false;
    }
    if (!session.orchestration && !session.taskId) {
      return this.wakeConsult(requester, ...args);
    }
    const tasks = await this.wakeTasksOf(session, requester, ...args);
    const quietDue = tasks.filter(
      (task) =>
        task.requesterSessionId === requester &&
        task.notice === "due" &&
        task.quiet === true
    );
    if (quietDue.length) await this.settleNotices(quietDue, ...args);
    const above = this.requesterTask(session, requester, tasks);
    if (session.orchestration) {
      const answered = await this.leadQuestions(
        session,
        requester,
        above,
        tasks,
        ...args
      );
      if (answered) return false;
    }
    const due = tasks.filter(
      (task) =>
        task.requesterSessionId === requester &&
        task.notice === "due" &&
        task.quiet !== true
    );
    if (!due.length) {
      if (
        session.orchestration &&
        !this.deps.sessions.isTurnRunning?.(requester)
      ) {
        await this.finishMainIfEnded(requester, above, tasks, ...args);
      }
      return false;
    }
    if (!above || above.status === "done" || above.status === "cancelled") {
      await this.settleNotices(due, ...args);
      return false;
    }
    if (session.orchestration) {
      if (this.deps.sessions.isTurnRunning?.(requester)) return false;
    } else if (above.runId && (await this.runActive(above, ...args))) {
      return false;
    }
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const dependencies = await this.deps.tasks.dependenciesOfIds(
      tasks.map((task) => task.id),
      ...args
    );
    const needs = new Map<string, string[]>();
    for (const dependency of dependencies) {
      if (!byId.has(dependency.dependsOnTaskId)) continue;
      const list = needs.get(dependency.taskId) ?? [];
      list.push(dependency.dependsOnTaskId);
      needs.set(dependency.taskId, list);
    }
    const needsOf = (taskId: string): readonly string[] =>
      needs.get(taskId) ?? [];
    const mine = tasks.filter(
      (task) => task.requesterSessionId === requester
    );
    const moving = mine.filter((task) =>
      canMoveByItself(task, byId, needsOf)
    );
    const stuck = due.some(
      (task) =>
        task.status === "blocked" ||
        (task.status === "in_review" && task.waiting?.on === "agent")
    );
    if (!stuck && moving.length > 0) return false;
    const ordered = [...due].sort(
      (left, right) =>
        left.updatedAt - right.updatedAt ||
        left.createdAt - right.createdAt ||
        left.id.localeCompare(right.id)
    );
    const stopped = await this.stoppedToTell(requester, tasks, ...args);
    const talks = ordered.filter((task) => task.kind === "talk");
    const others = ordered.filter((task) => task.kind !== "talk");
    const parts: string[] = [];
    if (talks.length) {
      parts.push(
        consultWakeText(await this.talkWakeEntries(talks, ...args))
      );
    }
    if (others.length || !talks.length) parts.push(wakeText(others, moving.length));
    const body = parts.join("\n\n");
    const text = stopped.length
      ? `${body}\n${stopped.map(stoppedLine).join("\n")}`
      : body;
    const id = wakeMessageId(ordered);
    const history = await this.historyOf(requester, ...args);
    const alreadyStored = history.find(
      (event) => event.type === "user/message" && event.payload?.id === id
    );
    if (alreadyStored) {
      const body =
        typeof alreadyStored.payload?.content === "string"
          ? alreadyStored.payload.content
          : messageText(alreadyStored.payload?.message);
      await this.markStoppedTold(
        stopped.filter((task) => body.includes(stoppedLine(task))),
        ...args
      );
      const conflict = await this.settleNotices(ordered, ...args);
      if (conflict) this.follow(this.wake(requester, ...args));
      return false;
    }
    if (session.orchestration) {
      const outcome = await startLeadTurn(
        this.deps,
        requester,
        text,
        id,
        { kind: "task", taskId: above.id },
        {
          inputGuard: () => this.wakeStillDue(ordered, ...args),
          onCommitted: () => this.commitWakeNotices(requester, ordered, ...args),
        },
        ...args
      );
      if (outcome.status === "refused") {
        if (this.deps.sessions.isClosing?.()) return false;
        this.follow(this.wake(requester, ...args));
        return false;
      }
      if (outcome.status === "stored") {
        await this.markStoppedTold(stopped, ...args);
      }
      if (outcome.status === "stored" && outcome.fallback) {
        const reason =
          outcome.error instanceof Error
            ? outcome.error.message
            : String(outcome.error);
        await this.blockLead(above, `The lead could not start: ${reason}`, ...args);
      }
      return outcome.status === "stored";
    }
    if (!above.runId) return false;
    if (above.stoppedBy === "person") return false;
    if (above.kind === "code") {
      if (this.hasOwnFolder(above)) {
        if (this.activeDelivery && !(await this.activeDelivery.present(above.worktree!))) {
          await this.blockOnFolder(
            above.id,
            "person",
            `The folder of this task is gone: ${above.worktree!.path}`,
            ...args
          );
          return false;
        }
        return this.deliverWake(above, requester, id, ordered, text, stopped, ...args);
      }
      const key = this.folderKey(above);
      return this.serial(this.folderQueues, key, async () => {
        const holder = await this.folderHolderFor(above, ...args);
        if (holder) {
          await this.waitForFolderHolder(above.id, holder, ...args);
          return false;
        }
        return this.deliverWake(above, requester, id, ordered, text, stopped, ...args);
      });
    }
    return this.deliverWake(above, requester, id, ordered, text, stopped, ...args);
  }

  /** Continues the run of a task with the wake message; the folder is already held. */
  private async deliverWake(
    above: TaskView,
    requester: string,
    id: string,
    ordered: readonly TaskView[],
    text: string,
    stopped: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const held = await this.heldByPause(above.agentProfileId, ...args);
    if (held) {
      await this.keepForPause(above, text, id, held, above.agentProfileId!, ...args);
      return false;
    }
    this.pendingWakes.set(id, {
      requester,
      tasks: ordered.map((task) => ({
        id: task.id,
        revision: task.revision,
      })),
    });
    try {
      await this.deps.runs.continueRun(
        above.runId!,
        {
          prompt: text,
          messageId: id,
          source: { kind: "task", taskId: above.id },
          attempt: (above.attempts ?? 0) + 1,
        },
        ...args
      );
    } catch (error: unknown) {
      this.pendingWakes.delete(id);
      if (isBusyError(error)) return false;
      throw error;
    }
    if (!(await this.hasOpenQuestion(above.id, ...args))) {
      await this.settleStarted(above.id, "in_progress", ...args);
    }
    this.trackRun(above.sessionId ?? above.runId!, above.id, above.runId!);
    this.syncTalkAsker(above);
    await this.markStoppedTold(stopped, ...args);
    return true;
  }

  /** The tasks the person stopped since their last wake, not told yet. */
  private async stoppedToTell(
    requester: string,
    tasks: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const stopped = tasks.filter(
      (task) =>
        task.requesterSessionId === requester &&
        task.stoppedBy === "person" &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    const untold: TaskView[] = [];
    for (const task of stopped) {
      const thread = await this.deps.tasks
        .wholeThread(task.id, ...args)
        .catch(() => []);
      if (thread.some((row) => row.id === `told-${task.id}-${task.revision}`)) {
        continue;
      }
      untold.push(task);
    }
    return untold;
  }

  /** Leaves a `status` row with `facts.told` on each stopped task a wake told. */
  private async markStoppedTold(
    tasks: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    for (const task of tasks) {
      try {
        await this.deps.tasks.say(
          {
            id: `told-${task.id}-${task.revision}`,
            taskId: task.id,
            kind: "status",
            author: "program",
            text: "Told to the lead",
            facts: { told: true },
          },
          ...args
        );
      } catch (error: unknown) {
        const { log } = (await this.logCtx(args, "wakeNow", true)).for(
          this.wakeNow
        );
        log.warn("Could not mark a stopped task told", {
          taskId: task.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /** The input guard of a wake: every task still has its revision and its notice due. */
  private async wakeStillDue(
    tasks: readonly Pick<TaskView, "id" | "revision">[],
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    for (const task of tasks) {
      const fresh = await this.deps.tasks
        .get(task.id, ...args)
        .catch(() => undefined);
      if (!fresh || fresh.revision !== task.revision || fresh.notice !== "due") {
        return false;
      }
    }
    return true;
  }

  /** Settles the notices of a wake whose message reached the log. */
  private async commitWakeNotices(
    requester: string,
    tasks: readonly Pick<TaskView, "id" | "revision">[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const conflict = await this.settleNotices(tasks, ...args);
    if (conflict) this.follow(this.wake(requester, ...args));
  }

  /** Blocks a main task of a lead waiting for the person. */
  private async blockLead(
    task: TaskView,
    why: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.park(
        task.id,
        {
          status: "blocked",
          holder: null,
          waiting: { on: "person", who: "person", why },
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /** Reads the last `turn/end` of a lead whose subtasks all ended and ends its main task. */
  private async finishMainIfEnded(
    requester: string,
    main: TaskView | undefined,
    tasks: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!main || main.status !== "in_progress") return;
    if (await this.hasOpenQuestion(main.id, ...args)) return;
    if (await this.openPlanProposal(main.id, ...args)) return;
    if (this.deps.sessions.isTurnRunning?.(requester)) return;
    const subtasks = this.belowOf(main, tasks, requester);
    if (subtasks.length === 0) return;
    if (
      subtasks.some(
        (task) => task.status !== "done" && task.status !== "cancelled"
      )
    ) {
      return;
    }
    if (
      tasks.some(
        (task) => task.requesterSessionId === requester && task.notice === "due"
      )
    ) {
      return;
    }
    const history = await this.historyOf(requester, ...args);
    const lastEnd = [...history].reverse().find((event) => event.type === "turn/end");
    if (!lastEnd) return;
    const status = lastEnd.payload?.status;
    if (status === "done") {
      const lastAssistant = [...history]
        .reverse()
        .find((event) => event.type === "assistant/message");
      const text = messageText(lastAssistant?.payload?.message);
      const turnId =
        typeof lastEnd.payload?.turnId === "string"
          ? lastEnd.payload.turnId
          : undefined;
      await this.finished(
        main,
        text,
        turnId ? { rowId: `report-${turnId}` } : {},
        ...args
      );
      return;
    }
    if (status === "failed") {
      const detail = lastEnd.payload?.error as
        | { message?: string }
        | string
        | undefined;
      const message =
        typeof detail === "string"
          ? detail
          : detail?.message ?? "the turn failed";
      await this.blockLead(main, `The lead stopped: ${message}`, ...args);
      return;
    }
    if (status === "cancelled") {
      if (this.deps.sessions.isClosing?.()) return;
      await this.blockLead(main, "Stopped from its conversation", ...args);
    }
  }

  /**
   * Says something to who works on a task; the caller is already in the queue
   * of the task. With `stoppedBy: "person"` and an order that is not the
   * person's, nothing is delivered: the row stays, a `held` status row is left
   * and the answer is `held`. When the agent of the task is paused, nothing
   * runs either: the text is kept in a `kept-` message row with a `held` status
   * row beside it, the task is settled `blocked` with `waiting` on `paused`,
   * `agentResumed` tells it after the resume and the answer is `kept`.
   */
  private async tellNow(
    taskId: string,
    text: string,
    messageId: string,
    order: { status?: TaskStatus; by?: string; plain?: true } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TellOutcome> {
    return runWithDeviceOrigin(false, async () => {
      const task = await this.deps.tasks.get(taskId, ...args);
      if (task.status === "done" || task.status === "cancelled") return "none";
      if (order.by !== "person") {
        if (
          await this.refusedByProject(
            task,
            { by: order.by ?? "program" },
            ...args
          )
        ) {
          await this.markHeld(taskId, messageId, order.by, ...args);
          return "held";
        }
      }
      if (task.stoppedBy === "person" && order.by !== "person") {
        await this.markHeld(taskId, messageId, order.by, ...args);
        return "held";
      }
      const taskAgent = await this.agentIdForTask(task, ...args);
      const held = await this.heldByPause(taskAgent, ...args);
      if (held) {
        await this.keepForPause(
          task,
          text,
          messageId,
          held,
          taskAgent!,
          ...args
        );
        return "kept";
      }
      if (task.workflowId && !task.agentProfileId) {
        try {
          const started = await this.startWorkflowNow(
            taskId,
            {
              by: order.by ?? "person",
              workflowId: task.workflowId,
              force: true,
            },
            undefined,
            ...args
          );
          return started.runId && started.status === "in_progress"
            ? "delivered"
            : "none";
        } catch {
          return "none";
        }
      }
      const status = order.status ?? "in_progress";
      if (task.runId) {
        if (task.kind === "code") {
          if (this.hasOwnFolder(task)) {
            if (
              this.activeDelivery &&
              !(await this.activeDelivery.present(task.worktree!))
            ) {
              await this.blockOnFolder(
                task.id,
                "person",
                `The folder of this task is gone: ${task.worktree!.path}`,
                ...args
              );
              return "none";
            }
          } else {
            const key = this.folderKey(task);
            return this.serial(this.folderQueues, key, async () => {
              const holder = await this.folderHolderFor(task, ...args);
              if (holder) {
                await this.waitForFolderHolder(task.id, holder, ...args);
                return "none" as const;
              }
              return this.deliverToRun(task, text, messageId, status, ...args);
            });
          }
        }
        return this.deliverToRun(task, text, messageId, status, ...args);
      }
      if (task.sessionId && (await this.isLeadMain(task, ...args))) {
        if (
          typeof this.deps.sessions.getSession === "function" &&
          !(await this.sessionOf(task.sessionId, ...args))
        ) {
          return "none";
        }
        const content = order.plain
          ? text
          : `The task "${task.title}" needs more work:\n\n${text}\n\nAdd a subtask that solves it with task_plan.`;
        const outcome = await startLeadTurn(
          this.deps,
          task.sessionId,
          content,
          messageId,
          { kind: "task", taskId },
          {
            inputGuard: async () => {
              const fresh = await this.deps.tasks
                .get(taskId, ...args)
                .catch(() => undefined);
              return (
                Boolean(fresh) &&
                fresh!.status !== "done" &&
                fresh!.status !== "cancelled"
              );
            },
            onCommitted: async ({ fallback }) => {
              if (!fallback) {
                if (!(await this.hasOpenQuestion(taskId, ...args))) {
                  await this.settleStarted(taskId, status, ...args);
                }
              }
            },
          },
          ...args
        );
        if (
          outcome.status === "failed" ||
          (outcome.status === "stored" && outcome.fallback)
        ) {
          const reason =
            outcome.error instanceof Error
              ? outcome.error.message
              : String(outcome.error);
          await this.blockLead(
            task,
            `The lead could not start: ${reason}`,
            ...args
          );
          return outcome.status === "stored" ? "delivered" : "none";
        }
        return outcome.status === "stored" ? "delivered" : "none";
      }
      return "none";
    });
  }

  /** Hands one text to the run of a task, in progress with a new holder. */
  private async deliverToRun(
    task: TaskView,
    text: string,
    messageId: string,
    status: TaskStatus,
    ...args: MaybeContextualArg<any>
  ): Promise<TellOutcome> {
    if (
      task.sessionId &&
      typeof this.deps.sessions.getSession === "function" &&
      !(await this.sessionOf(task.sessionId, ...args))
    ) {
      return "none";
    }
    // The task is in progress before the run is continued: a stop between the
    // two leaves a task the restart finds and goes on with.
    const settled = !(await this.hasOpenQuestion(task.id, ...args));
    if (settled) await this.settleStarted(task.id, status, ...args);
    const restore = async (): Promise<void> => {
      if (!settled) return;
      try {
        await this.deps.tasks.settle(
          task.id,
          {
            status: task.status,
            waiting: task.waiting ?? null,
            holder: task.holder ?? null,
            stoppedBy: task.stoppedBy ?? null,
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    };
    let continued: AgenticRunView | undefined;
    try {
      continued = await this.deps.runs.continueRun(
        task.runId!,
        {
          prompt: text,
          messageId,
          source: { kind: "task", taskId: task.id },
          attempt: (task.attempts ?? 0) + 1,
        },
        ...args
      );
    } catch (error: unknown) {
      await restore();
      if (isBusyError(error)) return "none";
      const { log } = (await this.logCtx(args, "tellNow", true)).for(
        this.tellNow
      );
      log.warn("Could not tell the agent of a task", {
        taskId: task.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return "none";
    }
    if (continued && continued.status !== "running") {
      await restore();
      return "none";
    }
    this.trackRun(
      continued?.rootSessionId ?? task.sessionId ?? task.runId!,
      task.id,
      task.runId!
    );
    return "delivered";
  }

  /**
   * Redoes the approval of every subtask that waited for the folder the task
   * above used, once that run ended.
   * @private
   */
  private async resumeFolderApprovals(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const tasks = await this.deps.tasks.list({}, ...args);
    const waiting = tasks.filter(
      (task) =>
        task.parentId === taskId &&
        task.status === "in_review" &&
        task.waiting?.on === "folder" &&
        task.waiting.who === taskId
    );
    for (const child of waiting) {
      await this.enqueueTask(child.id, async () => {
        try {
          const current = await this.deps.tasks.get(child.id, ...args);
          if (
            current.status !== "in_review" ||
            current.waiting?.on !== "folder" ||
            current.waiting.who !== taskId
          ) {
            return;
          }
          await this.approveNow(child.id, { by: "person" }, ...args);
          if (child.requesterSessionId) {
            this.follow(this.wake(child.requesterSessionId, ...args));
          }
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      });
    }
  }

  /**
   * Delivers again a wake that waited for the folder of a task, once that task
   * ended: its conversation wakes again now that the folder is free.
   * @private
   */
  private async resumeFolderWaiters(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const tasks = await this.deps.tasks.list({}, ...args);
    const waiting = tasks.filter(
      (task) =>
        task.waiting?.on === "folder" && task.waiting.who === taskId
    );
    for (const task of waiting) {
      if (!task.sessionId) continue;
      await this.wake(task.sessionId, ...args);
    }
  }

  /** Leaves a `held` status row for the thread row a tell did not deliver. */
  private async markHeld(
    taskId: string,
    messageId: string,
    by: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!messageId.startsWith("task-message-")) return;
    const rowId = messageId.slice("task-message-".length);
    if (!rowId || rowId === taskId) return;
    try {
      const thread = await this.deps.tasks.wholeThread(taskId, ...args);
      if (!thread.some((row) => row.id === rowId)) return;
      await this.deps.tasks.say(
        {
          id: `held-${rowId}`,
          taskId,
          kind: "status",
          author: by ?? "program",
          text: "Held while the person stopped this agent",
          facts: { held: rowId },
        },
        ...args
      );
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "tellNow", true)).for(
        this.tellNow
      );
      log.warn("Could not mark a row held", {
        taskId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Puts a task the flow is telling or waking in progress with a new holder. */
  private async settleStarted(
    taskId: string,
    status: TaskStatus,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.deps.tasks.settle(
        taskId,
        {
          status,
          holder: this.newHolder(),
          ...(status === "in_progress"
            ? { waiting: null, stoppedBy: null }
            : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /**
   * Cancels the open tasks of a deleted conversation, the talks and consults it
   * asked for, and the ones below, with no notice.
   */
  private async cancelConversation(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const raw = await this.deps.sessions
      .getSession(sessionId, ...args)
      .catch(() => undefined);
    if (raw?.room) {
      await this.closeRoom(sessionId, "cancelled", ...args);
    }
    const tasks = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    const touched = tasks.filter(
      (task) =>
        task.status !== "done" &&
        task.status !== "cancelled" &&
        (task.sessionId === sessionId ||
          (task.requesterSessionId === sessionId &&
            (task.kind === "talk" || task.kind === "consult")))
    );
    if (!touched.length) return;
    const touchedIds = new Set(touched.map((task) => task.id));
    const order: TaskOrder & { reason?: string } = {
      by: "program",
      reason: "The conversation was deleted",
    };
    for (const task of touched) {
      if (task.parentId && touchedIds.has(task.parentId)) continue;
      await this.enqueueTask(task.id, () =>
        this.cancelNow(task.id, order, { silent: true }, ...args)
      );
      await this.cancelBelow(task.id, order, ...args);
    }
    void this.follow(this.next(...args));
  }

  /** Settles a task whose team is gone to wait for the person, and answers it. */
  private async lostTeam(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    try {
      return await this.park(
        taskId,
        {
          status: "blocked",
          holder: null,
          waiting: {
            on: "person",
            who: "person",
            why: "The team of this task was deleted",
          },
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) {
        return await this.deps.tasks.get(taskId, ...args);
      }
      throw error;
    }
  }

  private async continueTask(
    task: TaskView,
    runId: string,
    prompt: string,
    holder: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const fresh = await this.deps.tasks.get(task.id, ...args);
    if (
      !holder ||
      fresh.holder !== holder ||
      fresh.status !== "in_progress" ||
      fresh.runId !== runId
    ) {
      return;
    }
    const messageId = `task-${randomUUID()}`;
    const held = await this.heldByPause(task.agentProfileId, ...args);
    if (held) {
      if (task.kind === "talk") {
        await this.endTalk(fresh, held, ...args);
        return;
      }
      await this.keepForPause(
        fresh,
        prompt,
        messageId,
        held,
        task.agentProfileId!,
        ...args
      );
      return;
    }
    try {
      await this.deps.runs.continueRun(
        runId,
        {
          prompt,
          messageId,
          source: { kind: "task", taskId: task.id },
          attempt: (fresh.attempts ?? 0) + 1,
        },
        ...args
      );
      this.trackRun(task.sessionId ?? runId, task.id, runId);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      await this.park(
        task.id,
        {
          status: "blocked",
          holder: null,
          waiting: {
            on: "person",
            who: "person",
            why: `It could not continue: ${reason}`,
          },
          ...(task.requesterSessionId ? { notice: "due" as const } : {}),
        },
        ...args
      );
    }
  }

  private async failed(
    task: TaskView,
    why: string,
    rules: TeamRules | undefined,
    options: { text?: string; messageId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const attempts = (task.attempts ?? 0) + 1;
    if (attempts < MAX_FAILURES) {
      if (options.text) {
        const lead = !task.runId ? await this.isLeadMain(task, ...args) : false;
        if (task.runId || lead) {
          await this.deps.tasks.settle(task.id, { attempts }, ...args);
          const outcome = await this.tellNow(
            task.id,
            options.text,
            options.messageId ?? `task-${randomUUID()}`,
            {},
            ...args
          );
          if (outcome === "delivered" || outcome === "held") return;
        } else {
          await this.deps.tasks.settle(task.id, { attempts }, ...args);
        }
      } else if (task.runId) {
        await this.deps.tasks.settle(task.id, { attempts }, ...args);
        await this.continueTask(
          task,
          task.runId,
          `The last run stopped: ${why}. Check what is already done, do not repeat it, and go on.`,
          task.holder,
          ...args
        );
        return;
      }
    }
    if (task.kind === "talk") {
      const roomId = await this.roomOfTalk(task, ...args).catch(
        () => undefined
      );
      if (roomId) {
        await this.endTalk(task, why, ...args).catch(() => undefined);
        return;
      }
    }
    const tellRequester =
      Boolean(task.requesterSessionId) &&
      (!rules || rules.onFailureOf(task.agentProfileId ?? "") === "requester");
    await this.park(
      task.id,
      {
        attempts,
        status: "blocked",
        holder: null,
        waiting: {
          on: "person",
          who: "person",
          why: `Failed ${MAX_FAILURES} times: ${why}`,
        },
        ...(tellRequester ? { notice: "due" as const } : {}),
      },
      ...args
    );
  }

  private async moveNow(
    taskId: string,
    status: TaskStatus,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (status !== "cancelled") {
      await this.assertNoOpenQuestion(taskId, ...args);
    }
    if (status === "in_progress") {
      if (task.status === "in_review" && task.holder) {
        if (await this.stopReviewHolder(task, undefined, ...args)) {
          await this.deps.tasks.release(taskId, task.holder, ...args);
        }
      }
      return this.startNow(taskId, order, ...args);
    }
    if (status === "done" && task.status === "in_review") {
      return this.approveNow(taskId, order, ...args);
    }
    if (status === "cancelled") {
      return this.cancelNow(taskId, order, {}, ...args);
    }
    if (task.status === "in_review" && task.holder && status !== "done") {
      if (
        status === "blocked" &&
        task.workflowId &&
        !task.agentProfileId &&
        task.runId
      ) {
        await this.stopRun(task, undefined, ...args);
        await this.deps.tasks.release(taskId, task.holder, ...args);
      } else if (await this.stopReviewHolder(task, undefined, ...args)) {
        await this.deps.tasks.release(taskId, task.holder, ...args);
      }
    }
    if (
      task.status === "in_progress" &&
      (status === "todo" || status === "blocked" || status === "in_review")
    ) {
      if (status !== "in_review" && task.runId) {
        await this.stopRun(task, undefined, ...args);
      }
      if (task.holder) {
        await this.deps.tasks.release(taskId, task.holder, ...args);
      }
      return this.deps.tasks.transition(taskId, status, ...args);
    }
    return this.deps.tasks.transition(taskId, status, ...args);
  }

  /**
   * Cancels the review run that holds a task and forgets its pending review;
   * a work, checks or folder holder is left alone. Answers whether it stopped one.
   */
  private async stopReviewHolder(
    task: TaskView,
    reason: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const holder = task.holder;
    if (!holder || holder === task.runId) return false;
    if (!(this.reviews.has(holder) || holder.startsWith("agentic-"))) {
      return false;
    }
    await this.cancelRun(holder, reason, ...args);
    this.reviews.delete(holder);
    return true;
  }

  private async cancelNow(
    taskId: string,
    order: TaskOrder & { reason?: string },
    options: { silent?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.kind === "talk") {
      if (task.status === "done" || task.status === "cancelled") return task;
      const byPerson = order.by === "person" && !options.silent;
      if (byPerson) {
        return this.closeTalk(
          task,
          {
            status: "cancelled",
            endedBy: "stopped",
            text: "The person stopped this agent.",
            notice: "due",
            reason: order.reason,
          },
          ...args
        );
      }
      return this.closeTalk(
        task,
        {
          status: "cancelled",
          endedBy: "stopped",
          text: "The agent was stopped.",
          notice: "sent",
          reason: order.reason,
        },
        ...args
      );
    }
    if (task.kind === "consult") {
      if (task.status === "done" || task.status === "cancelled") return task;
      if (task.sessionId) {
        await this.deps.consults?.cancel(
          task.sessionId,
          order.reason,
          ...args
        );
      }
      return this.deps.tasks.get(taskId, ...args);
    }
    this.assertCard(task);
    if (task.status === "done") {
      return this.deps.tasks.transition(taskId, "cancelled", ...args);
    }
    if (task.status === "cancelled") return task;
    this.abortChecks(taskId);
    await this.stopReviewHolder(task, order.reason, ...args);
    if (
      task.sessionId &&
      typeof this.deps.sessions.cancelRunningTurns === "function" &&
      (await this.isLeadMain(task, ...args))
    ) {
      this.deps.sessions.cancelRunningTurns(task.sessionId, "task cancelled");
    }
    if (task.runId) {
      await this.stopRun(task, order.reason, ...args);
    }
    const openQuestions = openQuestionRows(
      await this.deps.tasks.wholeThread(taskId, ...args).catch(() => [])
    );
    for (const question of openQuestions) {
      try {
        await this.deps.tasks.closeQuestion(
          question.id,
          { answer: "Cancelled", answeredBy: "cancelled" },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
    }
    const due = !options.silent && Boolean(task.requesterSessionId);
    const pullRequest = task.pullRequest;
    if (pullRequest) this.unfollowPullRequest(taskId);
    const cancelled = await this.deps.tasks.settle(
      taskId,
      { status: "cancelled", ...(due ? { notice: "due" as const } : {}) },
      ...args
    );
    if (pullRequest) {
      await this.deps.tasks.say(
        {
          id: this.pullRequestRowId(task, pullRequest.number, "cancel"),
          taskId,
          kind: "status",
          author: order.by ?? "person",
          text: `Pull request #${pullRequest.number} stays open on the site`,
        },
        ...args
      );
    }
    if (task.kind === "code" && this.hasOwnFolder(task) && this.activeDelivery) {
      const worktree = task.worktree!;
      const pushed = pullRequest
        ? await this.lastPushed(task, ...args)
        : undefined;
      const closed = await this.activeDelivery.close(
        worktree,
        task.workspaceId ?? worktree.workspaceId,
        pushed ? { pushed } : undefined
      );
      if (!closed.removed) {
        await this.warningRow(
          taskId,
          `The folder of this task is kept at ${worktree.path}: ${
            closed.warning ?? "it holds work that is not committed"
          }`,
          ...args
        );
      }
    }
    if (cancelled.requesterSessionId) {
      if (due) {
        this.follow(this.wakeAndNotify(cancelled.requesterSessionId, ...args));
      } else {
        this.follow(this.notifyIdle(cancelled.requesterSessionId, ...args));
      }
    }
    return cancelled;
  }

  private async cancelBelow(
    taskId: string,
    order: TaskOrder & { reason?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const below = await this.descendants(taskId, ...args);
    for (const childId of below) {
      await this.enqueueTask(childId, async () => {
        const child = await this.deps.tasks.get(childId, ...args);
        if (child.status === "done" || child.status === "cancelled") return;
        await this.cancelNow(childId, order, { silent: true }, ...args);
      });
    }
  }

  private async descendants(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const tasks = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    const root = tasks.find((task) => task.id === taskId);
    const below = descendantsOf(tasks, taskId);
    const seen = new Set(below.map((task) => task.id));
    if (root?.sessionId) {
      for (const task of tasks) {
        if (
          task.kind === "talk" &&
          task.requesterSessionId === root.sessionId &&
          task.id !== taskId &&
          !seen.has(task.id)
        ) {
          seen.add(task.id);
          below.push(task);
        }
      }
    }
    return below.map((task) => task.id).reverse();
  }

  private async retryNow(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (await this.refusedByProject(task, order, ...args)) return task;
    const retryAgent = await this.agentIdForTask(task, ...args);
    const held = await this.heldByPause(retryAgent, ...args);
    if (held) {
      if (order.by === "person") throw new TaskTransitionError(held);
      await this.markPausedWaiting(task, retryAgent!, held, ...args);
      return this.deps.tasks.get(taskId, ...args);
    }
    const budgetTodo = task.status === "todo" && task.waiting?.on === "budget";
    if (
      (task.status !== "blocked" &&
        task.status !== "in_review" &&
        !budgetTodo) ||
      task.holder
    ) {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot be retried from ${task.status}${task.holder ? " while it is held" : ""}`
      );
    }
    await this.assertNoOpenQuestion(taskId, ...args);
    const stop = await this.budgetStop(task, ...args);
    if (stop) {
      throw new TaskTransitionError(budgetReachedText(stop));
    }
    if (
      task.kind === "code" &&
      this.deps.checks &&
      (await this.checksStepAfterReport(task, ...args))
    ) {
      await this.deps.tasks.settle(taskId, { attempts: 0 }, ...args);
      const fresh = await this.deps.tasks.get(taskId, ...args);
      if (fresh.status === "blocked") {
        await this.deps.tasks.settle(
          taskId,
          { status: "in_progress", waiting: null },
          ...args
        );
      }
      const runnable = await this.deps.tasks.get(taskId, ...args);
      await this.finishedChecks(runnable, {}, {}, ...args);
      if (budgetTodo) void this.follow(this.next(...args));
      return this.deps.tasks.get(taskId, ...args);
    }
    if (await this.isLeadMain(task, ...args)) {
      await this.deps.tasks.settle(taskId, { attempts: 0 }, ...args);
      await this.tellNow(
        taskId,
        "The person asks you to go on with this task.",
        `task-message-${taskId}`,
        { status: "in_progress" },
        ...args
      );
      return this.deps.tasks.get(taskId, ...args);
    }
    if (task.stoppedBy === "person" && order.by === "person") {
      const fresh = await this.deps.tasks.settle(
        taskId,
        { attempts: 0 },
        ...args
      );
      await this.releaseStopped(fresh, undefined, undefined, ...args);
      return this.deps.tasks.get(taskId, ...args);
    }
    if (
      task.kind === "code" &&
      task.waiting?.on === "folder" &&
      task.waiting.who === "person" &&
      task.waiting.why.startsWith("The folder of this task is gone:")
    ) {
      const old = task.worktree;
      if (old) {
        await this.warningRow(
          taskId,
          `The work done before is on the branch ${old.branch}.`,
          ...args
        );
        try {
          await Service.get<WorkspaceRegistry>(
            "harness-workspace-registry"
          ).delete(old.workspaceId);
        } catch (error: unknown) {
          const { log } = (await this.logCtx(args, "retryNow", true)).for(
            this.retryNow
          );
          log.warn("Could not remove the record of a gone task folder", {
            taskId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      await this.deps.tasks.settle(
        taskId,
        {
          status: "todo",
          waiting: null,
          attempts: 0,
          worktree: null,
          branch: null,
          runId: null,
          sessionId: null,
        },
        ...args
      );
      return this.startNow(taskId, order, ...args);
    }
    await this.deps.tasks.settle(taskId, { attempts: 0 }, ...args);
    const started = await this.startNow(taskId, order, ...args);
    if (budgetTodo) void this.follow(this.next(...args));
    return started;
  }

  /** The body of {@link TaskFlowService.requestChanges}, already in the queue of the task. */
  private async requestChangesNow(
    taskId: string,
    order: TaskOrder & { text: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (
      (task.status !== "in_review" && task.status !== "blocked") ||
      task.holder
    ) {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot take changes from ${task.status}${task.holder ? " while it is held" : ""}`
      );
    }
    await this.assertNoOpenQuestion(taskId, ...args);
    const row = await this.deps.tasks.say(
      {
        taskId,
        kind: "message",
        author: "person",
        text: order.text,
        facts: { roundsReset: true },
      },
      ...args
    );
    await this.deps.tasks.settle(taskId, { rounds: 0, attempts: 0 }, ...args);
    await this.tellNow(
      taskId,
      `The person asks for changes:\n\n${order.text}`,
      `task-message-${row.id}`,
      { by: "person" },
      ...args
    );
    return this.deps.tasks.get(taskId, ...args);
  }

  /** The body of {@link TaskFlowService.review}, already in the queue of the task. */
  private async reviewNow(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (task.kind !== "code" || task.status !== "in_review" || task.holder) {
      throw new TaskTransitionError("This task is not in review");
    }
    let rules: TeamRules | undefined;
    if (task.teamId && this.deps.hierarchies) {
      rules = await this.rulesFor(task, ...args);
    }
    if (!rules) throw new TaskTransitionError("This task has no reviewer");
    const isMain = !task.parentId;
    const reviewerId = rules.reviewerOf(
      isMain ? rules.leadAgentId : task.agentProfileId ?? ""
    );
    if (!reviewerId) throw new TaskTransitionError("This task has no reviewer");
    const info = await this.reviewInfo(task, ...args);
    if (info.change.empty || info.noReview === "no-change") {
      throw new TaskTransitionError("There is nothing to review");
    }
    await this.deps.tasks.settle(taskId, { rounds: 0, attempts: 0 }, ...args);
    await this.deps.tasks.say(
      {
        taskId,
        kind: "status",
        author: order.by,
        text: "The person asked for another review",
        facts: { roundsReset: true },
      },
      ...args
    );
    const fresh = await this.deps.tasks.get(taskId, ...args);
    await this.startReview(
      fresh,
      rules,
      reviewerId,
      {
        change: info.change,
        since: info.since,
        ...(info.content !== undefined ? { content: info.content } : {}),
        ...(info.head !== undefined ? { head: info.head } : {}),
      },
      {},
      ...args
    );
    return this.deps.tasks.get(taskId, ...args);
  }

  /** The change part of the evidence of a task: the folder when it is there, else the last `merge` row. */
  private async changeEvidence(
    task: TaskView,
    thread: readonly TaskMessageView[],
    ...args: MaybeContextualArg<any>
  ): Promise<TaskEvidence["change"]> {
    const delivery = this.activeDelivery;
    const since = task.worktree?.baseCommit ?? "";
    if (task.kind === "code" && delivery && task.worktree && since) {
      let there = true;
      if (this.hasOwnFolder(task)) {
        try {
          there = await delivery.present(task.worktree);
        } catch {
          there = false;
        }
      }
      const folder = there ? await this.checksFolder(task, ...args) : undefined;
      if (folder) {
        try {
          const change = await delivery.changes(folder, since);
          if (!change.empty || change.files.length) {
            return {
              stat: change.stat,
              files: change.files,
              ...(change.patch ? { patch: change.patch } : {}),
            };
          }
          return undefined;
        } catch {
          // The folder is gone or git failed: the last merge row says what changed.
        }
      }
    }
    const merge = [...thread]
      .reverse()
      .find((row) => row.kind === "merge" && Array.isArray(row.facts?.files));
    const files = merge?.facts?.files as string[] | undefined;
    return files && files.length ? { files: [...files] } : undefined;
  }

  /** The base branch of a task: the one of its folder, or the branch checked out when it has none of its own. */
  private async baseBranchOf(
    task: TaskView,
    ..._args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (task.worktree?.base) return task.worktree.base;
    if (task.worktree?.branch) return task.worktree.branch;
    const delivery = this.activeDelivery;
    if (!delivery || !task.workspaceId) return undefined;
    try {
      return (await delivery.available(task.workspaceId)).branch;
    } catch {
      return undefined;
    }
  }

  /**
   * Leaves a main task waiting for the person when only a person may approve it:
   * its base branch is protected, or the team delivers by pull request and the
   * push is an order of the person. Answers whether it was left waiting.
   */
  private async waitsForPerson(
    task: TaskView,
    rules: TeamRules | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (task.kind !== "code") return false;
    const base = await this.baseBranchOf(task, ...args);
    let why: string | undefined;
    if (base && isProtected(base, this.settings().protectedBranches)) {
      why = `The branch ${base} is protected`;
    } else if (rules?.delivery === "pull-request") {
      why = "The pull request is opened by the person";
    }
    if (!why) return false;
    try {
      await this.park(
        task.id,
        { waiting: { on: "person", who: "person", why } },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
    return true;
  }

  private async approveNow(
    taskId: string,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (task.status !== "in_review") {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot be approved from ${task.status}`
      );
    }
    if (task.workflowId && task.holder) {
      throw new TaskTransitionError(
        "The workflow waits for an answer: give it in the workflow"
      );
    }
    if (order.by === "person") {
      if (task.holder) {
        throw new TaskTransitionError("The program is still checking this task");
      }
      if (task.waiting?.messageId) {
        throw new TaskTransitionError("It waits for an answer");
      }
    }
    const open = (await this.deps.tasks.list({}, ...args)).filter(
      (other) =>
        other.parentId === taskId &&
        other.status !== "done" &&
        other.status !== "cancelled"
    );
    if (open.length) {
      throw new TaskTransitionError(
        `Still open: ${open.map((child) => child.title).join(", ")}`
      );
    }
    let rules: TeamRules | undefined;
    if (task.teamId && this.deps.hierarchies) {
      rules = await this.rulesFor(task, ...args);
    }
    if (
      !task.parentId &&
      order.by !== "person" &&
      (await this.waitsForPerson(task, rules, ...args))
    ) {
      return this.deps.tasks.get(taskId, ...args);
    }
    if (
      task.kind === "code" &&
      this.hasOwnFolder(task) &&
      !task.parentId &&
      task.pullRequest
    ) {
      if (task.runId) {
        await this.stopRun(task, undefined, ...args);
      }
      return this.approvePullRequest(task, order, ...args);
    }
    const moved = await this.approveAfterReviewCheck(task, order, ...args);
    if (moved) return moved;
    if (task.runId) {
      await this.stopRun(task, undefined, ...args);
    }
    if (task.kind === "code" && this.hasOwnFolder(task)) {
      return this.approveFolder(task, order, rules, ...args);
    }
    return this.finishApproval(task, order, ...args);
  }

  /** Stores the approval of a task: `done`, the notice and the `status` row. */
  private async finishApproval(
    task: TaskView,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const approved = await this.deps.tasks.settle(
      task.id,
      {
        status: "done",
        ...(task.requesterSessionId ? { notice: "due" as const } : {}),
      },
      ...args
    );
    await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "status",
        author: order.by,
        text: order.note
          ? `Approved by ${order.by}: ${order.note}`
          : `Approved by ${order.by}`,
      },
      ...args
    );
    return approved;
  }

  /**
   * Approves a code task that has a folder of its own: commits the folder of
   * the task above, stores the summary, merges and closes the folder. A
   * conflict goes back to the agent (or to the lead, for a main task), a dirty
   * folder, another branch or a busy repository keeps the task in review and
   * answers `409`.
   * @private
   */
  private async approveFolder(
    task: TaskView,
    order: TaskOrder & { note?: string },
    rules: TeamRules | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree!;
    if (!delivery) {
      const text = "Git is off, and this task has a folder of its own";
      await this.park(
        task.id,
        {
          waiting: { on: "person", who: "person", why: text },
          finished: null,
        },
        ...args
      );
      throw new TaskTransitionError(text);
    }
    if (
      !task.parentId &&
      rules?.delivery === "pull-request" &&
      order.by === "person"
    ) {
      return this.approvePullRequest(task, order, ...args);
    }
    const parent = task.parentId
      ? await this.deps.tasks
          .get(task.parentId, ...args)
          .catch(() => undefined)
      : undefined;
    if (
      parent &&
      (parent.holder || (parent.runId && (await this.runActive(parent, ...args))))
    ) {
      await this.deps.tasks.settle(
        task.id,
        {
          waiting: {
            on: "folder",
            who: parent.id,
            why: `${parent.title} is using the folder`,
          },
          finished: null,
        },
        ...args
      );
      return this.deps.tasks.get(task.id, ...args);
    }
    let receivingPath: string;
    if (parent && this.hasOwnFolder(parent)) {
      receivingPath = parent.worktree!.path;
      const committed = await delivery.commitAll(
        parent.worktree!,
        parent.title
      );
      if (committed.movedFrom) {
        await this.warningRow(
          parent.id,
          `The work was on the branch ${committed.movedFrom} and was brought to ${parent.worktree!.branch}.`,
          ...args
        );
      }
      if (committed.problem) {
        await this.park(
          task.id,
          {
            waiting: { on: "person", who: "person", why: committed.problem },
            finished: null,
          },
          ...args
        );
        throw new TaskTransitionError(committed.problem);
      }
    } else {
      receivingPath = await this.workspaceRoot(task.workspaceId);
    }
    const into = worktree.base;
    try {
      const summary = await this.summarize(task, worktree, ...args);
      await this.deps.tasks.settle(task.id, { finished: summary }, ...args);
    } catch (error: unknown) {
      await this.warningRow(
        task.id,
        `The summary of what changed was not made: ${
          error instanceof Error ? error.message : String(error)
        }`,
        ...args
      );
    }
    const message = `Merge task: ${task.title}`;
    await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "status",
        author: "program",
        text: "Merging the work into its base",
        facts: { step: "merge", by: order.by },
      },
      ...args
    );
    let result = await delivery.merge({
      path: receivingPath,
      into,
      branch: worktree.branch,
      message,
    });
    let refusalPath = receivingPath;
    let refusalInto = into;
    let refusalOwnFolder = false;
    if (!result.ok && result.reason === "conflict" && task.parentId) {
      const brought = await delivery.merge({
        path: worktree.path,
        into: worktree.branch,
        branch: into,
        message,
        leaveConflict: true,
      });
      if (brought.ok) {
        try {
          const head = await delivery.head(worktree);
          await this.deps.tasks.say(
            {
              taskId: task.id,
              kind: "status",
              author: "program",
              text: "The base branch was brought into the branch of the task.",
              facts: { head },
            },
            ...args
          );
        } catch {
          // The approved head is a record of the merge; the merge goes on without it.
        }
        result = await delivery.merge({
          path: receivingPath,
          into,
          branch: worktree.branch,
          message,
        });
      } else if (brought.reason === "conflict") {
        await this.tellConflict(task, into, brought.files, ...args);
        return this.deps.tasks.get(task.id, ...args);
      } else {
        result = brought;
        refusalPath = worktree.path;
        refusalInto = worktree.branch;
        refusalOwnFolder = true;
      }
    }
    if (!result.ok) {
      if (result.reason === "conflict") {
        await this.deps.tasks.settle(task.id, { finished: null }, ...args);
        if (task.parentId) {
          await this.tellConflict(task, into, result.files, ...args);
        } else {
          await this.tellMainConflict(task, into, result.files, ...args);
        }
        return this.deps.tasks.get(task.id, ...args);
      }
      await this.deps.tasks.settle(task.id, { finished: null }, ...args);
      const text = this.mergeRefusalText(
        task,
        refusalPath,
        refusalInto,
        result.reason,
        result.detail,
        result.files,
        refusalOwnFolder
      );
      await this.park(
        task.id,
        { waiting: { on: "person", who: "person", why: text } },
        ...args
      );
      throw new TaskTransitionError(text);
    }
    return this.afterMerge(task, order, result.commit, undefined, ...args);
  }

  /**
   * Closes the folder of a merged task and finishes the approval. The merge row
   * has the fixed id `merge-<branch>` (a recovered pass finds it and adds no
   * second row) and names the commit when it is known; a folder already gone
   * skips the close, and one that still holds work is kept with a warning. The
   * after-merge choice read at the merge decides: `remove` closes the folder and
   * the branch as before, `keep-branch` closes the folder and keeps the branch
   * (`folderKept: "branch"`, also when the close refused and kept the folder),
   * and `keep` closes nothing, stores `folderKept: "folder"` and says in a
   * `status` row with the fixed id `folder-kept-<branch>` where the folder is.
   * @private
   */
  private async afterMerge(
    task: TaskView,
    order: TaskOrder & { pushed?: string },
    commit: string | undefined,
    rowId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree!;
    const into = worktree.base;
    const choice = await this.afterMergeChoice(task, ...args);
    const before = await this.deps.tasks.get(task.id, ...args);
    if (before.finished && commit !== undefined) {
      await this.deps.tasks.settle(
        task.id,
        { finished: { ...before.finished, commit } },
        ...args
      );
    }
    await this.deps.tasks.say(
      {
        id: rowId ?? `merge-${worktree.branch}`,
        taskId: task.id,
        kind: "merge",
        author: "program",
        text: commit ? `Merged into ${into}: ${commit}` : `Merged into ${into}`,
        facts: commit ? { commit } : {},
      },
      ...args
    );
    if (choice === "keep") {
      await this.deps.tasks.settle(
        task.id,
        { folderKept: "folder" },
        ...args
      );
      await this.deps.tasks.say(
        {
          id: `folder-kept-${worktree.branch}`,
          taskId: task.id,
          kind: "status",
          author: "program",
          text: `The folder of this task is kept at ${worktree.path}`,
        },
        ...args
      );
      return this.finishApproval(task, order, ...args);
    }
    let present: boolean;
    try {
      present = await delivery!.present(worktree);
    } catch {
      present = false;
    }
    if (present) {
      const closeOptions: { keepBranch?: true; pushed?: string } = {};
      if (choice === "keep-branch") closeOptions.keepBranch = true;
      if (order.pushed) closeOptions.pushed = order.pushed;
      const closed = await delivery!.close(
        worktree,
        task.workspaceId ?? worktree.workspaceId,
        Object.keys(closeOptions).length ? closeOptions : undefined
      );
      if (!closed.removed) {
        await this.warningRow(
          task.id,
          `The folder of this task is kept at ${worktree.path}: ${
            closed.warning ?? "it holds work that is not committed"
          }`,
          ...args
        );
      }
      if (choice === "keep-branch") {
        await this.deps.tasks.settle(
          task.id,
          { folderKept: "branch" },
          ...args
        );
      }
    }
    return this.finishApproval(task, order, ...args);
  }

  /** The after-merge choice of a task: its own, else the main task's, else the setting. */
  private async afterMergeChoice(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<"remove" | "keep-branch" | "keep"> {
    if (task.afterMerge) return task.afterMerge;
    let parentId = task.parentId;
    const seen = new Set<string>([task.id]);
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = await this.deps.tasks
        .get(parentId, ...args)
        .catch(() => undefined);
      if (!parent) break;
      if (!parent.parentId) {
        if (parent.afterMerge) return parent.afterMerge;
        break;
      }
      parentId = parent.parentId;
    }
    return this.flowSettings.afterMerge ?? "remove";
  }

  /**
   * @description Remove the folder and the branch a merged task kept
   * @summary Only for a task with `folderKept: "folder"`; anything else answers
   * `409` "There is no folder to remove". Closes the folder whole, with its
   * branch; a removal that succeeded clears `folderKept`, and a refusal answers
   * `409` with its reason while the folder stays.
   * @param {string} taskId - the task.
   * @param {TaskOrder} order - who asks; `approve` is the check of the person.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task after the removal.
   * @throws {TaskTransitionError} (409) when there is no kept folder or something would be lost.
   * @category Tasks
   */
  async removeFolder(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "removeFolder", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, async () => {
      const task = await this.deps.tasks.get(id, ...args);
      if (task.folderKept !== "folder" || !task.worktree) {
        throw new TaskTransitionError("There is no folder to remove");
      }
      const delivery = this.activeDelivery;
      if (!delivery) {
        throw new TaskTransitionError(
          "Git is off, and this task has a folder of its own"
        );
      }
      if (order?.approve) await order.approve();
      const worktree = task.worktree;
      const pushed = task.pullRequest
        ? await this.lastPushed(task, ...args)
        : undefined;
      const closed = await delivery.close(
        worktree,
        task.workspaceId ?? worktree.workspaceId,
        pushed ? { pushed } : undefined
      );
      if (!closed.removed) {
        throw new TaskTransitionError(
          closed.warning ?? "it holds work that is not committed"
        );
      }
      return this.deps.tasks.settle(task.id, { folderKept: null }, ...args);
    });
  }

  /**
   * Approves a main task that delivers by pull request: opens the pull request
   * when the task has none, reads the site when it has one, sends the commits or
   * finishes the task when it was merged.
   * @private
   */
  private async approvePullRequest(
    task: TaskView,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const delivery = this.activeDelivery;
    if (!delivery) {
      const text = "Git is off, and this task has a folder of its own";
      await this.quiet(() => this.park(
        task.id,
        {
          waiting: { on: "person", who: "person", why: text },
          finished: null,
        },
        ...args
      ));
      throw new TaskTransitionError(text);
    }
    if (task.pullRequest) {
      const reading = await this.readPullRequest(task.id, ...args);
      if (!reading.state) {
        throw new TaskTransitionError(
          `The pull request could not be read: ${reading.problem ?? "unknown"}`
        );
      }
      const state = reading.state;
      if (state.state === "open") {
        await this.approvalRow(task, order, ...args);
        return this.sendCommits(task, order, false, ...args);
      }
      if (state.state === "merged") {
        if (await this.sent(task, ...args)) {
          return this.finishMerged(task, state, ...args);
        }
        await this.deps.tasks.settle(
          task.id,
          { pullRequest: null },
          ...args
        );
        const fresh = await this.deps.tasks.get(task.id, ...args);
        return this.openPullRequest(fresh, order, ...args);
      }
      await this.deps.tasks.settle(task.id, { pullRequest: null }, ...args);
      const fresh = await this.deps.tasks.get(task.id, ...args);
      return this.openPullRequest(fresh, order, ...args);
    }
    return this.openPullRequest(task, order, ...args);
  }

  /** Writes the status row that an approval of a pull request leaves in the thread. */
  private async approvalRow(
    task: TaskView,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "status",
        author: order.by,
        text: order.note
          ? `Approved by ${order.by}: ${order.note}`
          : `Approved by ${order.by}`,
        facts: { step: "pull-request", by: order.by },
      },
      ...args
    );
  }

  /** Opens the pull request of a task, or finishes it when the address is unreadable. */
  private async openPullRequest(
    task: TaskView,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree!;
    await this.approvalRow(task, order, ...args);
    try {
      const summary = await this.summarize(task, worktree, ...args);
      await this.deps.tasks.settle(task.id, { finished: summary }, ...args);
    } catch (error: unknown) {
      await this.warningRow(
        task.id,
        `The summary of what changed was not made: ${
          error instanceof Error ? error.message : String(error)
        }`,
        ...args
      );
    }
    let result:
      | { ok: true; url: string; number: number }
      | { ok: false; reason: string };
    if (!delivery?.pullRequest) {
      result = { ok: false, reason: "Git is off" };
    } else {
      try {
        result = await delivery.pullRequest({
          workspaceId: task.workspaceId ?? worktree.workspaceId,
          path: worktree.path,
          base: worktree.base,
          title: task.title,
          description: task.description ?? "",
        });
      } catch (error: unknown) {
        result = {
          ok: false,
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    }
    if (!result.ok) {
      await this.quiet(() => this.park(
        task.id,
        {
          finished: null,
          waiting: { on: "person", who: "person", why: result.reason },
        },
        ...args
      ));
      throw new TaskTransitionError(result.reason);
    }
    await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "merge",
        author: "program",
        text: `Pull request #${result.number}: ${result.url}`,
        facts: { url: result.url, number: result.number },
      },
      ...args
    );
    const ref = pullRequestOf(result.url, result.number);
    if (!ref) {
      await this.warningRow(
        task.id,
        "The address of the pull request was not understood; it is not followed.",
        ...args
      );
      return this.finishApproval(task, order, ...args);
    }
    await this.deps.tasks.settle(
      task.id,
      {
        pullRequest: ref,
        status: "in_review",
        holder: null,
        waiting: null,
      },
      ...args
    );
    const fresh = await this.deps.tasks.get(task.id, ...args);
    return this.sendCommits(fresh, order, false, ...args);
  }

  /** Reads the state of the pull request of a task now, through the follow service when wired. */
  private async readPullRequest(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PullRequestReading> {
    const service = this.pullRequests();
    if (service) {
      const reading = await service.readNow(taskId, ...args);
      if (reading.state || reading.problem) return reading;
    }
    const task = await this.deps.tasks.get(taskId, ...args);
    const delivery = this.activeDelivery;
    if (!delivery?.pullRequestState || !task.pullRequest) {
      return { problem: "git-off", readAt: Date.now() };
    }
    try {
      const result = await delivery.pullRequestState(task.pullRequest);
      if (result.ok) {
        void this.pullRequestRead(taskId, result.state, ...args).catch(
          () => undefined
        );
        return { state: result.state, readAt: Date.now() };
      }
      return { problem: result.reason, readAt: Date.now() };
    } catch {
      return { problem: "unreachable", readAt: Date.now() };
    }
  }

  /**
   * Sends the head of a task to the branch of its open pull request, outside
   * the queue of the task, and uses the answer back in its queue.
   * @private
   */
  private async sendCommits(
    task: TaskView,
    order: TaskOrder & { note?: string },
    skipReviewCheck: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const ref = task.pullRequest;
    const worktree = task.worktree;
    if (!ref || !worktree) return task;
    const fresh = await this.deps.tasks.get(task.id, ...args);
    if (fresh.status === "done" || fresh.status === "cancelled") return fresh;
    const thread = await this.deps.tasks
      .wholeThread(fresh.id, ...args)
      .catch(() => []);
    const orderedByPerson =
      order.by === "person" || this.personOrdered(thread);
    if (!skipReviewCheck && !orderedByPerson) {
      const blocked = await this.approveAfterReviewCheck(
        fresh,
        { by: "program" },
        ...args
      );
      if (blocked) return blocked;
    }
    const delivery = this.activeDelivery;
    if (!delivery?.updatePullRequest) {
      const why = `Git is off, and the commits could not be sent to pull request #${ref.number}`;
      const settled = await this.quiet(() => this.park(
        fresh.id,
        {
          status: "in_review",
          holder: null,
          waiting: { on: "person", who: "person", why },
          expectedHolder: fresh.holder ?? null,
        },
        ...args
      ));
      return settled ?? this.deps.tasks.get(fresh.id, ...args);
    }
    const holder = `pull-request-${randomUUID()}`;
    this.givenHolders.add(holder);
    let taken: TaskView;
    try {
      taken = await this.deps.tasks.settle(
        fresh.id,
        {
          status: "in_review",
          holder,
          waiting: {
            on: "external",
            who: "program",
            why: `Sending the work to pull request #${ref.number}`,
          },
          expectedHolder: fresh.holder ?? null,
        },
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) {
        return this.deps.tasks.get(fresh.id, ...args);
      }
      throw error;
    }
    this.follow(this.runSendCommitsJob(taken.id, holder, taken, ...args));
    return taken;
  }

  /** Pushes outside the queue of the task and puts the answer back in it. */
  private async runSendCommitsJob(
    taskId: string,
    holder: string,
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree!;
    const ref = task.pullRequest!;
    let result:
      | { ok: true; head: string; pushed: boolean }
      | {
          ok: false;
          reason: "behind" | "ended" | "refused";
          detail: string;
        };
    if (!delivery?.updatePullRequest) {
      result = { ok: false, reason: "refused", detail: "Git is off" };
    } else {
      try {
        result = await delivery.updatePullRequest({
          workspaceId: task.workspaceId ?? worktree.workspaceId,
          path: worktree.path,
          base: worktree.base,
          ref,
        });
      } catch (error: unknown) {
        result = {
          ok: false,
          reason: "refused",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    }
    await this.enqueueTask(taskId, () =>
      runWithDeviceOrigin(false, () =>
        this.afterSendCommits(taskId, holder, result, ...args)
      )
    );
  }

  /** Uses the answer of the site, back in the queue of the task. */
  private async afterSendCommits(
    taskId: string,
    holder: string,
    result:
      | { ok: true; head: string; pushed: boolean }
      | {
          ok: false;
          reason: "behind" | "ended" | "refused";
          detail: string;
        },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (
      task.status === "done" ||
      task.status === "cancelled" ||
      task.holder !== holder ||
      !task.pullRequest
    ) {
      return task;
    }
    const waiting = await this.waitingMessages(task, ...args);
    if (waiting.length > 0) {
      const last = waiting[waiting.length - 1];
      const outcome = await this.tellNow(
        taskId,
        waiting.map((row) => row.text).join("\n\n"),
        `task-message-${last.id}`,
        {},
        ...args
      );
      if (outcome === "delivered") {
        return this.deps.tasks.get(taskId, ...args);
      }
    }
    const fresh = await this.deps.tasks.get(taskId, ...args);
    if (
      fresh.status === "done" ||
      fresh.status === "cancelled" ||
      fresh.holder !== holder ||
      !fresh.pullRequest
    ) {
      return fresh;
    }
    const ref = fresh.pullRequest;
    const number = ref.number;
    const worktree = fresh.worktree!;
    if (result.ok) {
      const head = result.head;
      await this.deps.tasks.say(
        {
          id: this.pullRequestRowId(fresh, number, `sent-${head}`),
          taskId,
          kind: "status",
          author: "program",
          text: result.pushed
            ? `Sent to pull request #${number}: ${head.slice(0, 7)}`
            : `Pull request #${number} is open`,
          facts: { pushed: head, number },
        },
        ...args
      );
      const settled = await this.settleQuiet(
        taskId,
        {
          status: "in_review",
          holder: null,
          waiting: {
            on: "external",
            who: "pull-request",
            why: `Pull request #${number} is open`,
          },
          expectedHolder: holder,
        },
        ...args
      );
      this.followPullRequest(taskId);
      return settled ?? this.deps.tasks.get(taskId, ...args);
    }
    if (result.reason === "behind") {
      const delivery = this.activeDelivery;
      let brought:
        | { ok: true; changed: boolean }
        | { ok: false; reason: "no-remote" | "failed"; detail: string }
        | { ok: false; reason: "conflict"; files: string[] };
      if (!delivery?.bring) {
        brought = { ok: false, reason: "failed", detail: "Git is off" };
      } else {
        try {
          brought = await delivery.bring({
            path: worktree.path,
            branch: worktree.branch,
            from: "branch",
            base: worktree.base,
            ref,
          });
        } catch (error: unknown) {
          brought = {
            ok: false,
            reason: "failed",
            detail: error instanceof Error ? error.message : String(error),
          };
        }
      }
      if (brought.ok) {
        return this.checkAndSend(fresh, holder, "brought", ...args);
      }
      const why =
        brought.reason === "conflict"
          ? `Somebody else sent commits to pull request #${number}, and they conflict in: ${brought.files.join(", ")}`
          : `The commits of pull request #${number} could not be brought in: ${brought.detail}`;
      const settled = await this.quiet(() => this.park(
        taskId,
        {
          holder: null,
          waiting: { on: "person", who: "person", why },
          expectedHolder: holder,
        },
        ...args
      ));
      return settled ?? this.deps.tasks.get(taskId, ...args);
    }
    if (result.reason === "ended") {
      const settled = await this.settleQuiet(
        taskId,
        { holder: null, waiting: null, expectedHolder: holder },
        ...args
      );
      await this.readPullRequest(taskId, ...args);
      return settled ?? this.deps.tasks.get(taskId, ...args);
    }
    const settled = await this.quiet(() => this.park(
      taskId,
      {
        holder: null,
        waiting: {
          on: "person",
          who: "person",
          why: `Pull request #${number} did not take the commits: ${result.detail}`,
        },
        expectedHolder: holder,
      },
      ...args
    ));
    return settled ?? this.deps.tasks.get(taskId, ...args);
  }

  /**
   * Runs the checks after the program brought commits of somebody else into the
   * branch, by the same holder, then sends the commits or waits for the person.
   * @private
   */
  private async checkAndSend(
    task: TaskView,
    currentHolder: string | undefined,
    origin: "brought" | "recovered",
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree;
    const ref = task.pullRequest;
    if (!delivery || !worktree || !ref) return task;
    const fresh = await this.deps.tasks.get(task.id, ...args);
    if (fresh.status === "done" || fresh.status === "cancelled") return fresh;
    let head: string | undefined;
    try {
      head = await delivery.head(worktree);
    } catch {
      head = undefined;
    }
    if (head) {
      await this.deps.tasks.say(
        {
          taskId: fresh.id,
          kind: "status",
          author: "program",
          text:
            origin === "brought"
              ? `The commits of pull request #${ref.number} were brought into the branch of the task.`
              : `Pull request #${ref.number} was checked after a stop.`,
          facts: { head },
        },
        ...args
      );
    }
    const checks = this.deps.checks;
    if (!checks) {
      return this.afterPullRequestChecksPassed(fresh, ...args);
    }
    const folder = await this.checksFolder(fresh, ...args);
    if (!folder) {
      return this.afterPullRequestChecksPassed(fresh, ...args);
    }
    const view = await checks.resolve(
      fresh.workspaceId ?? "",
      folder,
      await this.approvedChecksHashes(fresh, ...args),
      ...args
    );
    if (
      view.source === "file" &&
      view.file &&
      (view.file.error || !view.file.approved)
    ) {
      const why = view.file.error
        ? `The file of the checks is wrong: ${view.file.error}`
        : "The checks of the repository changed. Look at them and approve.";
      await this.settleChecksWait(fresh, why, {}, ...args);
      return this.deps.tasks.get(fresh.id, ...args);
    }
    if (!view.checks.length) {
      return this.afterPullRequestChecksPassed(fresh, ...args);
    }
    this.pullRequestChecks.add(fresh.id);
    await this.startChecksRun(
      fresh,
      view,
      folder,
      {},
      currentHolder ?? fresh.holder,
      ...args
    );
    return this.deps.tasks.get(fresh.id, ...args);
  }

  /** After the checks of a brought-in pull request pass: sends, or waits for the person. */
  private async afterPullRequestChecksPassed(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const fresh = await this.deps.tasks.get(task.id, ...args);
    if (fresh.status === "done" || fresh.status === "cancelled") return fresh;
    const thread = await this.deps.tasks
      .wholeThread(fresh.id, ...args)
      .catch(() => []);
    const orderedByPerson = this.personOrdered(thread);
    if (
      fresh.pullRequest &&
      (orderedByPerson || this.flowSettings.followPullRequests === "fix")
    ) {
      return this.sendCommits(fresh, { by: "program" }, true, ...args);
    }
    const settled = await this.quiet(() => this.park(
      fresh.id,
      {
        status: "in_review",
        holder: null,
        waiting: {
          on: "person",
          who: "person",
          why: "Ready for approval",
        },
        attempts: 0,
        expectedHolder: fresh.holder ?? null,
      },
      ...args
    ));
    return settled ?? this.deps.tasks.get(fresh.id, ...args);
  }

  /**
   * @description What a card shows of the pull request of its task now
   * @summary Answered from the last reading in memory of the follow service
   * (`PullRequestFollowService.reading`), never stored; nothing when no state
   * was read yet.
   * @param {string} taskId - the task.
   * @returns {TaskPullRequestBrief | undefined} the brief of the card, or `undefined`.
   * @category Tasks
   */
  pullRequestNowOf(taskId: string): TaskPullRequestBrief | undefined {
    const id = String(taskId ?? "");
    const state =
      this.pullRequests()?.reading(id)?.state ??
      this.pullRequestStates.get(id);
    return state ? pullRequestBriefOf(state) : undefined;
  }

  /**
   * @description The pull request of a task as the drawer shows it
   * @summary Its reference, the last reading (state, checks, failed checks,
   * conflict, decision, when it was read and the problem when it could not be
   * read) and what is kept for the person: the 20 newest rows not sent, the
   * oldest of them first, and how many there are.
   * @param {string} taskId - the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskPullRequestView>} the view of the pull request.
   * @throws {TaskNotFoundError} (404) when the task is unknown or has no pull request.
   * @category Tasks
   */
  async pullRequestView(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskPullRequestView> {
    await this.logCtx(args, "pullRequestView", true);
    const id = String(taskId ?? "");
    const task = await this.deps.tasks.get(id, ...args);
    const ref = task.pullRequest;
    if (!ref) throw new TaskNotFoundError("This task has no pull request");
    const reading = this.pullRequests()?.reading(id) ?? {};
    const state = reading.state ?? this.pullRequestStates.get(id);
    const brief: TaskPullRequestBrief = state
      ? pullRequestBriefOf(state)
      : { checks: "none", conflict: false };
    const rows = await this.unsent(id, ...args);
    return {
      ...ref,
      ...brief,
      failed: state ? pullRequestFailedOf(state) : [],
      ...(reading.readAt !== undefined ? { readAt: reading.readAt } : {}),
      ...(reading.problem ? { problem: reading.problem } : {}),
      unsentTotal: rows.length,
      unsent: rows.slice(Math.max(0, rows.length - 20)).map((row) => ({
        id: row.id,
        ...(typeof row.facts?.from === "string"
          ? { from: row.facts.from }
          : {}),
        text: row.text,
        ...(typeof row.facts?.url === "string"
          ? { url: row.facts.url }
          : {}),
      })),
    };
  }

  /**
   * @description Reads the pull request of a task now and answers its view
   * @summary Reads the site through the follow service (`readNow`) and then
   * builds `pullRequestView`; a problem of the reading is in the view, not an
   * error.
   * @param {string} taskId - the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskPullRequestView>} the view of the pull request after the reading.
   * @throws {TaskNotFoundError} (404) when the task is unknown or has no pull request.
   * @category Tasks
   */
  async checkPullRequest(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskPullRequestView> {
    await this.logCtx(args, "checkPullRequest", true);
    const id = String(taskId ?? "");
    const service = this.pullRequests();
    if (service) await service.readNow(id, ...args);
    return this.pullRequestView(id, ...args);
  }

  /**
   * @description Applies one reading of the pull request of a task
   * @summary In the queue of the task: an ended task or one without a pull
   * request stops being followed; a task with a holder or not in review is left
   * as it is; a merged pull request finishes the task when everything was sent
   * or waits for the person, a closed one waits for the person, and an open one
   * that waited for the person goes back to waiting for the pull request; an
   * open one that is followed applies what is new (`applyPullRequestNews`),
   * else returns the task. A write only when something changed.
   * @param {string} taskId - the task.
   * @param {PullRequestState} state - the reading of the site.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView | undefined>} the task after the reading.
   * @category Tasks
   */
  async pullRequestRead(
    taskId: string,
    state: PullRequestState,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    await this.logCtx(args, "pullRequestRead", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () =>
      runWithDeviceOrigin(false, () =>
        this.pullRequestReadNow(id, state, ...args)
      )
    );
  }

  /** The body of {@link TaskFlowService.pullRequestRead}, in the queue of the task. */
  private async pullRequestReadNow(
    taskId: string,
    state: PullRequestState,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    let task = await this.deps.tasks
      .get(taskId, ...args)
      .catch(() => undefined);
    if (
      !task ||
      task.status === "done" ||
      task.status === "cancelled" ||
      !task.pullRequest
    ) {
      if (task && (task.status === "done" || task.status === "cancelled")) {
        this.failingSince.delete(state.head);
      }
      this.unfollowPullRequest(taskId);
      return task;
    }
    if (
      task.holder ||
      task.status === "in_progress" ||
      task.status === "blocked"
    ) {
      return task;
    }
    if (task.status !== "in_review") return task;
    const ref = task.pullRequest;
    const number = ref.number;
    this.pullRequestStates.set(taskId, state);
    if (state.state === "merged") {
      if (await this.sent(task, ...args)) {
        return this.finishMerged(task, state, ...args);
      }
      const why = `Pull request #${number} was merged, and the folder has work that is not in it. Approve to open another one.`;
      if (task.waiting?.why === why) return task;
      await this.deps.tasks.say(
        {
          id: this.pullRequestRowId(task, number, "merged"),
          taskId,
          kind: "status",
          author: "program",
          text: why,
        },
        ...args
      );
      const settled = await this.quiet(() => this.park(
        taskId,
        {
          holder: null,
          waiting: { on: "external", who: "person", why },
        },
        ...args
      ));
      return settled ?? this.deps.tasks.get(taskId, ...args);
    }
    if (state.state === "closed") {
      const why = `Pull request #${number} was closed without a merge. Approve to open another one, or cancel the task.`;
      if (task.waiting?.why === why) return task;
      await this.deps.tasks.say(
        {
          id: this.pullRequestRowId(
            task,
            number,
            `closed-${state.head}`
          ),
          taskId,
          kind: "status",
          author: "program",
          text: why,
        },
        ...args
      );
      const settled = await this.quiet(() => this.park(
        taskId,
        {
          holder: null,
          waiting: { on: "external", who: "person", why },
        },
        ...args
      ));
      return settled ?? this.deps.tasks.get(taskId, ...args);
    }
    if (
      task.waiting?.on === "external" &&
      task.waiting?.who === "person"
    ) {
      const settled = await this.settleQuiet(
        task.id,
        {
          waiting: {
            on: "external",
            who: "pull-request",
            why: `Pull request #${number} is open`,
          },
        },
        ...args
      );
      task = settled ?? (await this.deps.tasks.get(taskId, ...args));
    }
    if (state.state === "open" && this.following(task)) {
      return this.applyPullRequestNews(task, state, ...args);
    }
    return task;
  }

  /**
   * @description Sends the rows kept for the person to who works on the task
   * @summary Only for a task of a pull request in review with no holder. Each
   * id must be a row of this task with `facts.told` false, else `TaskError`
   * (400); an id already sent by the person answers `TaskTransitionError`
   * "It was already sent". Tells the texts of those rows inside the frame of
   * the news of the pull request in one message, then stores the status row of
   * the person with `facts.sent` holding the ids joined by a space. A throw
   * writes nothing.
   * @param {string} taskId - the task.
   * @param {readonly string[]} ids - ids of the rows kept for the person.
   * @param {TaskOrder} order - who sends.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task after the sending.
   * @throws {TaskTransitionError} (409) when the task is not in review, has a holder, or an id was already sent.
   * @throws {TaskError} (400) when no id is given or one is not a row kept for the person.
   * @throws {HarnessError} (401) when the order carries an approval check and the credential is missing.
   * @category Tasks
   */
  async sendPullRequest(
    taskId: string,
    ids: readonly string[],
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "sendPullRequest", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () =>
      runWithDeviceOrigin(false, () =>
        this.sendPullRequestNow(id, ids, order, ...args)
      )
    );
  }

  /** The body of {@link TaskFlowService.sendPullRequest}, in the queue of the task. */
  private async sendPullRequestNow(
    taskId: string,
    ids: readonly string[],
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (order?.approve) await order.approve();
    if (task.status !== "in_review" || task.holder) {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot send kept news from ${task.status}${
          task.holder ? " while it is held" : ""
        }`
      );
    }
    if (!task.pullRequest) {
      throw new TaskTransitionError("The task has no pull request");
    }
    const ref = task.pullRequest;
    const list = Array.isArray(ids)
      ? ids.filter(
          (entry): entry is string =>
            typeof entry === "string" && entry.length > 0
        )
      : [];
    if (!list.length) throw new TaskError("A row id is required");
    const thread = await this.deps.tasks.wholeThread(taskId, ...args);
    const already = this.sentIdsByPerson(thread);
    if (list.some((entry) => already.has(entry))) {
      throw new TaskTransitionError("It was already sent");
    }
    const rows = list.map((entry) => {
      const row = thread.find((candidate) => candidate.id === entry);
      if (!row || row.facts?.told !== false) {
        throw new TaskError(
          `Task message "${entry}" is not kept for the person`
        );
      }
      return row;
    });
    const rowId = `sent-${randomUUID()}`;
    const text = newsFrame(
      ref,
      rows.map((row) => row.text).join("\n\n")
    );
    await this.tellNow(
      taskId,
      text,
      `task-message-${rowId}`,
      { by: order?.by ?? "person" },
      ...args
    );
    await this.deps.tasks.say(
      {
        id: rowId,
        taskId,
        kind: "status",
        author: "person",
        text: "Sent to the agent",
        facts: { sent: list.join(" ") },
      },
      ...args
    );
    return this.deps.tasks.get(taskId, ...args);
  }

  /**
   * @description The rows kept for the person that no row of the person sent
   * @summary Rows of the thread with `facts.told` false that no row of the
   * person names in `facts.sent`, oldest first.
   * @param {string} taskId - the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskMessageView[]>} the rows, oldest first.
   * @category Tasks
   */
  async unsent(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView[]> {
    await this.logCtx(args, "unsent", true);
    const id = String(taskId ?? "");
    if (!id) return [];
    const thread = await this.deps.tasks.wholeThread(id, ...args);
    const sent = this.sentIdsByPerson(thread);
    return thread.filter(
      (row) => row.facts?.told === false && !sent.has(row.id)
    );
  }

  /** Ids of the rows a row of the person names in `facts.sent`. */
  private sentIdsByPerson(thread: readonly TaskMessageView[]): Set<string> {
    const sent = new Set<string>();
    for (const row of thread) {
      if (row.author !== "person") continue;
      const value = row.facts?.sent;
      if (typeof value !== "string") continue;
      for (const entry of value.split(" ")) {
        if (entry) sent.add(entry);
      }
    }
    return sent;
  }

  /**
   * Applies what is new in the reading of an open pull request of a task that
   * follows it: the pass row, kept rows, bringing commits of somebody else or
   * the base in, the logs of failed checks and one message to who works on the
   * task.
   * @private
   */
  private async applyPullRequestNews(
    task: TaskView,
    state: PullRequestState,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    const ref = task.pullRequest;
    if (!ref) return task;
    const number = ref.number;
    const delivery = this.activeDelivery;
    const thread: TaskMessageView[] = await this.deps.tasks
      .wholeThread(task.id, ...args)
      .catch(() => []);
    const prefix = `pr-${number}-${task.id}-`;
    const known = new Set<string>();
    for (const row of thread) {
      if (row.id.startsWith(prefix)) known.add(row.id.slice(prefix.length));
    }
    const checks = state.checks ?? [];
    const failedChecks = checks.some((check) => check.result === "fail");
    if (failedChecks) {
      if (!this.failingSince.has(state.head)) {
        this.failingSince.set(state.head, Date.now());
      }
    } else {
      this.failingSince.delete(state.head);
    }
    if (
      checks.length > 0 &&
      checks.every((check) => check.result === "pass") &&
      !known.has(`pass-${state.head}`)
    ) {
      const row = await this.deps.tasks.say(
        {
          id: `${prefix}pass-${state.head}`,
          taskId: task.id,
          kind: "check",
          author: "program",
          text: `The checks of pull request #${number} passed`,
          facts: { name: "pull request", result: "pass", number },
        },
        ...args
      );
      thread.push(row);
      known.add(`pass-${state.head}`);
    }
    const sentRow = [...thread]
      .reverse()
      .find((row) => row.id.startsWith(`${prefix}sent-`));
    const sentHead = sentRow
      ? sentRow.id.slice(`${prefix}sent-`.length)
      : undefined;
    const failingSince = this.failingSince.get(state.head);
    const news = newsOf(state, known, {
      now: Date.now(),
      ...(failingSince !== undefined ? { failingSince } : {}),
      ...(sentRow ? { sentAt: sentRow.createdAt } : {}),
      ...(sentHead !== undefined ? { sentHead } : {}),
    });
    if (!news.length) return this.deps.tasks.get(task.id, ...args);

    const setting = this.flowSettings.followPullRequests ?? "fix";
    const lastPass = lastIndexWhere(thread, (row) =>
      row.id.startsWith(`${prefix}pass-`)
    );
    const lastPerson = lastIndexWhere(
      thread,
      (row) => row.author === "person"
    );
    const threshold = Math.max(lastPass, lastPerson);
    let checksTold = 0;
    thread.forEach((row, index) => {
      if (
        index > threshold &&
        row.id.startsWith(`${prefix}checks-`) &&
        row.facts?.told === true
      ) {
        checksTold += 1;
      }
    });
    const checksThird =
      setting !== "off" &&
      checksTold >= 3 &&
      news.some((item) => item.kind === "checks");
    const kept: PullRequestNews[] = [];
    const told: PullRequestNews[] = [];
    if (checksThird) {
      kept.push(...news);
    } else {
      for (const item of news) {
        let keep = setting === "off" || !item.trusted;
        if (!keep && item.kind === "comment" && item.thread) {
          const count = thread.filter(
            (row) =>
              row.facts?.thread === item.thread && row.facts?.told === true
          ).length;
          if (count >= 3) keep = true;
        }
        (keep ? kept : told).push(item);
      }
    }
    const noTails = new Map<string, string>();
    for (const item of kept) {
      await this.sayPullRequestNewsRow(
        task,
        ref,
        item,
        false,
        noTails,
        ...args
      );
    }
    if (checksThird) {
      const names = (
        news.find((item) => item.kind === "checks")?.failed ?? []
      )
        .map((check) => check.name)
        .join(", ");
      await this.settleQuiet(
        task.id,
        {
          waiting: {
            on: "person",
            who: "person",
            why: `The checks of pull request #${number} failed again after 3 corrections: ${names}`,
          },
        },
        ...args
      );
      return this.deps.tasks.get(task.id, ...args);
    }
    if (!told.length) return this.deps.tasks.get(task.id, ...args);

    let holder: string | undefined;
    const takeHolder = async (why: string): Promise<boolean> => {
      if (holder) return true;
      const id = `pull-request-${randomUUID()}`;
      this.givenHolders.add(id);
      try {
        await this.deps.tasks.settle(
          task.id,
          {
            status: "in_review",
            holder: id,
            waiting: { on: "external", who: "program", why },
            expectedHolder: task.holder ?? null,
          },
          ...args
        );
        holder = id;
        return true;
      } catch (error: unknown) {
        if (error instanceof TaskTransitionError) return false;
        throw error;
      }
    };
    const dropHolder = async (
      waiting?: TaskWaiting
    ): Promise<void> => {
      if (!holder) return;
      const current = holder;
      holder = undefined;
      await this.settleQuiet(
        task.id,
        {
          holder: null,
          waiting: waiting ?? {
            on: "external",
            who: "pull-request",
            why: `Pull request #${number} is open`,
          },
          expectedHolder: current,
        },
        ...args
      );
    };

    if (state.head !== sentHead && delivery?.bring && task.worktree) {
      if (
        !(await takeHolder(`Sending the work to pull request #${number}`))
      ) {
        return this.deps.tasks.get(task.id, ...args);
      }
      const fresh = await this.deps.tasks.get(task.id, ...args);
      const worktree = fresh.worktree ?? task.worktree;
      let brought:
        | { ok: true; changed: boolean }
        | { ok: false; reason: "conflict"; files: string[]; from: string }
        | { ok: false; reason: "no-remote" | "failed"; detail: string };
      try {
        brought = await delivery.bring({
          path: worktree.path,
          branch: worktree.branch,
          from: "branch",
          base: worktree.base,
          ref,
        });
      } catch (error: unknown) {
        brought = {
          ok: false,
          reason: "failed",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      if (brought.ok) {
        let headNow: string | undefined;
        try {
          headNow = await delivery.head(worktree);
        } catch {
          headNow = undefined;
        }
        if (headNow === state.head) {
          await this.deps.tasks.say(
            {
              id: `${prefix}sent-${state.head}`,
              taskId: task.id,
              kind: "status",
              author: "program",
              text: `Sent to pull request #${number}: ${state.head.slice(0, 7)}`,
              facts: { pushed: state.head, number },
            },
            ...args
          );
        }
      } else if (brought.reason === "conflict") {
        await dropHolder({
          on: "person",
          who: "person",
          why: `Somebody else sent commits to pull request #${number}, and they conflict in: ${brought.files.join(", ")}`,
        });
        return this.deps.tasks.get(task.id, ...args);
      } else {
        await dropHolder({
          on: "person",
          who: "person",
          why: `The commits of pull request #${number} could not be brought in: ${brought.detail}`,
        });
        return this.deps.tasks.get(task.id, ...args);
      }
    }

    const activeNews = [...told];
    const conflictIndex = activeNews.findIndex(
      (item) => item.kind === "conflict"
    );
    if (conflictIndex >= 0 && delivery?.bring && task.worktree) {
      const fresh = await this.deps.tasks.get(task.id, ...args);
      const worktree = fresh.worktree ?? task.worktree;
      if (
        !(await takeHolder(`Bringing ${state.base} into the branch of the task`))
      ) {
        return this.deps.tasks.get(task.id, ...args);
      }
      let brought:
        | { ok: true; changed: boolean }
        | { ok: false; reason: "conflict"; files: string[]; from: string }
        | { ok: false; reason: "no-remote" | "failed"; detail: string };
      try {
        brought = await delivery.bring({
          path: worktree.path,
          branch: worktree.branch,
          from: "base",
          base: state.base,
          ref,
        });
      } catch (error: unknown) {
        brought = {
          ok: false,
          reason: "failed",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      if (brought.ok) {
        if (activeNews.length === 1) {
          await this.sayPullRequestNewsRow(
            task,
            ref,
            activeNews[0],
            true,
            noTails,
            ...args
          );
          return this.checkAndSend(fresh, holder, "brought", ...args);
        }
        activeNews.splice(conflictIndex, 1);
      } else if (brought.reason === "conflict") {
        const files = brought.files;
        if (!fresh.runId) {
          await this.deps.tasks.say(
            {
              taskId: task.id,
              kind: "merge",
              author: "program",
              text: files.join("\n"),
              facts: { bringIn: state.base },
            },
            ...args
          );
          activeNews[conflictIndex] = {
            ...activeNews[conflictIndex],
            text: `The pull request conflicts with ${state.base} in: ${files.join(", ")}. The next code subtask receives it with the marks; solve them keeping both intentions.`,
          };
        } else {
          try {
            await delivery.bring({
              path: worktree.path,
              branch: worktree.branch,
              from: "base",
              base: state.base,
              ref,
              leaveConflict: true,
            });
          } catch {
            // The marks are best effort; the text still names the files.
          }
          activeNews[conflictIndex] = {
            ...activeNews[conflictIndex],
            text: `The branch ${state.base} was brought into your folder and has conflicts in: ${files.join(", ")}. Solve the marks keeping both intentions. Do not commit.`,
          };
        }
      } else {
        await this.sayPullRequestNewsRow(
          task,
          ref,
          activeNews[conflictIndex],
          false,
          noTails,
          ...args
        );
        await dropHolder({
          on: "person",
          who: "person",
          why: `Pull request #${number} conflicts with ${state.base}, and it could not be brought in: ${brought.detail}`,
        });
        return this.deps.tasks.get(task.id, ...args);
      }
    }

    const tails = new Map<string, string>();
    const logSeam = delivery?.pullRequestLog;
    if (logSeam) {
      let count = 0;
      for (const item of activeNews) {
        if (item.kind !== "checks") continue;
        for (const check of item.failed ?? []) {
          if (!check.job || count >= 5) continue;
          count += 1;
          try {
            const raw = await logSeam.call(delivery, ref, check.job);
            if (typeof raw === "string" && raw.length > 0) {
              tails.set(check.name, scrubSensitivePatterns(raw));
            }
          } catch {
            // A log that cannot be read leaves the check without lines.
          }
        }
      }
    }
    const text = newsText(ref, activeNews, tails);
    const last = activeNews[activeNews.length - 1];
    const messageId = `task-message-${this.pullRequestRowId(
      task,
      number,
      last.what
    )}`;
    let outcome: TellOutcome;
    try {
      outcome = await this.tellNow(
        task.id,
        text,
        messageId,
        { by: "program" },
        ...args
      );
    } catch (error: unknown) {
      await dropHolder();
      throw error;
    }
    if (outcome === "held") {
      await dropHolder();
      return this.deps.tasks.get(task.id, ...args);
    }
    for (const item of activeNews) {
      await this.sayPullRequestNewsRow(
        task,
        ref,
        item,
        true,
        tails,
        ...args
      );
    }
    const after = await this.deps.tasks.get(task.id, ...args);
    if (holder && after.holder === holder) {
      await dropHolder();
      return this.deps.tasks.get(task.id, ...args);
    }
    return after;
  }

  /** Stores one row of the news of a pull request in the thread of its task. */
  private async sayPullRequestNewsRow(
    task: TaskView,
    ref: TaskPullRequest,
    item: PullRequestNews,
    told: boolean,
    tails: ReadonlyMap<string, string>,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView> {
    const text = this.pullRequestNewsPiece(ref, item, tails);
    const isCheck = told && item.kind === "checks";
    return this.deps.tasks.say(
      {
        id: this.pullRequestRowId(task, ref.number, item.what),
        taskId: task.id,
        kind: isCheck ? "check" : "status",
        author: "program",
        text,
        facts: isCheck
          ? {
              name: "pull request",
              result: "fail",
              number: ref.number,
              told: true,
            }
          : {
              number: ref.number,
              told,
              ...(item.from !== undefined ? { from: item.from } : {}),
              ...(item.url !== undefined ? { url: item.url } : {}),
              ...(item.thread !== undefined ? { thread: item.thread } : {}),
            },
      },
      ...args
    );
  }

  /** The part of `newsText` about one item, with no opening and no closing line. */
  private pullRequestNewsPiece(
    ref: TaskPullRequest,
    item: PullRequestNews,
    tails: ReadonlyMap<string, string>
  ): string {
    const lines = newsText(ref, [item], tails).split("\n");
    return lines.slice(1, -1).join("\n").trim();
  }

  /**
   * @description Finishes a task whose pull request was merged on the site
   * @summary Summarizes the work again with the commit of the merge when it is
   * known, stores the merge row, closes the folder by the after-merge choice
   * and starts what waited. The copy of the person is brought up to date
   * outside the queue of the task without being awaited.
   * @param {TaskView} task - the task.
   * @param {PullRequestState} state - the reading that said it was merged.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the done task.
   * @category Tasks
   */
  private async finishMerged(
    task: TaskView,
    state?: PullRequestState,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const fresh = await this.deps.tasks.get(task.id, ...args);
    const ref = fresh.pullRequest;
    if (!ref) return fresh;
    const number = ref.number;
    const worktree = fresh.worktree;
    const delivery = this.activeDelivery;
    const commit = state?.mergedCommit;
    if (worktree) {
      try {
        const summary = await this.summarize(fresh, worktree, ...args);
        await this.deps.tasks.settle(
          fresh.id,
          { finished: { ...summary, ...(commit ? { commit } : {}) } },
          ...args
        );
      } catch (error: unknown) {
        await this.warningRow(
          fresh.id,
          `The summary of what changed was not made: ${
            error instanceof Error ? error.message : String(error)
          }`,
          ...args
        );
      }
    }
    const pushed = await this.lastPushed(fresh, ...args);
    const rowId = this.pullRequestRowId(fresh, number, "merged");
    await this.deps.tasks.say(
      {
        id: rowId,
        taskId: fresh.id,
        kind: "merge",
        author: "program",
        text: `Pull request #${number} was merged`,
        facts: {
          number,
          url: ref.url,
          ...(commit ? { commit } : {}),
        },
      },
      ...args
    );
    let done: TaskView;
    if (worktree && delivery) {
      done = await this.afterMerge(
        fresh,
        { by: "program", ...(pushed ? { pushed } : {}) },
        commit,
        rowId,
        ...args
      );
    } else {
      done = await this.finishApproval(fresh, { by: "program" }, ...args);
    }
    this.unfollowPullRequest(fresh.id);
    void this.follow(this.next(...args));
    if (worktree && delivery?.bring) {
      void this.follow(this.personCopy(fresh, ref, ...args));
    }
    return done;
  }

  /**
   * @description Finishes a task in review while its pull request stays open on the site
   * @summary Only for a task in review, with no holder and with a pull request.
   * Stores the row that says the pull request stays as it is; when everything
   * was sent, closes the folder as after a merge, else keeps the folder and
   * says where it is.
   * @param {string} taskId - the task.
   * @param {TaskOrder} order - who finishes.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the done task.
   * @throws {TaskTransitionError} (409) when the task is not in review, has a holder, or has no pull request.
   * @throws {HarnessError} (401) when the order carries an approval check and the credential is missing.
   * @category Tasks
   */
  async finishPullRequest(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "finishPullRequest", true);
    const id = String(taskId ?? "");
    const finished = await this.enqueueTask(id, () =>
      this.finishPullRequestNow(id, order, ...args)
    );
    await this.resumeFolderWaiters(id, ...args);
    void this.follow(this.next(...args));
    return finished;
  }

  /** The body of {@link TaskFlowService.finishPullRequest}, in the queue of the task. */
  private async finishPullRequestNow(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    this.assertCard(task);
    if (order?.approve) await order.approve();
    if (task.status !== "in_review" || task.holder || !task.pullRequest) {
      throw new TaskTransitionError(
        "The task has no pull request in review"
      );
    }
    const ref = task.pullRequest;
    const number = ref.number;
    const worktree = task.worktree;
    const delivery = this.activeDelivery;
    const rowId = this.pullRequestRowId(task, number, "finished");
    await this.deps.tasks.say(
      {
        id: rowId,
        taskId: task.id,
        kind: "status",
        author: order.by,
        text: `Finished by you; pull request #${number} stays as it is on the site`,
      },
      ...args
    );
    if (worktree) {
      try {
        const summary = await this.summarize(task, worktree, ...args);
        await this.deps.tasks.settle(
          task.id,
          { finished: summary },
          ...args
        );
      } catch (error: unknown) {
        await this.warningRow(
          task.id,
          `The summary of what changed was not made: ${
            error instanceof Error ? error.message : String(error)
          }`,
          ...args
        );
      }
    }
    const sent = await this.sent(task, ...args);
    let done: TaskView;
    if (sent && worktree && delivery) {
      const pushed = await this.lastPushed(task, ...args);
      done = await this.afterMerge(
        task,
        { by: order.by, ...(pushed ? { pushed } : {}) },
        undefined,
        rowId,
        ...args
      );
    } else {
      if (worktree) {
        await this.settleQuiet(
          task.id,
          { folderKept: "folder" },
          ...args
        );
        await this.warningRow(
          task.id,
          `The folder of this task is kept at ${worktree.path}`,
          ...args
        );
      }
      done = await this.finishApproval(task, order, ...args);
    }
    this.unfollowPullRequest(task.id);
    return done;
  }

  /** Brings the base branch of the workspace of the person up to date, outside the queue. */
  private async personCopy(
    task: TaskView,
    ref: TaskPullRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree;
    if (!delivery?.bring || !worktree) return;
    const base = worktree.base;
    let ok: boolean;
    try {
      const path = await this.workspaceRoot(
        task.workspaceId ?? worktree.workspaceId
      );
      const brought = await delivery.bring({
        path,
        branch: base,
        from: "base",
        base,
        ref,
        onlyAhead: true,
      });
      ok = brought.ok;
    } catch {
      ok = false;
    }
    try {
      await this.deps.tasks.say(
        {
          taskId: task.id,
          kind: "status",
          author: "program",
          text: ok
            ? `Your copy of ${base} is up to date.`
            : `Your copy of ${base} does not have it yet: bring it with git pull.`,
        },
        ...args
      );
    } catch {
      // The copy of the person never stops the end of the task.
    }
  }

  /**
   * The one place where a task waits for the person.
   * @summary A task that waits for the person goes through here. A talk never
   * waits for a person: it ends with {@link endTalk} and the reason. Any other
   * kind is settled as the patch says.
   * @param {string | TaskView} task - the task or its id.
   * @param {TaskSettlePatch} patch - the settle to apply.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the settled task.
   * @private
   */
  private async park(
    task: string | TaskView,
    patch: TaskSettlePatch,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const row =
      typeof task === "string"
        ? await this.deps.tasks.get(task, ...args)
        : task;
    if (row.kind === "talk") {
      return this.endTalk(
        row,
        patch.waiting?.why ?? "It could not go on",
        ...args
      );
    }
    const settled = await this.deps.tasks.settle(row.id, patch, ...args);
    if (settled.requesterSessionId) {
      if (
        settled.status !== "done" &&
        settled.status !== "in_review"
      ) {
        this.follow(this.notifyIdle(settled.requesterSessionId, ...args));
      }
    }
    return settled;
  }

  /** Answers `undefined` when a settle is refused by a transition. */
  private async quiet<T>(work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) return undefined;
      throw error;
    }
  }

  /**
   * Ends a talk that failed with a reason.
   * @summary Stores the row `report` `end-<task id>` with `The agent failed:
   * <why>.`, settles the talk `done` with `endedBy: "failed"` and its notice
   * due, and wakes who asked.
   * @param {string | TaskView} task - the talk or its id.
   * @param {string} why - why it ended.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the settled talk.
   * @private
   */
  private async endTalk(
    task: string | TaskView,
    why: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.closeTalk(
      task,
      {
        status: "done",
        endedBy: "failed",
        text: `The agent failed: ${why}.`,
      },
      ...args
    );
  }

  /**
   * Closes a talk that ended without an answer.
   * @summary Stores the row `report` `end-<task id>` with the text, settles
   * the talk with `endedBy`, a notice due when who asked exists, and wakes who
   * asked.
   * @private
   */
  private async closeTalk(
    task: string | TaskView,
    end: {
      status: "done" | "cancelled";
      endedBy: "failed" | "stopped";
      text: string;
      notice?: "due" | "sent";
      reason?: string;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const row =
      typeof task === "string"
        ? await this.deps.tasks.get(task, ...args)
        : task;
    const fresh = await this.deps.tasks
      .get(row.id, ...args)
      .catch(() => undefined);
    const current = fresh ?? row;
    if (current.status === "done" || current.status === "cancelled") {
      return current;
    }
    try {
      await this.deps.tasks.say(
        {
          id: `end-${current.id}`,
          taskId: current.id,
          kind: "report",
          author: "program",
          text: end.text,
        },
        ...args
      );
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "closeTalk", true)).for(
        this.closeTalk
      );
      log.error("Could not store the end of a talk", error);
    }
    const notice: "due" | "sent" | undefined =
      end.notice === "sent"
        ? current.requesterSessionId
          ? "sent"
          : undefined
        : end.notice === "due" || Boolean(current.requesterSessionId)
          ? "due"
          : undefined;
    const due = notice === "due";
    let settled: TaskView;
    try {
      settled = await this.deps.tasks.settle(
        current.id,
        {
          status: end.status,
          endedBy: end.endedBy,
          holder: null,
          waiting: null,
          ...(notice ? { notice } : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
      return current;
    }
    if (current.runId && end.status === "cancelled") {
      await this.stopRun(current, end.reason, ...args).catch(() => undefined);
    }
    this.syncTalkAsker(settled);
    if (settled.requesterSessionId) {
      if (due) {
        this.follow(this.wakeAndNotify(settled.requesterSessionId, ...args));
      } else {
        this.follow(this.notifyIdle(settled.requesterSessionId, ...args));
      }
    }
    return settled;
  }

  /** Settles a task, answering `undefined` when the transition is refused. */
  private async settleQuiet(
    taskId: string,
    patch: Parameters<TaskService["settle"]>[1],
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    try {
      return await this.deps.tasks.settle(taskId, patch, ...args);
    } catch (error: unknown) {
      if (error instanceof TaskTransitionError) return undefined;
      throw error;
    }
  }

  /** Tells the agent of a subtask that the branch of the task above has conflicts in its folder. */
  private async tellConflict(
    task: TaskView,
    into: string,
    files: string[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const text = `The branch ${into} was brought into your folder and has conflicts in: ${files.join(", ")}. Solve the marks keeping both intentions, run what proves it, and report again. Do not commit.`;
    await this.deps.tasks.settle(task.id, { finished: null }, ...args);
    await this.tellWithRow(task.id, text, ...args);
  }

  /** Tells the lead of a main task that the merge into the base has conflicts. */
  private async tellMainConflict(
    task: TaskView,
    into: string,
    files: string[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const text = `The merge into ${into} has conflicts in: ${files.join(", ")}. Bring ${into} into the work and solve them keeping both intentions.`;
    await this.deps.tasks.say(
      {
        taskId: task.id,
        kind: "merge",
        author: "program",
        text: files.join("\n"),
        facts: { bringIn: into },
      },
      ...args
    );
    await this.tellWithRow(task.id, text, ...args);
  }

  /** Stores a `message` row and tells it to who works on the task, in the queue of the task. */
  private async tellWithRow(
    taskId: string,
    text: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const row = await this.deps.tasks.say(
      { taskId, kind: "message", author: "program", text },
      ...args
    );
    await this.tellNow(
      taskId,
      text,
      `task-message-${row.id}`,
      { by: "program" },
      ...args
    );
  }

  /** Registers again the open turn of each room whose talk still runs, after a start. */
  private async recoverRoomTurns(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "recoverRoomTurns", true)).for(
      this.recoverRoomTurns
    );
    const tasks = await this.deps.tasks.list({ kinds: ["talk"] }, ...args);
    for (const task of tasks) {
      if (task.status === "done" || task.status === "cancelled") continue;
      if (!task.runId || !(await this.runActive(task, ...args))) continue;
      const roomId = await this.roomOfTalk(task, ...args).catch(
        () => undefined
      );
      if (!roomId) continue;
      if (this.roomTurns.get(roomId)?.taskId === task.id) continue;
      const openingId =
        (await this.openingIdOf(task, ...args)) ?? `task-${task.id}`;
      try {
        await this.beginRoomTurn(roomId, task, openingId, ...args);
      } catch (error: unknown) {
        log.warn("Could not register the open turn of a room after a start", {
          taskId: task.id,
          roomId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * @description Continue the work that a stopped server left half done
   * @summary Runs once at the start of the server, after `listen`: every open
   * task is handled by the first rule that fits it, then the leads that were
   * cut, the wakes that were due and the choosing pass. A task held by this
   * start, or whose run is active, is left alone. A failure of one task is
   * logged and the next goes on. Stops when the sessions are closing.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves when the recovery pass ended.
   * @category Tasks
   */
  async recover(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "recover", true)).for(this.recover);
    if (this.deps.sessions.isClosing?.()) return;
    log.info("Recovering the task flow after a start");
    const tasks = await this.deps.tasks.list(
      { kinds: ["work", "code", "consult", "talk"] },
      ...args
    );
    const open = tasks
      .filter((task) => task.status !== "done" && task.status !== "cancelled")
      .sort(
        (left, right) =>
          left.createdAt - right.createdAt || left.id.localeCompare(right.id)
      );
    for (const task of open) this.syncTalkAsker(task);
    for (const listed of open) {
      if (this.deps.sessions.isClosing?.()) return;
      try {
        await this.enqueueTask(listed.id, () =>
          runWithDeviceOrigin(false, () =>
            this.recoverTask(listed.id, tasks, ...args)
          )
        );
      } catch (error: unknown) {
        log.warn("Could not recover a task after a start", {
          taskId: listed.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (this.deps.sessions.isClosing?.()) return;
    await this.recoverRoomTurns(...args);
    if (this.deps.sessions.isClosing?.()) return;
    await this.recoverLeads(...args);
    if (this.deps.sessions.isClosing?.()) return;
    await this.armLeadChecks(...args);
    if (this.deps.sessions.isClosing?.()) return;
    await this.recoverWakes(...args);
    if (this.deps.sessions.isClosing?.()) return;
    await this.recoverNext(...args);
    if (this.deps.sessions.isClosing?.()) return;
    const listed = await this.deps.tasks.list({}, ...args);
    const agentIds = new Set<string>();
    for (const task of listed) {
      const open = task.status !== "done" && task.status !== "cancelled";
      if (open && task.agentProfileId) agentIds.add(task.agentProfileId);
      if (task.waiting?.on === "paused" && typeof task.waiting.who === "string") {
        agentIds.add(task.waiting.who);
      }
    }
    for (const agentId of agentIds) {
      if (this.deps.sessions.isClosing?.()) return;
      try {
        if (!(await this.heldByPause(agentId, ...args))) {
          await this.releaseUponResume(agentId, false, ...args);
        }
      } catch (error: unknown) {
        log.warn("Could not release what waited for an agent after a start", {
          agentId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (this.deps.sessions.isClosing?.()) return;
    await this.next(...args);
  }

  /**
   * @description Whether a conversation is watched for activity, putting a tool at work or done
   * @summary Called by a provider that runs its own tools (a CLI), which answers
   * a whole turn with no `tool/call` nor `tool/result`: each message and each
   * tool it reports counts as activity and arms the stall timer again. Nothing
   * happens for a conversation that is not watched.
   * @param {string} sessionId - the conversation of the run, review or lead turn.
   * @param {{ id: string; name: string; done?: true }} [tool] - the tool that began, or ended with `done`.
   * @returns {void}
   * @category Tasks
   */
  noteActivity(
    sessionId: string,
    tool?: { id: string; name: string; done?: true }
  ): void {
    const entry = this.activity.get(sessionId);
    if (!entry) return;
    const now = Date.now();
    if (tool && typeof tool.id === "string") {
      this.flushPendingNote(sessionId, entry);
      if (tool.done) entry.tools.delete(tool.id);
      else if (!entry.tools.has(tool.id)) {
        entry.tools.set(tool.id, {
          name: typeof tool.name === "string" ? tool.name : "",
          since: now,
        });
      }
    }
    entry.lastActivityAt = now;
    entry.toolArms = 0;
    entry.pieces = this.piecesOf(sessionId);
    this.armTimer(sessionId, entry);
  }

  /**
   * @description Keep a short note of the agent of a task in its thread
   * @summary The one place with the rules: the conversation is one of a task
   * `in_progress`, a text of 500 characters at most, and one each 2 minutes for
   * the task. It ends nothing, wakes nobody and gives no notice.
   * @param {string} sessionId - the conversation of the task.
   * @param {TaskNoteInput} input - what the agent did, what comes next and whether it changed its way.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskNoteResult>} whether the note was kept, and why not.
   * @category Tasks
   */
  async note(
    sessionId: string,
    input: TaskNoteInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskNoteResult> {
    await this.logCtx(args, "note", true);
    const id = String(sessionId ?? "");
    if (!id) {
      return { noted: false, why: "no task in progress in this conversation" };
    }
    const session = await this.sessionOf(id, ...args);
    if (!session?.taskId || session.orchestration) {
      const consults = await this.deps.tasks
        .list({ kinds: ["consult", "talk"] }, ...args)
        .catch(() => []);
      if (consults.some((task) => task.sessionId === id)) {
        throw new TaskTransitionError(
          "This is a question to an agent, not a card"
        );
      }
      return { noted: false, why: "no task in progress in this conversation" };
    }
    const taskId = String(session.taskId);
    return this.enqueueTask(taskId, async () => {
      const task = await this.deps.tasks
        .get(taskId, ...args)
        .catch(() => undefined);
      if (!task) {
        return { noted: false, why: "no task in progress in this conversation" };
      }
      this.assertCard(task);
      if (task.sessionId !== id || task.status !== "in_progress") {
        return { noted: false, why: "no task in progress in this conversation" };
      }
      if (await this.isReview(id, ...args).catch(() => false)) {
        return { noted: false, why: "no task in progress in this conversation" };
      }
      const did = typeof input?.did === "string" ? input.did.trim() : "";
      const next = typeof input?.next === "string" ? input.next.trim() : "";
      const changed =
        typeof input?.changed === "string" ? input.changed.trim() : "";
      if (!did) return { noted: false, why: "did is required" };
      if (did.length + next.length + changed.length > 500) {
        return { noted: false, why: "too long: 500 characters at most" };
      }
      const now = Date.now();
      const last =
        this.notes.get(task.id)?.at ?? this.activity.get(id)?.note?.at;
      if (last !== undefined && now - last < 120_000) {
        const seconds = Math.max(1, Math.ceil((now - last) / 1000));
        return {
          noted: false,
          why: `the last note is ${seconds} seconds old: one each 2 minutes`,
        };
      }
      const lines = [did];
      if (next) lines.push(`Next: ${next}`);
      if (changed) lines.push(`Changed: ${changed}`);
      const text = lines.join("\n");
      const author = task.agentProfileId ?? session.agentProfileId ?? "program";
      await this.deps.tasks.say(
        { taskId: task.id, kind: "note", author, text },
        ...args
      );
      const note = { text, at: now };
      this.notes.set(task.id, note);
      const entry = this.activity.get(id);
      if (entry && entry.taskId === task.id) entry.note = { ...note };
      this.announceTasks();
      return { noted: true };
    });
  }

  /**
   * @description The provider and model that really ran the last request of a conversation
   * @summary From memory, filled at each `request/header` of a conversation with
   * a `taskId` or an `orchestration`. On a miss it reads the log once and keeps
   * what it found, nothing included.
   * @param {string} sessionId - the conversation.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ provider: string; model: string } | undefined>} the provider and model, when known.
   * @category Tasks
   */
  async modelOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ provider: string; model: string } | undefined> {
    await this.logCtx(args, "modelOf", true);
    const id = String(sessionId ?? "");
    if (!id) return undefined;
    if (this.models.has(id)) return this.models.get(id);
    const history = await this.historyOf(id, ...args);
    const found = modelFromHistory(history);
    this.models.set(id, found);
    const entry = this.activity.get(id);
    if (entry && found) entry.model = { ...found };
    return found;
  }

  /**
   * @description When a task last moved and whether its turn is on a reserve model
   * @summary Read from the memory of the runs watched now, never stored.
   * @param {string} taskId - the task.
   * @returns {{ lastActivityAt?: number; reserve?: { provider: string; model: string }; activity?: TaskActivity; note?: { text: string; at: number }; model?: { provider: string; model: string } }} its last activity, reserve model, activity, note and model, when known.
   * @category Tasks
   */
  activityOf(taskId: string): {
    lastActivityAt?: number;
    reserve?: { provider: string; model: string };
    activity?: TaskActivity;
    note?: { text: string; at: number };
    model?: { provider: string; model: string };
  } {
    let lastActivityAt: number | undefined;
    let reserve: { provider: string; model: string } | undefined;
    let chosen: ActivityEntry | undefined;
    for (const entry of this.activity.values()) {
      if (entry.taskId !== taskId) continue;
      if (lastActivityAt === undefined || entry.lastActivityAt > lastActivityAt) {
        lastActivityAt = entry.lastActivityAt;
        reserve = entry.reserve ? { ...entry.reserve } : undefined;
        chosen = entry;
      } else if (
        entry.lastActivityAt === lastActivityAt &&
        !reserve &&
        entry.reserve
      ) {
        reserve = { ...entry.reserve };
      }
    }
    const note = chosen?.note ?? this.notes.get(taskId);
    let activity: TaskActivity | undefined;
    if (chosen) {
      const now = Date.now();
      const minutes = this.checkMinutes();
      activity = activityState({
        now,
        lastActivityAt: chosen.lastActivityAt,
        silentAfterMs: minutes > 0 ? minutes * 60_000 : Number.POSITIVE_INFINITY,
        tools: [...chosen.tools.values()].map((tool) => ({
          name: tool.name,
          since: tool.since,
        })),
      });
    }
    const model = chosen?.model;
    return {
      ...(lastActivityAt !== undefined ? { lastActivityAt } : {}),
      ...(reserve ? { reserve } : {}),
      ...(activity ? { activity } : {}),
      ...(note ? { note: { ...note } } : {}),
      ...(model ? { model: { ...model } } : {}),
    };
  }

  /** The minutes of the stall setting, or 0 when the timer is off. */
  private stallMinutes(): number {
    const value = Number(this.flowSettings.stallMinutes);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  /** The minutes of the check setting, or 0 when the timer is off. */
  private checkMinutes(): number {
    const value = Number(this.flowSettings.checkMinutes);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  /** Tells the listeners of the task store that the view changed, writing nothing. */
  private announceTasks(): void {
    if (this.announcing) return;
    this.announcing = true;
    try {
      this.deps.tasks.announce?.();
    } catch {
      // A listener that throws never breaks the flow.
    } finally {
      this.announcing = false;
    }
  }

  /** Arms the one check timer of all the running tasks, or clears it. */
  private armCheckTimer(reset = false): void {
    if (this.checkTimer) {
      if (!reset) return;
      clearTimeout(this.checkTimer);
      this.checkTimer = undefined;
    }
    if (this.followStopped) return;
    const minutes = this.checkMinutes();
    if (!(minutes > 0) || this.activity.size === 0) return;
    const timer = setTimeout(() => {
      if (this.checkTimer === timer) this.checkTimer = undefined;
      this.follow(
        runWithDeviceOrigin(false, () => this.runActivityCheck(...this.flowArgs))
      );
    }, minutes * 60_000);
    timer.unref?.();
    this.checkTimer = timer;
  }

  /** The one check of the running tasks: reads memory only and announces what changed. */
  private async runActivityCheck(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    void args;
    if (this.followStopped) return;
    if (this.activity.size === 0) {
      this.checkTimer = undefined;
      return;
    }
    const now = Date.now();
    const minutes = this.checkMinutes();
    const silentAfterMs = minutes > 0 ? minutes * 60_000 : Number.POSITIVE_INFINITY;
    let changed = false;
    for (const [sessionId, entry] of this.activity) {
      const pieces = this.piecesOf(sessionId);
      if (pieces !== entry.pieces) {
        entry.pieces = pieces;
        entry.lastActivityAt = now;
        entry.toolArms = 0;
        this.armTimer(sessionId, entry);
      }
      const activity = activityState({
        now,
        lastActivityAt: entry.lastActivityAt,
        silentAfterMs,
        tools: [...entry.tools.values()].map((tool) => ({
          name: tool.name,
          since: tool.since,
        })),
      });
      const age = Math.max(0, Math.floor((now - activity.since) / 60_000));
      const shown = `${activity.state}|${activity.since}|${activity.tool ?? ""}|${age}`;
      if (shown !== entry.shown) {
        entry.shown = shown;
        changed = true;
      }
    }
    if (changed) this.announceTasks();
    if (this.activity.size > 0) this.armCheckTimer();
  }

  /** Reads the style of the provider and the last note of the task into a new entry, once. */
  private async hydrateEntry(
    sessionId: string,
    taskId: string,
    entry: ActivityEntry,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const known = this.notes.get(taskId);
    if (known) {
      if (this.activity.get(sessionId) === entry) entry.note = { ...known };
    } else {
      const thread = await this.threadOf(taskId, ...args);
      const row = [...thread].reverse().find((item) => item.kind === "note");
      if (row) {
        const note = { text: row.text, at: row.createdAt };
        this.notes.set(taskId, note);
        if (this.activity.get(sessionId) === entry) entry.note = { ...note };
      }
    }
    if (entry.ownTools === undefined) {
      const session = await this.sessionOf(sessionId, ...args).catch(
        () => undefined
      );
      entry.ownTools = coreProviderOwnTools(session?.provider);
    }
  }

  /** Reads one text piece of a streamed turn for the NOTE line of an own-tools provider. */
  private onStreamChunk(
    sessionId: string,
    chunk?: { type?: string; text?: string }
  ): void {
    const entry = this.activity.get(sessionId);
    if (!entry || !chunk || typeof chunk.type !== "string") return;
    if (chunk.type === "reasoning-delta") {
      this.flushPendingNote(sessionId, entry);
      return;
    }
    if (chunk.type !== "text-delta" || typeof chunk.text !== "string") return;
    if (!entry.ownTools || entry.lead) return;
    if (entry.runId && this.reviews.has(entry.runId)) return;
    entry.line = (entry.line ?? "") + chunk.text;
    let index: number;
    while ((index = entry.line.indexOf("\n")) >= 0) {
      const raw = entry.line.slice(0, index);
      entry.line = entry.line.slice(index + 1);
      const line = raw.trim();
      if (!line.startsWith("NOTE:")) continue;
      const text = line.slice("NOTE:".length).trim();
      if (text.length > 0) entry.pendingNote = text;
    }
  }

  /** Keeps a NOTE line that a non-text thing followed in the same turn. */
  private flushPendingNote(sessionId: string, entry: ActivityEntry): void {
    const text = entry.pendingNote;
    if (!text) return;
    entry.pendingNote = undefined;
    if (entry.lead) return;
    this.follow(
      runWithDeviceOrigin(false, async () => {
        try {
          await this.note(sessionId, { did: text }, ...this.flowArgs);
        } catch {
          // A note that cannot be kept never breaks the turn.
        }
      })
    );
  }

  /** Records the model of a `request/header` of a task or orchestration conversation. */
  private async onRequestHeader(
    sessionId: string,
    payload: Record<string, any>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const header = payload?.header as
      | { provider?: unknown; model?: unknown }
      | undefined;
    if (
      typeof header?.provider !== "string" ||
      typeof header?.model !== "string"
    ) {
      return;
    }
    const model = { provider: header.provider, model: header.model };
    const entry = this.activity.get(sessionId);
    if (entry) entry.model = { ...model };
    let qualifies = Boolean(entry);
    if (!qualifies && !this.plainHeaders.has(sessionId)) {
      const session = await this.sessionOf(sessionId, ...args).catch(
        () => undefined
      );
      qualifies = Boolean(session?.taskId || session?.orchestration);
      if (!qualifies) {
        if (this.plainHeaders.size >= 256) {
          const oldest = this.plainHeaders.values().next().value;
          if (oldest !== undefined) this.plainHeaders.delete(oldest);
        }
        this.plainHeaders.add(sessionId);
      }
    }
    if (!qualifies) return;
    this.plainHeaders.delete(sessionId);
    const previous = this.models.get(sessionId);
    const changed =
      !previous ||
      previous.provider !== model.provider ||
      previous.model !== model.model;
    this.models.set(sessionId, model);
    if (changed) this.announceTasks();
  }

  /** The minutes of the check of the lead of a team, or 0 when it is off. */
  private leadCheckMinutesOf(rules: TeamRules | undefined): number {
    const value = Number(rules?.leadCheckMinutes);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  /** Arms the check of each lead whose open main task has a subtask in progress. */
  private async armLeadChecks(...args: MaybeContextualArg<any>): Promise<void> {
    if (this.followStopped) return;
    let tasks: TaskView[];
    try {
      tasks = await this.deps.tasks.list({}, ...args);
    } catch {
      return;
    }
    for (const main of tasks) {
      if (main.parentId || !main.sessionId) continue;
      if (main.status !== "in_progress") continue;
      if (this.leadChecks.has(main.sessionId)) continue;
      const below = descendantsOf(tasks, main.id);
      if (!below.some((task) => task.status === "in_progress")) continue;
      const rules = await this.rulesFor(main, ...args).catch(() => undefined);
      const minutes = this.leadCheckMinutesOf(rules);
      if (!minutes) continue;
      if (!(await this.isLeadMain(main, ...args))) continue;
      this.armLeadCheckTimer(main.sessionId, main.id, minutes);
    }
  }

  /** Arms the one check timer of a lead conversation. */
  private armLeadCheckTimer(
    leadSession: string,
    mainId: string,
    minutes: number
  ): void {
    const existing = this.leadChecks.get(leadSession);
    if (existing) clearTimeout(existing.timer);
    if (this.followStopped || !(minutes > 0)) {
      this.leadChecks.delete(leadSession);
      return;
    }
    const timer = setTimeout(() => {
      if (this.leadChecks.get(leadSession)?.timer === timer) {
        this.leadChecks.delete(leadSession);
      }
      this.follow(
        runWithDeviceOrigin(false, () =>
          this.runLeadCheck(leadSession, mainId, ...this.flowArgs)
        )
      );
    }, minutes * 60_000);
    timer.unref?.();
    this.leadChecks.set(leadSession, { timer, taskId: mainId });
  }

  /** The check of one lead fired: deliver what is new, or arm again, or stop. */
  private async runLeadCheck(
    leadSession: string,
    mainId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.followStopped) return;
    let tasks: TaskView[];
    try {
      tasks = await this.deps.tasks.list({}, ...args);
    } catch {
      return;
    }
    const main = tasks.find((task) => task.id === mainId);
    if (!main || main.status === "done" || main.status === "cancelled") return;
    const rules = await this.rulesFor(main, ...args).catch(() => undefined);
    const minutes = this.leadCheckMinutesOf(rules);
    if (!minutes) return;
    const below = descendantsOf(tasks, main.id);
    const open = below.filter(
      (task) => task.status !== "done" && task.status !== "cancelled"
    );
    if (open.length === 0) return;
    const due =
      main.notice === "due" || below.some((task) => task.notice === "due");
    if (this.deps.sessions.isTurnRunning?.(leadSession) || due) {
      this.armLeadCheckTimer(leadSession, mainId, minutes);
      return;
    }
    const toldAt = main.notesToldAt ?? 0;
    const fresh: Array<{
      task: TaskView;
      note: { text: string; at: number };
    }> = [];
    for (const task of below) {
      const note = this.notes.get(task.id);
      if (note && note.at > toldAt) fresh.push({ task, note });
    }
    fresh.sort((left, right) => left.note.at - right.note.at);
    if (fresh.length === 0) {
      this.armLeadCheckTimer(leadSession, mainId, minutes);
      return;
    }
    await this.deliverLeadCheck(leadSession, mainId, fresh, ...args);
    this.armLeadCheckTimer(leadSession, mainId, minutes);
  }

  /** Stores the notice of the check of a lead in the queue of the wake of its conversation. */
  private async deliverLeadCheck(
    leadSession: string,
    mainId: string,
    fresh: ReadonlyArray<{ task: TaskView; note: { text: string; at: number } }>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const newestAt = fresh[fresh.length - 1].note.at;
    const id = leadCheckMessageId(mainId, newestAt);
    await this.serial(this.wakeQueues, leadSession, () =>
      runWithDeviceOrigin(false, async () => {
        if (this.deps.sessions.isTurnRunning?.(leadSession)) return;
        const history = await this.historyOf(leadSession, ...args);
        const already = history.some(
          (event) =>
            event.type === "user/message" && event.payload?.id === id
        );
        if (!already) {
          const text = leadCheckText(
            fresh.map((entry) => ({
              id: entry.task.id,
              title: entry.task.title,
              text: entry.note.text,
              at: entry.note.at,
            })),
            Date.now()
          );
          const lead = await this.sessionOf(leadSession, ...args);
          const held = await this.heldByPause(lead?.agentProfileId, ...args);
          if (held) {
            const main = await this.deps.tasks
              .get(mainId, ...args)
              .catch(() => undefined);
            if (main) {
              await this.keepForPause(
                main,
                text,
                id,
                held,
                lead!.agentProfileId!,
                ...args
              );
            }
            return;
          }
          await startLeadTurn(
            this.deps,
            leadSession,
            text,
            id,
            { kind: "task", taskId: mainId },
            {
              inputGuard: async () => {
                const current = await this.deps.tasks
                  .get(mainId, ...args)
                  .catch(() => undefined);
                return current?.status === "in_progress";
              },
              onCommitted: () =>
                this.settleNotesTold(mainId, newestAt, ...args),
            },
            ...args
          );
          return;
        }
        await this.settleNotesTold(mainId, newestAt, ...args);
      })
    );
  }

  /** Records the time of the newest note told to the lead, on the main task. */
  private async settleNotesTold(
    mainId: string,
    at: number,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.deps.tasks.settle(mainId, { notesToldAt: at }, ...args);
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /** Pieces of text written so far by the running step of a conversation. */
  private piecesOf(sessionId: string): number {
    try {
      const partial = this.deps.agents?.partialText?.(sessionId);
      return typeof partial?.pieces === "number" ? partial.pieces : 0;
    } catch {
      return 0;
    }
  }

  /** Watches one run of a task from now until its end. */
  private trackRun(
    sessionId: string | undefined,
    taskId: string,
    runId: string | undefined
  ): void {
    if (!sessionId || !runId) return;
    const previous = this.activity.get(sessionId);
    if (previous?.timer) clearTimeout(previous.timer);
    const entry: ActivityEntry = {
      taskId,
      lastActivityAt: Date.now(),
      pieces: this.piecesOf(sessionId),
      timer: undefined,
      tools: new Map(),
      toolArms: 0,
      lead: false,
      runId,
    };
    this.activity.set(sessionId, entry);
    this.armTimer(sessionId, entry);
    this.armCheckTimer();
    this.follow(
      runWithDeviceOrigin(false, () =>
        this.hydrateEntry(sessionId, taskId, entry, ...this.flowArgs)
      ).catch(() => undefined)
    );
  }

  /** Watches a turn of a lead conversation with an open main task. */
  private async watchLeadTurn(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.activity.has(sessionId)) return;
    const session = await this.sessionOf(sessionId, ...args);
    if (!session?.orchestration) return;
    const tasks = await this.deps.tasks.list({}, ...args);
    const main = tasks.find(
      (task) =>
        !task.parentId &&
        task.sessionId === sessionId &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    if (!main || this.activity.has(sessionId)) return;
    const entry: ActivityEntry = {
      taskId: main.id,
      lastActivityAt: Date.now(),
      pieces: this.piecesOf(sessionId),
      timer: undefined,
      tools: new Map(),
      toolArms: 0,
      lead: true,
    };
    this.activity.set(sessionId, entry);
    this.armTimer(sessionId, entry);
    this.armCheckTimer();
  }

  /** Stops watching a conversation and clears its timer. */
  private endActivity(sessionId: string): void {
    const entry = this.activity.get(sessionId);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    this.activity.delete(sessionId);
    if (this.activity.size === 0 && this.checkTimer) {
      clearTimeout(this.checkTimer);
      this.checkTimer = undefined;
    }
  }

  /** Clears every activity timer and the stall timers. */
  private clearActivity(): void {
    for (const entry of this.activity.values()) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    this.activity.clear();
    if (this.checkTimer) {
      clearTimeout(this.checkTimer);
      this.checkTimer = undefined;
    }
    for (const check of this.leadChecks.values()) clearTimeout(check.timer);
    this.leadChecks.clear();
    for (const timer of this.stalledEndTimers.values()) clearTimeout(timer);
    this.stalledEndTimers.clear();
  }

  /** Clears the one-minute timer that blocks a task whose stopped run did not end. */
  private clearStalledTimer(runId: string): void {
    const timer = this.stalledEndTimers.get(runId);
    if (!timer) return;
    clearTimeout(timer);
    this.stalledEndTimers.delete(runId);
  }

  /** Arms the stall timer of one conversation again. */
  private armTimer(sessionId: string, entry: ActivityEntry): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
    const minutes = this.stallMinutes();
    if (!(minutes > 0)) return;
    const timer = setTimeout(() => {
      entry.timer = undefined;
      this.follow(
        runWithDeviceOrigin(false, () =>
          this.checkStall(sessionId, ...this.flowArgs)
        )
      );
    }, minutes * 60_000);
    timer.unref?.();
    entry.timer = timer;
  }

  /** Handles one session event of a watched conversation as activity. */
  private onActivityEvent(
    sessionId: string,
    type: string | undefined,
    payload: Record<string, any>
  ): void {
    const entry = this.activity.get(sessionId);
    if (!entry) return;
    if (type === "turn/start") {
      entry.reserve = undefined;
      entry.tools.clear();
      entry.line = undefined;
      entry.pendingNote = undefined;
    } else if (type === "request/header") {
      const header = payload?.header as
        | { provider?: unknown; model?: unknown }
        | undefined;
      if (
        typeof header?.provider === "string" &&
        typeof header?.model === "string"
      ) {
        entry.model = { provider: header.provider, model: header.model };
        entry.ownTools = coreProviderOwnTools(header.provider);
      }
    } else if (type === LLM_FALLBACK_EVENT_TYPE) {
      const to = payload?.to as
        | { provider?: unknown; model?: unknown }
        | undefined;
      if (
        typeof to?.provider === "string" &&
        typeof to?.model === "string"
      ) {
        entry.reserve = { provider: to.provider, model: to.model };
      }
    } else if (type === "tool/call") {
      const call = payload?.call as
        | { id?: unknown; name?: unknown }
        | undefined;
      if (typeof call?.id === "string") {
        entry.tools.set(call.id, {
          name: typeof call.name === "string" ? call.name : "",
          since: Date.now(),
        });
      }
    } else if (type === "tool/result") {
      const id =
        (payload?.call as { id?: unknown } | undefined)?.id ??
        (payload?.result as { callId?: unknown } | undefined)?.callId;
      if (typeof id === "string") entry.tools.delete(id);
    }
    if (entry.lead && type === "turn/end") {
      const taskId = entry.taskId;
      this.endActivity(sessionId);
      this.follow(
        runWithDeviceOrigin(false, async () => {
          const task = await this.deps.tasks
            .get(taskId, ...this.flowArgs)
            .catch(() => undefined);
          if (!task || task.status !== "in_progress" || !task.holder) return;
          if (!this.givenHolders.has(task.holder)) return;
          await this.freeHolder(task, ...this.flowArgs);
          await this.resumeFolderApprovals(taskId, ...this.flowArgs);
        })
      );
      return;
    }
    entry.lastActivityAt = Date.now();
    entry.toolArms = 0;
    entry.pieces = this.piecesOf(sessionId);
    this.armTimer(sessionId, entry);
  }

  /** The stall timer of one conversation fired. */
  private async checkStall(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const entry = this.activity.get(sessionId);
    if (!entry) return;
    const pieces = this.piecesOf(sessionId);
    if (pieces !== entry.pieces) {
      entry.pieces = pieces;
      entry.lastActivityAt = Date.now();
      entry.toolArms = 0;
      this.armTimer(sessionId, entry);
      return;
    }
    const answerable = this.deps.interactions?.answerable?.(sessionId) ?? [];
    if (answerable.length > 0) {
      entry.toolArms = 0;
      this.armTimer(sessionId, entry);
      return;
    }
    if (entry.tools.size > 0 && entry.toolArms < 3) {
      entry.toolArms += 1;
      this.armTimer(sessionId, entry);
      return;
    }
    await this.stall(sessionId, entry, ...args);
  }

  /** Stops a watch with no activity and arranges what follows. */
  private async stall(
    sessionId: string,
    entry: ActivityEntry,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const minutes = this.stallMinutes();
    if (entry.lead) {
      this.endActivity(sessionId);
      this.deps.sessions.cancelRunningTurns?.(sessionId, "no activity");
      await this.serial(this.wakeQueues, sessionId, () =>
        runWithDeviceOrigin(false, () =>
          this.continueLeadAfterStall(sessionId, minutes, ...args)
        )
      );
      return;
    }
    const runId = entry.runId;
    if (!runId) {
      this.endActivity(sessionId);
      return;
    }
    this.stalled.set(runId, { minutes, taskId: entry.taskId });
    this.endActivity(sessionId);
    try {
      await this.deps.runs.cancel(runId, "no activity", ...args);
    } catch (error: unknown) {
      this.stalled.delete(runId);
      const { log } = (await this.logCtx(args, "stall", true)).for(this.stall);
      log.warn("Could not stop a run with no activity", {
        runId,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    if (!this.stalled.has(runId)) return;
    const timer = setTimeout(() => {
      this.stalledEndTimers.delete(runId);
      this.follow(
        runWithDeviceOrigin(false, () =>
          this.blockStalledRun(runId, ...this.flowArgs)
        )
      );
    }, 60_000);
    timer.unref?.();
    this.stalledEndTimers.set(runId, timer);
  }

  /** Blocks a task whose run stopped for no activity did not end after one minute. */
  private async blockStalledRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const stalled = this.stalled.get(runId);
    if (!stalled) return;
    this.stalled.delete(runId);
    const task = await this.deps.tasks
      .get(stalled.taskId, ...args)
      .catch(() => undefined);
    if (!task || task.status === "done" || task.status === "cancelled") return;
    try {
      await this.park(
        task.id,
        {
          status: "blocked",
          holder: null,
          waiting: {
            on: "person",
            who: "person",
            why: "The run did not stop",
          },
        },
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /** Lets a lead whose turn stalled go on once, and the second time waits for the person. */
  private async continueLeadAfterStall(
    sessionId: string,
    minutes: number,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const tasks = await this.deps.tasks.list({}, ...args);
    const main = tasks.find(
      (task) =>
        !task.parentId &&
        task.sessionId === sessionId &&
        task.status !== "done" &&
        task.status !== "cancelled"
    );
    if (!main) return;
    const history = await this.historyOf(sessionId, ...args);
    const last = lastTurnStart(history);
    const events = history.slice(last ? last.index + 1 : history.length);
    const cut = await this.cutInfo(main, sessionId, history, events, ...args);
    if (cut.twice) {
      await this.blockLead(
        main,
        `The lead did not answer for ${minutes} minutes`,
        ...args
      );
      return;
    }
    const stalledSession = await this.sessionOf(sessionId, ...args);
    const stalledHeld = await this.heldByPause(
      stalledSession?.agentProfileId,
      ...args
    );
    if (stalledHeld) {
      await this.keepForPause(
        main,
        cut.text,
        cut.id,
        stalledHeld,
        stalledSession!.agentProfileId!,
        ...args
      );
      return;
    }
    const outcome = await startLeadTurn(
      this.deps,
      sessionId,
      cut.text,
      cut.id,
      { kind: "task", taskId: main.id },
      {
        inputGuard: async () => {
          const current = await this.deps.tasks
            .get(main.id, ...args)
            .catch(() => undefined);
          return Boolean(
            current &&
              current.status !== "done" &&
              current.status !== "cancelled"
          );
        },
      },
      ...args
    );
    if (outcome.status === "failed") {
      const reason =
        outcome.error instanceof Error
          ? outcome.error.message
          : String(outcome.error);
      await this.blockLead(
        main,
        `The lead could not start: ${reason}`,
        ...args
      );
    }
  }

  /** Reads the thread of a task, empty when none. */
  private async threadOf(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView[]> {
    return this.deps.tasks.wholeThread(taskId, ...args).catch(() => []);
  }

  /** Frees the holder of a task, if any. */
  private async freeHolder(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!task.holder) return;
    try {
      await this.deps.tasks.settle(task.id, { holder: null }, ...args);
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /** Whether a task is at work now: held, with an active run, or a lead with a running turn. */
  private async taskWorking(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (task.holder) return true;
    if (task.runId && (await this.runActive(task, ...args))) return true;
    if (
      !task.runId &&
      task.sessionId &&
      (await this.isLeadMain(task, ...args)) &&
      this.deps.sessions.isTurnRunning?.(task.sessionId)
    ) {
      return true;
    }
    return false;
  }

  /** Whether a run was cut by a server stop: interrupted, or cancelled with no end in its log. */
  private runWasCut(
    view: AgenticRunView,
    history: readonly SessionEvent[]
  ): boolean {
    if (view.status === "interrupted") return true;
    if (view.status !== "cancelled") return false;
    const events = eventsAfterLastRunStart(history);
    return !events.some(
      (event) =>
        event.type === "turn/end" || event.type === AGENTIC_CANCEL_EVENT
    );
  }

  /** Whether the last turn of a conversation began and never ended. */
  private turnWasCut(history: readonly SessionEvent[]): boolean {
    const last = lastTurnStart(history);
    if (!last) return false;
    return !history
      .slice(last.index + 1)
      .some((event) => event.type === "turn/end");
  }

  /**
   * The id, text and row of one cut of a conversation: the last `turn/start`
   * fixes the end; what the agent never received goes before the cut sentence.
   */
  private async cutInfo(
    task: TaskView | undefined,
    conversationId: string,
    history: readonly SessionEvent[],
    events: readonly SessionEvent[],
    ...args: MaybeContextualArg<any>
  ): Promise<{
    id: string;
    rowId: string;
    seq: number;
    twice: boolean;
    text: string;
  }> {
    const last = lastTurnStart(history);
    const seq = last?.seq ?? 0;
    const twice = Boolean(last?.inputId?.startsWith("task-cut-"));
    let prefix: string | undefined;
    if (!events.some((event) => event.type === "user/message")) {
      const anyUser = history.some((event) => event.type === "user/message");
      if (!anyUser && task) {
        try {
          prefix = await this.promptOf(task, ...args);
        } catch {
          prefix = undefined;
        }
      } else if (task) {
        const thread = await this.threadOf(task.id, ...args);
        const lastReport = thread.map((row) => row.kind).lastIndexOf("report");
        const rows = thread
          .slice(lastReport + 1)
          .filter(
            (row) =>
              row.kind === "verdict" ||
              (row.kind === "check" && row.facts?.result !== "pass") ||
              row.kind === "answer"
          );
        const joined = rows.map((row) => row.text).join("\n\n");
        prefix = joined || undefined;
      }
    }
    return {
      id: cutMessageId(conversationId, seq),
      rowId: cutRowId(conversationId, seq),
      seq,
      twice,
      text: cutText(prefix),
    };
  }

  /** Applies the state of a workflow run to the task that holds it, when it is still its run and held. */
  private async onWorkflowRunState(
    taskId: string,
    view: WorkflowRunView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const task = await this.deps.tasks
      .get(taskId, ...args)
      .catch(() => undefined);
    if (
      !task ||
      task.status === "done" ||
      task.status === "cancelled" ||
      task.runId !== view.id ||
      !task.holder
    ) {
      return;
    }
    await this.applyWorkflowState(task, view, ...args);
  }

  /** The table of states of a workflow run, each in one settle. */
  private async applyWorkflowState(
    task: TaskView,
    view: WorkflowRunView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      if (view.status === "pending" || view.status === "running") {
        await this.deps.tasks.settle(
          task.id,
          { status: "in_progress", waiting: null },
          ...args
        );
        return;
      }
      if (view.status === "awaiting_human") {
        await this.park(
          task.id,
          {
            status: "in_review",
            waiting: {
              on: "person",
              who: "person",
              why: `The workflow waits at "${view.pendingNodeIds?.[0] ?? view.pendingNodeId ?? "a block"}"`,
            },
          },
          ...args
        );
        return;
      }
      if (view.status === "paused") {
        await this.park(
          task.id,
          {
            status: "in_review",
            waiting: {
              on: "person",
              who: "person",
              why: "The workflow is paused",
            },
          },
          ...args
        );
        return;
      }
      if (view.status === "succeeded") {
        const text = view.output?.trim()
          ? view.output
          : "The workflow ended with no output.";
        await this.deps.tasks.say(
          {
            id: `report-${view.id}`,
            taskId: task.id,
            kind: "report",
            author: "program",
            text,
          },
          ...args
        );
        await this.park(
          task.id,
          {
            status: "in_review",
            holder: null,
            attempts: 0,
            waiting: {
              on: "person",
              who: "person",
              why: "Ready for approval",
            },
          },
          ...args
        );
        return;
      }
      if (view.status === "failed" || view.status === "blocked") {
        await this.park(
          task.id,
          {
            status: "blocked",
            holder: null,
            waiting: {
              on: "external",
              who: "person",
              why: view.error?.trim() ? view.error : "The workflow failed",
            },
          },
          ...args
        );
        return;
      }
      if (view.status === "cancelled") {
        if (this.cancelledByFlow.has(view.id)) return;
        await this.park(
          task.id,
          {
            status: "blocked",
            holder: null,
            waiting: {
              on: "person",
              who: "person",
              why: "The workflow was cancelled",
            },
          },
          ...args
        );
      }
    } catch (error: unknown) {
      if (!(error instanceof TaskTransitionError)) throw error;
    }
  }

  /** The first rule that fits one open task after a start. */
  private async recoverTask(
    taskId: string,
    all: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.status === "done" || task.status === "cancelled") return;
    if (task.kind === "consult") {
      if (task.status !== "in_progress") return;
      const active = task.sessionId
        ? Boolean(this.deps.consults?.isActive(task.sessionId))
        : false;
      if (!active) {
        await this.consultEnded(
          task.id,
          {
            kind: "spawn",
            ok: false,
            error: "The server stopped while the agent worked",
          },
          ...args
        );
      }
      return;
    }
    if (task.holder && this.givenHolders.has(task.holder)) return;
    if (task.runId && (await this.runActive(task, ...args))) return;
    if (
      task.holder &&
      task.holder !== task.runId &&
      (await this.runActive({ runId: task.holder }, ...args))
    ) {
      return;
    }
    if (
      !task.runId &&
      task.sessionId &&
      this.deps.sessions.isTurnRunning?.(task.sessionId)
    ) {
      return;
    }
    // Rule 0: stopped by a person or an agent, a team that is gone, or a cap.
    if (task.waiting?.on === "budget") {
      await this.freeHolder(task, ...args);
      return;
    }
    if (task.stoppedBy === "person") {
      await this.freeHolder(task, ...args);
      return;
    }
    if (task.stoppedBy === "agent") {
      await this.freeHolder(task, ...args);
      const waiting = await this.waitingMessages(task, ...args);
      if (waiting.length > 0) {
        const last = waiting[waiting.length - 1];
        await this.tellNow(
          task.id,
          waiting.map((row) => row.text).join("\n\n"),
          `task-message-${last.id}`,
          { by: task.waiting?.who ?? "agent" },
          ...args
        );
      }
      return;
    }
    let rules: TeamRules | undefined;
    if (task.teamId && this.deps.hierarchies) {
      rules = await this.rulesFor(task, ...args);
      if (!rules) {
        await this.lostTeam(task.id, ...args);
        return;
      }
    }
    // Rule 1: the task above it was cancelled.
    if (task.parentId) {
      const parent =
        all.find((entry) => entry.id === task.parentId) ??
        (await this.deps.tasks
          .get(task.parentId, ...args)
          .catch(() => undefined));
      if (parent?.status === "cancelled") {
        await this.cancelNow(
          task.id,
          { by: "program", reason: "The task above was cancelled" },
          { silent: true },
          ...args
        );
        return;
      }
    }
    // Rule 2: a workflow run, or a run of before slice 3.
    if (task.workflowId) {
      const workflows = this.deps.workflows;
      if (!workflows) return;
      if (task.runId && workflows.isActive(task.runId)) return;
      if (!task.runId) {
        if (!task.holder) return;
        await this.freeHolder(task, ...args);
        try {
          await this.startWorkflowNow(
            task.id,
            { by: "program", workflowId: task.workflowId },
            undefined,
            ...args
          );
        } catch (error: unknown) {
          const { log } = (await this.logCtx(args, "recoverTask", true)).for(
            this.recoverTask
          );
          log?.warn(
            `the workflow of task ${task.id} could not start: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
        }
        return;
      }
      let view: WorkflowRunView | undefined;
      try {
        view = await workflows.getRun(task.runId, ...args);
      } catch {
        view = undefined;
      }
      if (!view) {
        try {
          await this.park(
            task.id,
            {
              status: "blocked",
              runId: null,
              holder: null,
              waiting: {
                on: "person",
                who: "person",
                why: "The run of this workflow is gone",
              },
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        return;
      }
      if (view.status === "running" || view.status === "pending") {
        try {
          await workflows.cancelRun(task.runId, "The server stopped", ...args);
          await this.park(
            task.id,
            {
              status: "blocked",
              holder: null,
              waiting: {
                on: "person",
                who: "person",
                why: "The server stopped while the workflow ran. Try again starts it from the first block.",
              },
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        return;
      }
      if (task.holder) await this.applyWorkflowState(task, view, ...args);
      return;
    }
    let view: AgenticRunView | undefined;
    if (task.runId) {
      try {
        view = await this.deps.runs.get(task.runId, ...args);
      } catch {
        view = undefined;
      }
      if (view && !view.taskId) return;
    }
    // Rule 3: the conversation of the run is gone.
    if (task.runId && typeof this.deps.sessions.getSession === "function") {
      const conversation = await this.sessionOf(task.runId, ...args);
      if (!conversation) {
        try {
          await this.park(
            task.id,
            {
              status: "blocked",
              runId: null,
              sessionId: null,
              holder: null,
              waiting: {
                on: "person",
                who: "person",
                why: "The conversation of this task is gone",
              },
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        return;
      }
    }
    const thread = await this.threadOf(task.id, ...args);
    const lastReport = thread.map((row) => row.kind).lastIndexOf("report");
    // Rule 3B: the task was sending commits to its pull request.
    if (
      task.pullRequest &&
      task.status === "in_review" &&
      task.waiting?.on === "external" &&
      task.waiting?.who === "program"
    ) {
      if (task.holder) {
        if (this.givenHolders.has(task.holder)) return;
        await this.freeHolder(task, ...args);
      }
      const fresh = await this.deps.tasks.get(task.id, ...args);
      await this.checkAndSend(fresh, undefined, "recovered", ...args);
      return;
    }
    // Rule 4: the merge was cut, or refused before the stop.
    if (task.status === "in_review") {
      let mergeIndex = -1;
      for (let index = thread.length - 1; index >= 0; index -= 1) {
        const row = thread[index];
        if (row.kind === "status" && row.facts?.step === "merge") {
          mergeIndex = index;
          break;
        }
      }
      if (mergeIndex > lastReport) {
        const row = thread[mergeIndex];
        const delivery = this.activeDelivery;
        const worktree = task.worktree;
        let mergeRowAfter = false;
        for (let index = mergeIndex + 1; index < thread.length; index += 1) {
          const entry = thread[index];
          if (
            entry.kind === "merge" &&
            entry.facts?.bringIn === undefined &&
            entry.facts?.url === undefined
          ) {
            mergeRowAfter = true;
            break;
          }
        }
        let merged = false;
        if (delivery && worktree) {
          let folderGone: boolean;
          try {
            folderGone = !(await delivery.present(worktree));
          } catch {
            folderGone = true;
          }
          if (folderGone) {
            if (!mergeRowAfter) {
              try {
                await this.park(
                  task.id,
                  {
                    holder: null,
                    waiting: {
                      on: "person",
                      who: "person",
                      why: "The folder of this task is gone: check whether its branch was merged",
                    },
                  },
                  ...args
                );
              } catch (error: unknown) {
                if (!(error instanceof TaskTransitionError)) throw error;
              }
              return;
            }
            merged = true;
          } else {
            try {
              merged = await delivery.merged(worktree);
            } catch (error: unknown) {
              const { log } = (await this.logCtx(args, "recoverTask", true)).for(
                this.recoverTask
              );
              log?.warn(
                `merged could not be read for task ${task.id}: ${
                  error instanceof Error ? error.message : String(error)
                }`
              );
              merged = false;
            }
          }
        }
        if (merged) {
          await this.finishMergedBranch(task, row, ...args);
          return;
        }
        if (row.facts?.by === "person") {
          await this.freeHolder(task, ...args);
          return;
        }
        await this.approveNow(task.id, { by: "program" }, ...args);
        return;
      }
    }
    // Rule 5: an open question that waits.
    if (task.status === "in_review" && task.waiting?.messageId) {
      const row = thread.find((entry) => entry.id === task.waiting!.messageId);
      if (
        row &&
        row.kind === "question" &&
        row.question &&
        row.question.answer === undefined
      ) {
        await this.freeHolder(task, ...args);
        await this.armFollow(...args);
        const to = row.question.to;
        if (to && to !== "person" && to !== "program") {
          await this.recoverQuestion(task, row, all, rules, ...args);
        }
        return;
      }
    }
    // Rule 6: an answer that was stored and not told.
    const answers = thread.filter((row) => row.kind === "answer");
    if (answers.length > 0) {
      const answer = answers[answers.length - 1];
      const conversation = task.sessionId ?? task.runId;
      if (conversation) {
        const history = await this.historyOf(conversation, ...args);
        const stored = history.some(
          (event) =>
            event.type === "user/message" &&
            event.payload?.id === `task-message-${answer.id}`
        );
        if (!stored) {
          const question = answer.facts?.question
            ? thread.find((row) => row.id === answer.facts!.question)
            : undefined;
          await this.freeHolder(task, ...args);
          const value = question?.question?.answer ?? answer.text;
          const leadMain =
            !task.runId && task.sessionId
              ? await this.isLeadMain(task, ...args)
              : false;
          await this.tellNow(
            task.id,
            `Answer to your question "${question?.text ?? ""}": ${value}`,
            `task-message-${answer.id}`,
            {
              status: "in_progress",
              by: answer.author,
              ...(leadMain ? { plain: true as const } : {}),
            },
            ...args
          );
          return;
        }
      }
    }
    // Rule 7: a review that waits.
    if (task.status === "in_review" && task.waiting?.on === "reviewer") {
      const holder = task.holder;
      let review: AgenticRunView | undefined;
      if (holder) {
        try {
          review = await this.deps.runs.get(holder, ...args);
        } catch {
          review = undefined;
        }
      }
      if (!holder || !review) return;
      const reviewer = task.waiting.who ?? review.rootAgentId;
      const rowId = `verdict-${review.runId}-${review.turn}`;
      const row = thread.find((entry) => entry.id === rowId);
      if (row) {
        const verdict = row.facts?.verdict;
        if (verdict === "approve") {
          await this.reviewed(task, rules, true, {}, ...args);
          return;
        }
        if (verdict === "changes") {
          let resetIndex = -1;
          for (let index = thread.length - 1; index >= 0; index -= 1) {
            const entry = thread[index];
            if (
              entry.facts?.roundsReset === true ||
              (entry.kind === "status" &&
                entry.text === "The person asked for another review")
            ) {
              resetIndex = index;
              break;
            }
          }
          const changes = thread
            .slice(resetIndex + 1)
            .filter(
              (entry) =>
                entry.kind === "verdict" &&
                entry.facts?.verdict === "changes"
            ).length;
          const conversation = task.sessionId ?? review.runId;
          const history = await this.historyOf(conversation, ...args);
          const told = history.some(
            (event) =>
              event.type === "user/message" &&
              event.payload?.id === `task-message-${row.id}`
          );
          if ((task.rounds ?? 0) < changes) {
            try {
              await this.deps.tasks.settle(
                task.id,
                { rounds: changes },
                ...args
              );
            } catch (error: unknown) {
              if (!(error instanceof TaskTransitionError)) throw error;
            }
          }
          if (told) {
            await this.settleStarted(task.id, "in_progress", ...args);
            return;
          }
          const parsed = readVerdict(row.text);
          await this.reviewChanges(
            task,
            rules,
            parsed.verdict === "changes" ? parsed.reason : "",
            row.text,
            row,
            changes,
            ...args
          );
          return;
        }
        if (verdict === "failed") {
          let streak = 0;
          for (let index = thread.length - 1; index >= 0; index -= 1) {
            const entry = thread[index];
            if (entry.kind !== "verdict") continue;
            if (entry.facts?.verdict === "failed") streak += 1;
            else break;
          }
          if (streak >= MAX_FAILURES) {
            try {
              await this.park(
                task.id,
                {
                  status: "in_review",
                  holder: null,
                  waiting: {
                    on: "person",
                    who: "person",
                    why: `The review failed ${MAX_FAILURES} times`,
                  },
                },
                ...args
              );
            } catch (error: unknown) {
              if (!(error instanceof TaskTransitionError)) throw error;
            }
            return;
          }
          if (!rules) return;
          const fresh = await this.deps.tasks.get(task.id, ...args);
          const info = await this.reviewInfo(fresh, ...args);
          await this.startReview(fresh, rules, reviewer, info, {}, ...args);
          return;
        }
      }
      const history = await this.historyOf(review.runId, ...args);
      if (this.runWasCut(review, history)) {
        if (!rules) return;
        const fresh = await this.deps.tasks.get(task.id, ...args);
        const info = await this.reviewInfo(fresh, ...args);
        await this.startReview(fresh, rules, reviewer, info, {}, ...args);
        return;
      }
      if (review.status === "running") return;
      await this.finishReview(review, ...args);
      return;
    }
    // Rule 8: the program was setting up or running the checks.
    if (task.waiting?.who === "program") {
      await this.freeHolder(task, ...args);
      const leadMain =
        !task.runId && task.sessionId
          ? await this.isLeadMain(task, ...args)
          : false;
      let reportFound = false;
      let reportText: string | undefined;
      if (task.runId) {
        const history = await this.historyOf(task.runId, ...args);
        const boundary = lastRunBoundaryTs(history);
        const report = [...thread]
          .reverse()
          .find(
            (entry) =>
              entry.kind === "report" &&
              (boundary === undefined || entry.createdAt >= boundary)
          );
        if (report) {
          reportFound = true;
          reportText = report.text;
        }
      }
      if (leadMain) {
        const report = [...thread]
          .reverse()
          .find((entry) => entry.kind === "report");
        reportFound = true;
        reportText = report?.text ?? "";
      }
      if (reportFound) {
        if (task.status === "in_review") {
          try {
            await this.deps.tasks.transition(
              task.id,
              "in_progress",
              ...args
            );
          } catch (error: unknown) {
            if (!(error instanceof TaskTransitionError)) throw error;
          }
        }
        await this.finished(task, reportText ?? "", {}, ...args);
        return;
      }
      if (task.status === "in_progress") {
        try {
          await this.deps.tasks.transition(task.id, "todo", ...args);
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      }
      await this.startNow(task.id, { by: "program" }, ...args);
      return;
    }
    // Rule 9: the folder of the task above is being used.
    if (
      task.status === "in_review" &&
      task.waiting?.on === "folder" &&
      task.waiting.who &&
      task.waiting.who !== "person" &&
      task.waiting.who !== "program"
    ) {
      const parent =
        all.find((entry) => entry.id === task.waiting!.who) ??
        (await this.deps.tasks
          .get(task.waiting.who, ...args)
          .catch(() => undefined));
      const working = parent
        ? await this.taskWorking(parent, ...args)
        : false;
      if (!working) {
        await this.approveNow(task.id, { by: "program" }, ...args);
      }
      return;
    }
    // A task that waits for a person, an agent or a checks file is left alone.
    if (
      task.waiting?.on === "person" ||
      task.waiting?.on === "agent" ||
      (task.waiting?.on === "checks" && task.waiting?.who === "person")
    ) {
      return;
    }
    // Rule 10: the run was cut while the task was at work.
    if (view && (task.status === "in_progress" || Boolean(task.holder))) {
      const history = await this.historyOf(task.runId!, ...args);
      if (this.runWasCut(view, history)) {
        const cut = await this.cutInfo(
          task,
          task.runId!,
          history,
          eventsAfterLastRunStart(history),
          ...args
        );
        const cutHeld = await this.heldByPause(task.agentProfileId, ...args);
        if (cutHeld) {
          await this.keepForPause(
            task,
            cut.text,
            cut.id,
            cutHeld,
            task.agentProfileId!,
            ...args
          );
          return;
        }
        await this.deps.tasks.say(
          {
            id: cut.rowId,
            taskId: task.id,
            kind: "status",
            author: "program",
            text: "The server stopped while the agent worked",
            facts: { cut: true },
          },
          ...args
        );
        if (cut.twice) {
          try {
            await this.park(
              task.id,
              {
                status: "blocked",
                holder: null,
                waiting: {
                  on: "person",
                  who: "person",
                  why: "Stopped twice by a restart",
                },
              },
              ...args
            );
          } catch (error: unknown) {
            if (!(error instanceof TaskTransitionError)) throw error;
          }
          return;
        }
        try {
          await this.deps.tasks.settle(
            task.id,
            {
              status: "in_progress",
              holder: null,
              waiting: null,
              stoppedBy: null,
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
        const continued = await this.deps.runs.continueRun(
          task.runId!,
          {
            prompt: cut.text,
            messageId: cut.id,
            source: { kind: "task", taskId: task.id },
            attempt: (task.attempts ?? 0) + 1,
          },
          ...args
        );
        this.trackRun(
          continued?.rootSessionId ?? task.sessionId ?? task.runId!,
          task.id,
          task.runId!
        );
        return;
      }
    }
    // Rule 11: the server stopped between taking the task and storing its run.
    if (task.holder && !this.givenHolders.has(task.holder) && !view) {
      let fresh = await this.deps.tasks.get(task.id, ...args);
      try {
        fresh = await this.deps.tasks.settle(
          task.id,
          {
            holder: null,
            runId: null,
            sessionId: null,
            ...(fresh.status === "in_progress"
              ? { status: "todo" as TaskStatus }
              : {}),
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      if (fresh.kind === "talk") return;
      if (
        ["todo", "backlog", "blocked", "in_review"].includes(fresh.status)
      ) {
        await this.startNow(task.id, { by: "program" }, ...args);
      }
      return;
    }
    // Rule 12: the run ended and its report is stored.
    if (task.status === "in_progress" && task.runId && view) {
      const rowId = `report-${task.runId}-${view.turn}`;
      if (!thread.some((row) => row.id === rowId)) {
        await this.ended(view, ...args);
        return;
      }
      const descendants = this.belowOf(task, all);
      const open = descendants.some(
        (entry) => entry.status !== "done" && entry.status !== "cancelled"
      );
      const due = descendants.some((entry) => entry.notice === "due");
      if (!open && !due) {
        await this.afterReport(task, view, false, ...args);
        return;
      }
      if (task.holder) await this.freeHolder(task, ...args);
    }
  }

  /** Continues an open question whose message may not have reached its agent. */
  private async recoverQuestion(
    task: TaskView,
    row: TaskMessageView,
    all: readonly TaskView[],
    rules: TeamRules | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const to = row.question?.to;
    if (!to) return;
    const root = this.mainRootOf(all, task);
    const askedId = `${row.id}-asked`;
    const isAsked = (history: readonly SessionEvent[]): boolean =>
      history.some(
        (event) =>
          event.type === "user/message" && event.payload?.id === askedId
      );
    const redirect = async (): Promise<void> => {
      await this.redirectQuestionTo(
        task,
        row,
        "person",
        "The agent did not answer: the question goes to the person",
        ...args
      );
    };
    if (rules && to === rules.leadAgentId && root.sessionId) {
      if (this.deps.sessions.isTurnRunning?.(root.sessionId)) return;
      const history = await this.historyOf(root.sessionId, ...args);
      if (!isAsked(history)) {
        await this.deliverQuestionToLead(
          task,
          row,
          root.sessionId,
          to,
          ...args
        );
        return;
      }
      if (!this.turnWasCut(history)) await redirect();
      return;
    }
    const targetTask = all.find(
      (entry) =>
        entry.id !== task.id &&
        entry.agentProfileId === to &&
        entry.status === "in_progress" &&
        Boolean(entry.runId) &&
        this.mainRootOf(all, entry).id === root.id
    );
    if (!targetTask) {
      await redirect();
      return;
    }
    if (await this.runActive(targetTask, ...args)) return;
    const targetSession = targetTask.sessionId ?? targetTask.runId;
    const history = targetSession
      ? await this.historyOf(targetSession, ...args)
      : [];
    if (!isAsked(history)) {
      await this.enqueueTask(targetTask.id, () =>
        this.tellNow(
          targetTask.id,
          questionMessageText(task.title, row),
          askedId,
          { status: "in_progress", by: "program" },
          ...args
        )
      );
      return;
    }
    let view: AgenticRunView | undefined;
    if (targetTask.runId) {
      try {
        view = await this.deps.runs.get(targetTask.runId, ...args);
      } catch {
        view = undefined;
      }
    }
    const cut = view ? this.runWasCut(view, history) : false;
    if (!cut) await redirect();
  }

  /** Goes on from after a merge that happened before the stop. */
  private async finishMergedBranch(
    task: TaskView,
    mergeRow: TaskMessageView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const delivery = this.activeDelivery;
    const worktree = task.worktree;
    if (!delivery || !worktree) return;
    const by = typeof mergeRow.facts?.by === "string" ? mergeRow.facts.by : "program";
    await this.afterMerge(
      task,
      { by } as TaskOrder,
      undefined,
      `merge-${worktree.branch}`,
      ...args
    );
    await this.next(...args);
  }

  /** The leads cut by the stop, oldest conversation first. */
  private async recoverLeads(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (typeof this.deps.sessions.listSessions !== "function") return;
    const { log } = (await this.logCtx(args, "recoverLeads", true)).for(
      this.recoverLeads
    );
    const sessions = await this.deps.sessions.listSessions(...args);
    const tasks = await this.deps.tasks.list({}, ...args);
    for (const session of sessions) {
      if (this.deps.sessions.isClosing?.()) return;
      if (!session.orchestration) continue;
      const main = tasks.find(
        (task) =>
          !task.parentId &&
          task.sessionId === session.sessionId &&
          task.status !== "done" &&
          task.status !== "cancelled"
      );
      if (!main && this.deps.workspace) {
        let archived: boolean;
        try {
          archived = await this.deps.workspace.isSessionArchived(
            session.sessionId,
            ...args
          );
        } catch {
          archived = false;
        }
        if (archived) continue;
      }
      try {
        await this.recoverLead(
          session.sessionId,
          main,
          session.agentProfileId,
          ...args
        );
      } catch (error: unknown) {
        log.warn("Could not recover a lead conversation after a start", {
          sessionId: session.sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /** Lets a lead conversation whose last turn was cut go on. */
  private async recoverLead(
    sessionId: string,
    main: TaskView | undefined,
    agentProfileId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.deps.sessions.isTurnRunning?.(sessionId)) return;
    const history = await this.historyOf(sessionId, ...args);
    const last = lastTurnStart(history);
    if (!last) return;
    const events = history.slice(last.index + 1);
    if (events.some((event) => event.type === "turn/end")) return;
    if (!main) return;
    const cut = await this.cutInfo(main, sessionId, history, events, ...args);
    const held = await this.heldByPause(agentProfileId, ...args);
    if (held) {
      try {
        await this.park(
          main.id,
          {
            status: "blocked",
            holder: null,
            waiting: { on: "paused", who: agentProfileId, why: held },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    await this.continueCutLead(sessionId, main, cut, {}, ...args);
  }

  /**
   * The step of "The leads" of {@link recover}: writes the cut row, blocks a
   * lead cut twice, and lets the lead go on with the text of the cut (or the
   * text and message id given). Used by recover and by {@link agentResumed}.
   * @private
   */
  private async continueCutLead(
    sessionId: string,
    main: TaskView,
    cut: { id: string; rowId: string; twice: boolean; text: string },
    options: { text?: string; id?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.deps.tasks.say(
      {
        id: cut.rowId,
        taskId: main.id,
        kind: "status",
        author: "program",
        text: "The server stopped while the lead worked",
        facts: { cut: true },
      },
      ...args
    );
    if (cut.twice) {
      try {
        await this.park(
          main.id,
          {
            status: "blocked",
            holder: null,
            waiting: {
              on: "person",
              who: "person",
              why: "Stopped twice by a restart",
            },
          },
          ...args
        );
      } catch (error: unknown) {
        if (!(error instanceof TaskTransitionError)) throw error;
      }
      return;
    }
    await this.serial(this.wakeQueues, sessionId, () =>
      runWithDeviceOrigin(false, async () => {
        const fresh = await this.deps.tasks
          .get(main.id, ...args)
          .catch(() => undefined);
        if (!fresh || fresh.status === "done" || fresh.status === "cancelled") {
          return;
        }
        const outcome = await startLeadTurn(
          this.deps,
          sessionId,
          options.text ?? cut.text,
          options.id ?? cut.id,
          { kind: "task", taskId: main.id },
          {
            inputGuard: async () => {
              const current = await this.deps.tasks
                .get(main.id, ...args)
                .catch(() => undefined);
              return Boolean(
                current &&
                  current.status !== "done" &&
                  current.status !== "cancelled"
              );
            },
          },
          ...args
        );
        if (outcome.status === "failed") {
          const reason =
            outcome.error instanceof Error
              ? outcome.error.message
              : String(outcome.error);
          await this.blockLead(
            fresh,
            `The lead could not start: ${reason}`,
            ...args
          );
        }
      })
    );
  }

  /** Delivers the wakes that were due, and ends the lead main tasks that rest. */
  private async recoverWakes(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "recoverWakes", true)).for(
      this.recoverWakes
    );
    const tasks = await this.deps.tasks.list(
      { kinds: ["work", "code", "consult", "talk"] },
      ...args
    );
    const requesters = new Set<string>();
    for (const task of tasks) {
      if (task.notice === "due" && task.requesterSessionId) {
        requesters.add(task.requesterSessionId);
      }
    }
    for (const requester of requesters) {
      if (this.deps.sessions.isClosing?.()) return;
      try {
        await this.wake(requester, ...args);
      } catch (error: unknown) {
        log.warn("Could not deliver a wake after a start", {
          requester,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (typeof this.deps.sessions.listSessions !== "function") return;
    const sessions = await this.deps.sessions.listSessions(...args);
    for (const session of sessions) {
      if (this.deps.sessions.isClosing?.()) return;
      if (!session.orchestration) continue;
      if (this.deps.sessions.isTurnRunning?.(session.sessionId)) continue;
      if (this.activity.get(session.sessionId)?.lead) continue;
      const fresh = await this.deps.tasks.list(
        { kinds: TASK_KINDS },
        ...args
      );
      const above = fresh.find(
        (task) =>
          !task.parentId &&
          task.sessionId === session.sessionId &&
          task.status !== "done" &&
          task.status !== "cancelled"
      );
      try {
        await this.finishMainIfEnded(session.sessionId, above, fresh, ...args);
      } catch (error: unknown) {
        log.warn("Could not end the main task of a resting lead", {
          sessionId: session.sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /** Runs the choosing pass for each requester, and once for tasks with none. */
  private async recoverNext(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const tasks = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
    const requesters = new Set<string>();
    let none = false;
    for (const task of tasks) {
      if (task.status === "done" || task.status === "cancelled") continue;
      if (task.requesterSessionId) requesters.add(task.requesterSessionId);
      else none = true;
    }
    const passes = requesters.size + (none ? 1 : 0);
    for (let index = 0; index < passes; index += 1) {
      if (this.deps.sessions.isClosing?.()) return;
      await this.next(...args);
    }
  }

  private async next(...args: MaybeContextualArg<any>): Promise<void> {
    return runWithDeviceOrigin(false, () => this.nextPass(...args));
  }

  private async nextPass(...args: MaybeContextualArg<any>): Promise<void> {
    const stoppedProjects = this.deps.projects
      ? await this.deps.projects.stoppedIds(...args)
      : new Set<string>();
    const claimed = await this.choose(async () => {
      const tasks = await this.deps.tasks.list({ kinds: TASK_KINDS }, ...args);
      const graph = await this.deps.tasks.graph({}, ...args);
      const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
      const needs = new Map<string, string[]>();
      for (const edge of graph.edges) {
        if (edge.kind !== "depends") continue;
        const list = needs.get(edge.from) ?? [];
        list.push(edge.to);
        needs.set(edge.from, list);
      }
      const rulesByTeam = new Map<string, TeamRules | undefined>();
      const rulesOfTeam = async (
        teamId: string
      ): Promise<TeamRules | undefined> => {
        if (!rulesByTeam.has(teamId)) {
          rulesByTeam.set(
            teamId,
            await this.rulesFor({ teamId }, ...args)
          );
        }
        return rulesByTeam.get(teamId);
      };
      const lostTaskIds = new Set<string>();
      if (this.deps.hierarchies) {
        for (const task of tasks) {
          if (
            !task.teamId ||
            task.status === "done" ||
            task.status === "cancelled"
          ) {
            continue;
          }
          const rules = await rulesOfTeam(task.teamId);
          if (rules) continue;
          try {
            await this.lostTeam(task.id, ...args);
            lostTaskIds.add(task.id);
          } catch {
            // A task that cannot settle is left for its own queue.
          }
        }
      }
      for (const task of tasks) {
        if (lostTaskIds.has(task.id)) continue;
        if (task.status !== "todo") continue;
        const ids = needs.get(task.id) ?? [];
        if (!ids.length) continue;
        const cancelled = ids
          .map((id) => nodes.get(id))
          .find((node) => node?.status === "cancelled");
        if (!cancelled) continue;
        try {
          await this.park(
            task.id,
            {
              status: "blocked",
              waiting: {
                on: "task",
                who: cancelled.id,
                why: `${cancelled.title} was cancelled`,
              },
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      }
      const defaultLimit =
        this.deps.hierarchies?.defaults?.().tasksAtOnce ?? TASKS_AT_ONCE;
      const countKey = (task: TaskView): string =>
        task.requesterSessionId
          ? `requester:${task.requesterSessionId}`
          : `workspace:${task.workspaceId ?? ""}`;
      const running = new Map<string, number>();
      for (const task of tasks) {
        if (lostTaskIds.has(task.id)) continue;
        if (task.status !== "in_progress" && !task.holder) continue;
        if (await this.isLeadMain(task, ...args)) continue;
        if (task.status === "in_progress") {
          let active = false;
          if (task.runId) {
            if (
              task.workflowId &&
              !task.agentProfileId &&
              this.deps.workflows
            ) {
              active = this.deps.workflows.isActive(task.runId);
            } else {
              try {
                const view = await this.deps.runs.get(task.runId, ...args);
                active = view?.status === "running";
              } catch {
                active = false;
              }
            }
          }
          if (!active) continue;
        }
        const key = countKey(task);
        running.set(key, (running.get(key) ?? 0) + 1);
      }
      const busyFolders = new Set<string>();
      for (const task of tasks) {
        if (lostTaskIds.has(task.id)) continue;
        if (task.status === "done" || task.status === "cancelled") continue;
        const inReviewCode =
          task.status === "in_review" &&
          task.kind === "code" &&
          Boolean(task.worktree);
        if (!task.holder && !inReviewCode) continue;
        if (await this.usesWorkspaceFolder(task, ...args)) {
          busyFolders.add(this.folderKey(task));
        }
      }
      const waitsForFolderTask = (task: TaskView): boolean =>
        task.waiting?.on === "folder" &&
        typeof task.waiting.who === "string" &&
        nodes.has(task.waiting.who) &&
        !this.hasOwnFolder(task);
      const candidates = tasks
        .filter((task) => {
          if (lostTaskIds.has(task.id)) return false;
          if (task.projectId && stoppedProjects.has(task.projectId)) {
            return false;
          }
          if (task.stoppedBy) return false;
          if (!task.agentProfileId && !task.workflowId) return false;
          const waitingFolder = waitsForFolderTask(task);
          if (task.status !== "todo" && !waitingFolder) return false;
          if (task.status === "done" || task.status === "cancelled") {
            return false;
          }
          const ids = needs.get(task.id) ?? [];
          const needsDone =
            ids.length === 0 ||
            ids.every((id) => {
              const node = nodes.get(id);
              return node?.status === "done";
            });
          if (!needsDone) return false;
          if (ids.length === 0 && !task.requesterSessionId && !waitingFolder) {
            return false;
          }
          return true;
        })
        .sort((left, right) => {
          const priority =
            PRIORITY_ORDER[left.priority] - PRIORITY_ORDER[right.priority];
          if (priority !== 0) return priority;
          return (
            left.createdAt - right.createdAt ||
            (left.order ?? 0) - (right.order ?? 0) ||
            left.id.localeCompare(right.id)
          );
        });
      const roomOfRequester = new Map<string, boolean>();
      const occupiedRooms = new Set<string>();
      for (const task of tasks) {
        if (task.kind !== "talk" || !task.requesterSessionId) continue;
        const requester = task.requesterSessionId;
        if (!roomOfRequester.has(requester)) {
          roomOfRequester.set(
            requester,
            await this.isRoom(requester, ...args)
          );
        }
        if (!roomOfRequester.get(requester)) continue;
        if (task.status === "in_progress" || task.holder || task.notice === "due") {
          occupiedRooms.add(requester);
        }
      }
      const picked: Array<{ taskId: string; holder: string }> = [];
      for (const task of candidates) {
        if (
          task.kind === "talk" &&
          task.requesterSessionId &&
          roomOfRequester.get(task.requesterSessionId) &&
          occupiedRooms.has(task.requesterSessionId)
        ) {
          continue;
        }
        const key = countKey(task);
        let limit = defaultLimit;
        if (task.requesterSessionId && task.teamId) {
          const rules = await rulesOfTeam(task.teamId);
          if (!rules) continue;
          limit = rules.tasksAtOnce;
        }
        if ((running.get(key) ?? 0) >= limit) continue;
        const held = await this.heldByPause(task.agentProfileId, ...args);
        if (held) {
          await this.markPausedWaiting(task, task.agentProfileId!, held, ...args);
          continue;
        }
        const usesFolder = await this.usesWorkspaceFolder(task, ...args);
        if (usesFolder && busyFolders.has(this.folderKey(task))) continue;
        const folderWait = waitsForFolderTask(task);
        const stop = await this.budgetStop(task, ...args);
        if (stop) {
          try {
            await this.markBudgetWaiting(task, stop, ...args);
          } catch (error: unknown) {
            if (!(error instanceof TaskTransitionError)) throw error;
          }
          continue;
        }
        const from: TaskStatus[] = folderWait ? [task.status] : ["todo"];
        const holder = this.newHolder();
        try {
          await this.deps.tasks.claim(task.id, { holder, from }, ...args);
        } catch (error: unknown) {
          if (error instanceof TaskTransitionError) continue;
          throw error;
        }
        running.set(key, (running.get(key) ?? 0) + 1);
        if (usesFolder) busyFolders.add(this.folderKey(task));
        if (
          task.kind === "talk" &&
          task.requesterSessionId &&
          roomOfRequester.get(task.requesterSessionId)
        ) {
          occupiedRooms.add(task.requesterSessionId);
        }
        picked.push({ taskId: task.id, holder });
      }
      return picked;
    });
    for (const entry of claimed) {
      void this.follow(
        this.enqueueTask(entry.taskId, () =>
          this.runStart(
            entry.taskId,
            { by: "program" },
            entry.holder,
            ...args
          )
        )
      );
    }
  }

  /**
   * @description Why a review refuses a tool call, when it does
   * @summary The verdict of {@link reviewVerdict} when it denies; `undefined` when the call is
   * allowed. A plugin cannot import the core, so it asks the flow by this name.
   * @param {string} toolName - the canonical tool name.
   * @param {Record<string, unknown>} args - the arguments of the call.
   * @return {string | undefined} the refusal text, or `undefined` when it is allowed.
   * @category Tasks
   */
  reviewDenial(
    toolName: string,
    args: Record<string, unknown>
  ): string | undefined {
    const verdict = reviewVerdict(toolName, args);
    return verdict === "allow" ? undefined : verdict.deny;
  }
}

/** Events of a run conversation after its last `agentic/run-start` or `agentic/run-continue`. */
function eventsAfterLastRunStart(
  history: readonly SessionEvent[]
): SessionEvent[] {
  let boundary = -1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const type = history[index].type;
    if (
      type === AGENTIC_RUN_START_EVENT ||
      type === AGENTIC_RUN_CONTINUE_EVENT
    ) {
      boundary = index;
      break;
    }
  }
  return history.slice(boundary + 1);
}

/** Time of the last `agentic/run-start` or `agentic/run-continue` of a conversation. */
function lastRunBoundaryTs(
  history: readonly SessionEvent[]
): number | undefined {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const event = history[index];
    if (
      event.type === AGENTIC_RUN_START_EVENT ||
      event.type === AGENTIC_RUN_CONTINUE_EVENT
    ) {
      return event.ts;
    }
  }
  return undefined;
}

/** Provider and model of the last `request/header` of a conversation log. */
function modelFromHistory(
  history: readonly SessionEvent[]
): { provider: string; model: string } | undefined {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const event = history[index];
    if (event.type !== "request/header") continue;
    const header = event.payload?.header as
      | { provider?: unknown; model?: unknown }
      | undefined;
    if (
      typeof header?.provider === "string" &&
      typeof header?.model === "string"
    ) {
      return { provider: header.provider, model: header.model };
    }
  }
  return undefined;
}
