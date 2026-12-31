import type { LlmMessage } from "../../../shared/session/models";

/**
 * Domain types for durable, host-wide schedules.
 *
 * A schedule is an instruction delivered into a harness session at a computed
 * instant. Timing is either a single absolute instant or a recurrence rule
 * evaluated in an explicit IANA time zone. Durable state lives in the
 * {@link Schedule} decorated model; delivery execution runs through the
 * generic `@decaf-ts/core` task engine.
 */

/** One-shot instant, epoch milliseconds. */
export interface AtTiming {
  kind: "at";
  /** Absolute delivery instant in epoch milliseconds. */
  at: number;
}

/** Fixed interval recurrence, aligned to an anchor instant. */
export interface EveryTiming {
  kind: "every";
  /** Interval size in seconds. */
  everySeconds: number;
  /** Anchor instant in epoch milliseconds; defaults to now + interval. */
  startAt: number;
}

/** Daily recurrence at a wall-clock time in a named zone. */
export interface DailyTiming {
  kind: "daily";
  /** Canonical `HH:mm:ss` wall-clock time. */
  time: string;
  /** IANA time zone name. */
  timeZone: string;
}

/** Weekly recurrence at a wall-clock time on selected ISO weekdays. */
export interface WeeklyTiming {
  kind: "weekly";
  /** Canonical `HH:mm:ss` wall-clock time. */
  time: string;
  /** IANA time zone name. */
  timeZone: string;
  /** ISO weekday numbers, Monday `1` through Sunday `7`, ascending unique. */
  weekdays: number[];
}

/** Five-field Cron recurrence evaluated in a named zone. */
export interface CronTiming {
  kind: "cron";
  /** Canonical five-field Cron expression (`minute hour dom month dow`). */
  expression: string;
  /** IANA time zone name. */
  timeZone: string;
}

/** Every supported timing shape. */
export type ScheduleTiming =
  | AtTiming
  | EveryTiming
  | DailyTiming
  | WeeklyTiming
  | CronTiming;

/** Timing discriminators persisted on a schedule row. */
export type ScheduleKind = ScheduleTiming["kind"];

/** Persisted schedule lifecycle state. */
export type ScheduleStatus = "active" | "paused" | "ended";

/** Where a delivered instruction lands. */
export type ScheduleTargetKind = "session" | "new_once" | "new" | "workflow" | "gate";

/** Deliver into one existing session. */
export interface SessionTarget {
  kind: "session";
  sessionId: string;
}

/** Reserve one session on first delivery and reuse it afterwards. */
export interface NewOnceTarget {
  kind: "new_once";
}

/** Create a fresh session for every delivery. */
export interface NewTarget {
  kind: "new";
}

/** Start a workflow; the triggers own the schedule rows of this kind. */
export interface WorkflowTarget {
  kind: "workflow";
  workflowId: string;
}

/**
 * @description Due time of a human gate that waits
 * @summary Owned by `WorkflowService`: the row is created when a gate with a
 * time begins to wait and deleted when it is answered or its run ends.
 * @interface GateTarget
 * @category Schedule
 * @memberOf module:harness/core/schedule
 */
export interface GateTarget {
  kind: "gate";
  runId: string;
  nodeId: string;
}

/** Every supported delivery destination. */
export type ScheduleTarget =
  | SessionTarget
  | NewOnceTarget
  | NewTarget
  | WorkflowTarget
  | GateTarget;

/** Input accepted by {@link ScheduleService.create}. */
export interface CreateScheduleRequest {
  /** Stable identifier; generated when omitted. */
  id?: string;
  title: string;
  prompt: string;
  timing: ScheduleTiming;
  /** Defaults to the creating session when supplied by the caller. */
  target?: ScheduleTarget;
  /** Session whose tool call creates the schedule. */
  createdBySessionId?: string;
}

/** Input accepted by {@link ScheduleService.edit}. */
export interface EditScheduleRequest {
  /** Session whose tool call edits the schedule. */
  createdBySessionId?: string;
  title?: string;
  prompt?: string;
  timing?: ScheduleTiming;
  target?: ScheduleTarget;
}

/** Public, detached view of one schedule. */
export interface ScheduleView {
  id: string;
  revision: number;
  title: string;
  prompt: string;
  kind: ScheduleKind;
  status: ScheduleStatus;
  active: boolean;
  timing: ScheduleTiming;
  /** Next computed occurrence, epoch milliseconds, when one remains. */
  nextRunAt?: number;
  target: ScheduleTarget;
  /** Session actually used by the latest delivery, when known. */
  targetSessionId?: string;
  lastOccurrenceAt?: number;
  lastDeliveredAt?: number;
  deliveredCount: number;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}

/** Durable receipt proving one occurrence was delivered. */
export interface ScheduleDeliveryReceipt {
  id: string;
  scheduleId: string;
  occurrenceAt: number;
  deliveredAt: number;
  sessionId: string;
  messageId: string;
}

/** Result of one successful delivery. */
export interface ScheduleDeliveryResult {
  scheduleId: string;
  occurrenceAt: number;
  deliveredAt: number;
  sessionId: string;
  messageId: string;
}

/** One failed delivery attempt. */
export interface ScheduleDeliveryFailure {
  scheduleId: string;
  occurrenceAt: number;
  message: string;
}

/** Aggregate result of one runtime pass. */
export interface ScheduleTickResult {
  due: number;
  delivered: number;
  skipped: number;
  failed: number;
  results: ScheduleDeliveryResult[];
  failures: ScheduleDeliveryFailure[];
}

