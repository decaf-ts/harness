import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../tools/Tool";
import type { ToolRegistry } from "../tools/ToolRegistry";
import { ScheduleError } from "./errors";
import type { ScheduleService } from "./ScheduleService";
import type {
  ScheduleStatus,
  ScheduleTarget,
  ScheduleTiming,
  ScheduleView,
} from "./types";

export const SCHEDULE_CREATE = "schedule_create";
export const SCHEDULE_LIST = "schedule_list";
export const SCHEDULE_VIEW = "schedule_view";
export const SCHEDULE_EDIT = "schedule_edit";

const TIMING_SCHEMA: JsonSchema = {
  type: "object",
  description:
    "Timing rule. kind selects exactly one shape: at {at} (epoch ms or ISO-8601), " +
    "every {everySeconds, startAt?}, daily {time, timeZone?}, " +
    "weekly {time, timeZone?, weekdays[]}, or cron {expression, timeZone?}. " +
    "time is HH:mm or HH:mm:ss. weekdays are ISO numbers Monday=1 through Sunday=7.",
  properties: {
    kind: {
      type: "string",
      enum: ["at", "every", "daily", "weekly", "cron"],
    },
    at: { type: ["number", "string"] },
    everySeconds: { type: "number" },
    startAt: { type: "number" },
    time: { type: "string" },
    timeZone: { type: "string" },
    weekdays: { type: "array", items: { type: "number" } },
    expression: { type: "string" },
  },
  required: ["kind"],
  additionalProperties: false,
};

const TARGET_SCHEMA: JsonSchema = {
  type: "object",
  description:
    "Delivery destination. session reuses an existing conversation, new_once " +
    "reserves and reuses one conversation, and new opens a fresh conversation " +
    "for every delivery. Defaults to the current conversation.",
  properties: {
    kind: { type: "string", enum: ["session", "new_once", "new"] },
    sessionId: { type: "string" },
  },
  required: ["kind"],
  additionalProperties: false,
};

const UPDATE_ACTIONS = ["update", "pause", "resume", "delete"] as const;
type UpdateAction = (typeof UPDATE_ACTIONS)[number];

function fail(code: string, message: string): ToolOutput {
  return {
    content: message,
    isError: true,
    error: { name: "ScheduleToolError", code, message },
  };
}

function renderSchedule(view: ScheduleView): ToolOutput {
  return { content: JSON.stringify(view), meta: { schedule: view } };
}

function toTiming(raw: unknown): ScheduleTiming {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ScheduleError(
      "timing must be an object with a kind",
      "SCHEDULE_INVALID_TIMING"
    );
  }
  const record = { ...(raw as Record<string, unknown>) };
  if (record.kind === "at" && typeof record.at === "string") {
    const parsed = Date.parse(record.at);
    if (!Number.isFinite(parsed)) {
      throw new ScheduleError(
        `timing.at "${record.at}" is not a valid ISO-8601 instant`,
        "SCHEDULE_INVALID_TIMING"
      );
    }
    record.at = parsed;
  }
  return record as unknown as ScheduleTiming;
}

function toTarget(raw: unknown): ScheduleTarget | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ScheduleError(
      "target must be an object with a kind",
      "SCHEDULE_INVALID_TARGET"
    );
  }
  const kind = (raw as { kind?: unknown }).kind;
  if (kind === "workflow" || kind === "gate") {
    throw new ScheduleError(
      `target.kind "${kind}" cannot be used here`,
      "SCHEDULE_INVALID_TARGET"
    );
  }
  return raw as ScheduleTarget;
}

abstract class ScheduleTool extends Tool {
  constructor(protected readonly schedules: ScheduleService) {
    super();
  }

  /**
   * Read a schedule for the model; a workflow schedule is invisible here and
   * answers as if it did not exist.
   */
  protected async visibleSchedule(
    id: string,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ScheduleView> {
    const view = await this.schedules.get(id, ...ctxArgs);
    if (view.target.kind === "workflow" || view.target.kind === "gate") {
      throw new ScheduleError(
        `schedule "${id}" not found`,
        "SCHEDULE_NOT_FOUND"
      );
    }
    return view;
  }

  protected async run(body: () => Promise<ToolOutput>): Promise<ToolOutput> {
    try {
      return await body();
    } catch (error: unknown) {
      if (error instanceof ScheduleError) {
        return fail(error.reason, error.message);
      }
      throw error;
    }
  }
}

export class ScheduleCreateTool extends ScheduleTool {
  readonly name = SCHEDULE_CREATE;
  readonly description =
    "Create a durable scheduled instruction for this host. The instruction is " +
    "delivered into a conversation at the selected time or recurrence. " +
    "Prefer the current conversation unless the user asks for a new one.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      title: {
        type: "string",
        description: "Short task name, at most 120 characters.",
      },
      prompt: {
        type: "string",
        description: "Instruction delivered when the schedule fires.",
      },
      timing: TIMING_SCHEMA,
      target: TARGET_SCHEMA,
    },
    required: ["title", "prompt", "timing"],
    additionalProperties: false,
  };

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return this.run(async () =>
      renderSchedule(
        await this.schedules.create(
          {
            title: args?.title,
            prompt: args?.prompt,
            timing: toTiming(args?.timing),
            target:
              toTarget(args?.target) ??
              (context.sessionId
                ? { kind: "session", sessionId: context.sessionId }
                : undefined),
            createdBySessionId: context.sessionId,
          },
          ...ctxArgs
        )
      )
    );
  }
}

