import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type {
  ScheduleDeliveryReceipt,
  ScheduleKind,
  ScheduleStatus,
  ScheduleTarget,
  ScheduleTargetKind,
  ScheduleTiming,
} from "./types";
import { ScheduleError } from "./errors";

/**
 * Durable schedule row.
 *
 * Timing is stored flat and canonical so recurrence evaluation can rebuild the
 * discriminated {@link ScheduleTiming} without trusting caller input. The row
 * tracks the latest delivered occurrence for idempotent replay and the next
 * expected occurrence for display and pause/resume.
 */
@table("harness_schedules")
@model()
export class Schedule extends Model {
  constructor(data?: ModelArg<Schedule>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  revision!: number;

  @required()
  @column()
  title!: string;

  @required()
  @column()
  prompt!: string;

  @required()
  @column()
  kind!: ScheduleKind;

  @required()
  @column()
  status!: ScheduleStatus;

  @required()
  @column()
  targetKind!: ScheduleTargetKind;

  /** Session whose tool call wrote the schedule; its mode caps the sessions it opens. */
  @prop()
  createdBySessionId?: string;

  /** Cron expression for `cron` timing. */
  @prop()
  expression?: string;

  /** IANA zone for `daily`, `weekly` and `cron` timing. */
  @prop()
  timeZone?: string;

  /** Canonical `HH:mm:ss` wall-clock time for `daily` and `weekly`. */
  @prop()
  timeOfDay?: string;

  /** ISO weekday numbers for `weekly` timing. */
  @prop()
  @list(() => Number)
  weekdays!: number[];

  /** Interval seconds for `every` timing. */
  @prop()
  everySeconds?: number;

  /** Anchor instant for `every` timing. */
  @prop()
  startAt?: number;

  /** Absolute instant for `at` timing. */
  @prop()
  at?: number;

  /** Next expected occurrence, epoch milliseconds. */
  @prop()
  scheduledAt?: number;

  /** Last occurrence that produced a delivery. */
  @prop()
  lastOccurrenceAt?: number;

  /** Wall-clock time of the last delivery. */
  @prop()
  lastDeliveredAt?: number;

  /** Count of successful deliveries. */
  @prop()
  deliveredCount!: number;

  /** Session used for a `session`/`new_once` target, or last `new` delivery. */
  @prop()
  targetSessionId?: string;

  /** Workflow started by a `workflow` target. */
  @prop()
  workflowId?: string;

  /** Run whose gate a `gate` target reports. */
  @prop()
  gateRunId?: string;

  /** Gate block a `gate` target reports. */
  @prop()
  gateNodeId?: string;

  /** Reserved Session of an unfinished `new` delivery; reused until the occurrence commits. */
  @prop()
  pendingSessionId?: string;

  /** Last delivery failure message, cleared on the next success. */
  @prop()
  lastError?: string;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}

/** Durable receipt proving one occurrence reached a session exactly once. */
@table("harness_schedule_deliveries")
@model()
export class ScheduleDelivery extends Model {
  constructor(data?: ModelArg<ScheduleDelivery>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  scheduleId!: string;

  @required()
  @column()
  occurrenceAt!: number;

  @required()
  @column()
  deliveredAt!: number;

  @required()
  @column()
  sessionId!: string;

  @required()
  @column()
  messageId!: string;
}

/** Rebuild the discriminated timing from persisted columns. */
export function timingOf(schedule: Schedule): ScheduleTiming {
  switch (schedule.kind) {
    case "at":
      if (schedule.at === undefined) {
        throw new ScheduleError(
          `schedule "${schedule.id}" is missing its at instant`,
          "SCHEDULE_INVALID_TIMING"
        );
      }
      return { kind: "at", at: schedule.at };
    case "every":
      if (schedule.everySeconds === undefined || schedule.startAt === undefined) {
        throw new ScheduleError(
          `schedule "${schedule.id}" is missing its interval`,
          "SCHEDULE_INVALID_TIMING"
        );
      }
      return {
        kind: "every",
        everySeconds: schedule.everySeconds,
        startAt: schedule.startAt,
      };
    case "daily":
      return {
        kind: "daily",
        time: requireField(schedule, "timeOfDay"),
        timeZone: requireField(schedule, "timeZone"),
      };
    case "weekly":
      return {
        kind: "weekly",
        time: requireField(schedule, "timeOfDay"),
        timeZone: requireField(schedule, "timeZone"),
        weekdays: [...(schedule.weekdays ?? [])],
      };
    case "cron":
      return {
        kind: "cron",
        expression: requireField(schedule, "expression"),
        timeZone: requireField(schedule, "timeZone"),
      };
    default:
      throw new ScheduleError(
        `schedule "${schedule.id}" has unknown kind "${String(schedule.kind)}"`,
        "SCHEDULE_INVALID_TIMING"
      );
  }
}

function requireField(
  schedule: Schedule,
  field: "timeOfDay" | "timeZone" | "expression"
): string {
  const value = schedule[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new ScheduleError(
      `schedule "${schedule.id}" is missing ${field}`,
      "SCHEDULE_INVALID_TIMING"
    );
  }
  return value;
}

/** Rebuild the delivery target from persisted columns. */
export function targetOf(schedule: Schedule): ScheduleTarget {
  switch (schedule.targetKind) {
    case "session":
      if (
        typeof schedule.targetSessionId !== "string" ||
        schedule.targetSessionId.length === 0
      ) {
        throw new ScheduleError(
          `schedule "${schedule.id}" is missing its session target`,
          "SCHEDULE_INVALID_TARGET"
        );
      }
      return { kind: "session", sessionId: schedule.targetSessionId };
    case "new_once":
      return { kind: "new_once" };
    case "new":
      return { kind: "new" };
    case "workflow":
      if (
        typeof schedule.workflowId !== "string" ||
        schedule.workflowId.length === 0
      ) {
        throw new ScheduleError(
          `schedule "${schedule.id}" is missing its workflow target`,
          "SCHEDULE_INVALID_TARGET"
        );
      }
      return { kind: "workflow", workflowId: schedule.workflowId };
    case "gate":
      if (
        typeof schedule.gateRunId !== "string" ||
        schedule.gateRunId.length === 0 ||
        typeof schedule.gateNodeId !== "string" ||
        schedule.gateNodeId.length === 0
      ) {
        throw new ScheduleError(
          `schedule "${schedule.id}" is missing its gate target`,
          "SCHEDULE_INVALID_TARGET"
        );
      }
      return {
        kind: "gate",
        runId: schedule.gateRunId,
        nodeId: schedule.gateNodeId,
      };
    default:
      throw new ScheduleError(
        `schedule "${schedule.id}" has unknown target kind "${String(
          schedule.targetKind
        )}"`,
        "SCHEDULE_INVALID_TARGET"
      );
  }
}

/** Project a persisted receipt into its detached shape. */
export function receiptOf(delivery: ScheduleDelivery): ScheduleDeliveryReceipt {
  return {
    id: delivery.id,
    scheduleId: delivery.scheduleId,
    occurrenceAt: delivery.occurrenceAt,
    deliveredAt: delivery.deliveredAt,
    sessionId: delivery.sessionId,
    messageId: delivery.messageId,
  };
}

/** Stable delivery receipt primary key for one schedule occurrence. */
export function deliveryId(scheduleId: string, occurrenceAt: number): string {
  return `${scheduleId}:${occurrenceAt}`;
}