/** Options for a runtime pass over due schedules. */
export interface ScheduleTickOptions {
  /** Wait for each enqueued delivery task before returning. */
  await?: boolean;
}

/** Deployment configuration for {@link ScheduleService}. */
export interface ScheduleServiceConfig {
  /**
   * Durable adapter kind. Unset keeps the flavour of an adapter already bound
   * to the alias, else `fs`.
   */
  adapter?: "fs" | "ram";
  /** Filesystem adapter root; defaults to the persistence root. */
  root?: string;
  /** Domain adapter alias; defaults to {@link DEFAULT_SCHEDULE_ALIAS}. */
  alias?: string;
  /** Filesystem watch flag. */
  watch?: boolean;
  /** Default IANA zone for timing that omits one. */
  defaultTimeZone?: string;
  /** Start the background runtime when persistence is ready. */
  autoStart?: boolean;
  /** Background runtime poll interval in milliseconds. */
  pollIntervalMs?: number;
  /** Task engine idle poll interval in milliseconds. */
  taskPollMsIdle?: number;
  /** Task engine busy poll interval in milliseconds. */
  taskPollMsBusy?: number;
  /** Clock seam for deterministic tests. */
  now?: () => number;
}

/** Dependencies accepted by {@link ScheduleService.initialize}. */
export interface ScheduleServiceDependencies {
  /** Durable session log used to deliver instructions. */
  sessions?: ScheduleServiceSessionLog;
  /**
   * Whether `target` allows more without asking than `creator`. When set, a
   * schedule a session wrote never reaches such a conversation.
   */
  widerThan?: (target: string, creator: string) => Promise<boolean>;
  /**
   * Agent loop that starts the turn of a delivered scheduled message. When
   * absent the delivery only stores the `user/message` (tests and compositions
   * without a turn runtime).
   */
  agents?: ScheduleTurnRunner;
  /**
   * Whether the Workspace registry lists a session as archived. A delivery to
   * an archived session is refused before any message or turn is stored.
   */
  isArchived?: (sessionId: string) => boolean | Promise<boolean>;
  /**
   * Runner of a schedule whose target is a workflow. Set by
   * {@link ScheduleService.useWorkflows} once the triggers are initialized; a
   * missing runner leaves the occurrence due (`SCHEDULE_NOT_READY`).
   */
  workflows?: ScheduleWorkflowRunner;
}

/** Starts the workflow of a due schedule occurrence, or reports a late gate. */
export interface ScheduleWorkflowRunner {
  /** Deliver one due occurrence to its workflow. */
  due(input: {
    workflowId: string;
    scheduleId: string;
    occurrenceAt: number;
  }): Promise<void>;
  /** Tell the workflow service that a gate passed its due time. */
  gateDue?(input: {
    runId: string;
    nodeId: string;
    occurrenceAt: number;
  }): Promise<void>;
}

/** Minimal agent-loop surface used to start a scheduled turn. */
export interface ScheduleTurnRunner {
  runTurn(
    sessionId: string,
    input: {
      content: string;
      id?: string;
      message?: LlmMessage;
    },
    options?: any,
    ...args: any[]
  ): Promise<unknown>;
  /**
   * Whether the session already has a turn running or waiting in its queue.
   * Delivery keeps the row due instead of waiting behind a busy conversation.
   */
  isBusy?(sessionId: string): boolean | Promise<boolean>;
}

/** Minimal session-log shape the schedule runtime needs. */
export interface ScheduleServiceSessionLog {
  append(
    sessionId: string,
    type: string,
    payload?: Record<string, any>,
    ...args: any[]
  ): Promise<{ id: string } & Record<string, any>>;
  createSession(
    input?: {
      sessionId?: string;
      title?: string;
      model?: string;
      parentSessionId?: string;
      origin?: string;
    },
    ...args: any[]
  ): Promise<{ sessionId: string } & Record<string, any>>;
  getSession?(
    sessionId: string,
    ...args: any[]
  ): Promise<{ sessionId: string } & Record<string, any>>;
  /** Whether a turn currently runs in the session. */
  isTurnRunning?(sessionId: string): boolean;
  /** Durable event history, used to avoid starting an already stored occurrence twice. */
  history?(
    sessionId: string,
    ...args: any[]
  ): Promise<Array<{ type?: string; payload?: Record<string, any> }>>;
}

/** Stable machine-routable schedule failure classes. */
export type ScheduleErrorCode =
  | "SCHEDULE_INVALID_ARGUMENT"
  | "SCHEDULE_INVALID_TIMING"
  | "SCHEDULE_INVALID_TIME_ZONE"
  | "SCHEDULE_INVALID_TARGET"
  | "SCHEDULE_NOT_FOUND"
  | "SCHEDULE_TARGET_WIDER"
  | "SCHEDULE_TARGET_ARCHIVED"
  | "SCHEDULE_STALE_REVISION"
  | "SCHEDULE_DELIVERY_FAILED"
  | "SCHEDULE_NOT_READY";

/** Task classification used by the core task engine for deliveries. */
export const SCHEDULE_DELIVERY_CLASSIFICATION = "schedule/deliver";

/**
 * Adapter alias used when none is configured. It is fixed so that the fs
 * adapter opens the same folder after a restart.
 */
export const DEFAULT_SCHEDULE_ALIAS = "harness-schedule";

/** Default background runtime poll interval. */
export const DEFAULT_SCHEDULE_POLL_INTERVAL_MS = 1_000;