export class ScheduleListTool extends ScheduleTool {
  readonly name = SCHEDULE_LIST;
  readonly description =
    "List durable schedules, optionally filtered by activity or status.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      active: { type: "boolean" },
      status: {
        type: "string",
        enum: ["active", "paused", "ended"],
      },
      limit: { type: "number" },
      offset: { type: "number" },
    },
    additionalProperties: false,
  };

  async execute(
    args: Record<string, any>,
    _context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return this.run(async () => {
      const views = await this.schedules.list(
        {
          ...(typeof args?.active === "boolean"
            ? { active: args.active }
            : {}),
          ...(typeof args?.status === "string"
            ? { status: args.status as ScheduleStatus }
            : {}),
          ...(typeof args?.limit === "number" ? { limit: args.limit } : {}),
          ...(typeof args?.offset === "number" ? { offset: args.offset } : {}),
        },
        ...ctxArgs
      );
      return {
        content: JSON.stringify({ schedules: views }),
        meta: { schedules: views },
      };
    });
  }
}

export class ScheduleViewTool extends ScheduleTool {
  readonly name = SCHEDULE_VIEW;
  readonly description =
    "Read one durable schedule, including its recurrence, target and latest delivery.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      schedule_id: {
        type: "string",
        description: "Exact schedule id.",
      },
    },
    required: ["schedule_id"],
    additionalProperties: false,
  };

  async execute(
    args: Record<string, any>,
    _context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return this.run(async () => {
      if (typeof args?.schedule_id !== "string") {
        throw new ScheduleError(
          "schedule_id is required",
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      return renderSchedule(
        await this.visibleSchedule(args.schedule_id, ...ctxArgs)
      );
    });
  }
}

export class ScheduleEditTool extends ScheduleTool {
  readonly name = SCHEDULE_EDIT;
  readonly description =
    "Update, pause, resume, or delete a durable schedule. Updates may change " +
    "its title, instruction, timing, or delivery target.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      schedule_id: {
        type: "string",
        description: "Exact schedule id.",
      },
      action: {
        type: "string",
        enum: [...UPDATE_ACTIONS],
        description: "update, pause, resume, or delete.",
      },
      title: { type: "string" },
      prompt: { type: "string" },
      timing: TIMING_SCHEMA,
      target: TARGET_SCHEMA,
    },
    required: ["schedule_id", "action"],
    additionalProperties: false,
  };

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return this.run(async () => {
      if (typeof args?.schedule_id !== "string") {
        throw new ScheduleError(
          "schedule_id is required",
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      const action = args?.action as UpdateAction;
      if (!UPDATE_ACTIONS.includes(action)) {
        throw new ScheduleError(
          `action must be one of ${UPDATE_ACTIONS.join(", ")}`,
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      const id = args.schedule_id;
      await this.visibleSchedule(id, ...ctxArgs);
      if (action === "delete") {
        await this.schedules.delete(id, ...ctxArgs);
        return {
          content: JSON.stringify({ deleted: true, id }),
          meta: { deleted: true, id },
        };
      }
      if (action === "pause") {
        return renderSchedule(await this.schedules.pause(id, ...ctxArgs));
      }
      if (action === "resume") {
        return renderSchedule(await this.schedules.resume(id, ...ctxArgs));
      }
      const timing =
        args?.timing === undefined ? undefined : toTiming(args.timing);
      const target =
        args?.target === undefined ? undefined : toTarget(args.target);
      if (
        args?.title === undefined &&
        args?.prompt === undefined &&
        timing === undefined &&
        target === undefined
      ) {
        throw new ScheduleError(
          "update requires title, prompt, timing, or target",
          "SCHEDULE_INVALID_ARGUMENT"
        );
      }
      return renderSchedule(
        await this.schedules.edit(
          id,
          {
            ...(args?.title === undefined ? {} : { title: args.title }),
            ...(args?.prompt === undefined ? {} : { prompt: args.prompt }),
            ...(timing === undefined ? {} : { timing }),
            ...(target === undefined ? {} : { target }),
            createdBySessionId: context.sessionId,
          },
          ...ctxArgs
        )
      );
    });
  }
}

export interface ScheduleToolsDependencies {
  schedules: ScheduleService;
}

/** Register the model-facing schedule tools on a registry. */
export function registerScheduleTools(
  registry: ToolRegistry,
  dependencies: ScheduleToolsDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  if (!dependencies?.schedules) {
    throw new HarnessError(
      "registerScheduleTools requires the schedule service",
      "ScheduleConfigError",
      400
    );
  }
  const disposers = [
    registry.register(new ScheduleCreateTool(dependencies.schedules), ...args),
    registry.register(new ScheduleListTool(dependencies.schedules), ...args),
    registry.register(new ScheduleViewTool(dependencies.schedules), ...args),
    registry.register(new ScheduleEditTool(dependencies.schedules), ...args),
  ];
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposers.length) disposers.pop()!();
  };
}
