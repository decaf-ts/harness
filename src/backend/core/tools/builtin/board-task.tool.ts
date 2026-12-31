import { createHash } from "node:crypto";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Service } from "@decaf-ts/core";
import type { AgenticRunService } from "../../agentic/AgenticRunService";
import type { AgenticCardMaker } from "../../agentic/types";
import type { AgentProfileService } from "../../studio/AgentProfileService";
import { findCycle } from "../../task/graph";
import type { TaskPlanItemInput, TaskService } from "../../task/TaskService";
import { TASK_PRIORITIES, type TaskPriority } from "../../task/types";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";

/** Name of the tool that makes cards on the board from a workflow block. */
export const BOARD_TASK_CREATE_TOOL_NAME = "board_task_create";

/** Most cards one block may make in one run. */
const MAX_CARDS = 50;
/** Most cards one call may ask for. */
const MAX_TASKS = 20;
/** Longest title of a card, in characters. */
const TITLE_MAX = 240;
/** Longest description of a card, in characters. */
const DESCRIPTION_MAX = 20000;

const NOT_A_MAKER = "Only a block of a workflow that makes cards may use this.";
const LIMIT_REACHED = "This block already made 50 cards.";

const PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["tasks"],
  properties: {
    tasks: {
      type: "array",
      minItems: 1,
      maxItems: MAX_TASKS,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: TITLE_MAX },
          description: { type: "string" },
          acceptance: { type: "array", items: { type: "string" } },
          priority: { type: "string", enum: [...TASK_PRIORITIES] },
          agent: { type: "string" },
          needs: { type: "array", items: { type: "integer", minimum: 1 } },
        },
      },
    },
  },
};

type ParsedCard = TaskPlanItemInput & {
  title: string;
  status: "backlog";
};

function ok(answer: unknown): ToolOutput {
  return { content: JSON.stringify(answer) };
}

function refuse(reason: unknown): ToolOutput {
  return {
    content: reason instanceof Error ? reason.message : String(reason),
    isError: true,
  };
}

function cardId(
  maker: AgenticCardMaker,
  title: string
): string {
  const hash = createHash("sha256")
    .update(
      `${maker.runId}:${maker.blockId}:${title.trim().toLowerCase()}`
    )
    .digest("hex")
    .slice(0, 32);
  return `made-${hash}`;
}

async function publishedAgent(
  value: string,
  ...args: MaybeContextualArg<any>[]
): Promise<string | undefined> {
  try {
    const profiles = Service.get<AgentProfileService>(
      "harness-agent-profiles"
    );
    const list = await profiles.list(...args);
    const wanted = value.trim().toLowerCase();
    const match = list.find(
      (profile) =>
        profile.publishedRevision !== undefined &&
        profile.publishedRevision !== null &&
        (profile.id === value.trim() ||
          profile.name.trim().toLowerCase() === wanted)
    );
    return match?.id;
  } catch {
    return undefined;
  }
}

function makerOf(sessionId: string): AgenticCardMaker | undefined {
  try {
    return Service.get<AgenticRunService>("harness-agentic-runs").cardMaker(
      sessionId
    );
  } catch {
    return undefined;
  }
}

/**
 * @description Dependencies of the board card tool
 * @interface BoardTaskToolDependencies
 * @category Tools
 * @memberOf module:harness/core/tools
 */
export interface BoardTaskToolDependencies {
  tasks: () => TaskService;
}

/**
 * @description Make cards on the board from a workflow block that makes cards
 * @summary All or none: one wrong item refuses the whole call and stores
 * nothing. Each card starts in `backlog`, is made once (its id is derived from
 * the run, the block and its title) and waits for a person. Refused outside a
 * conversation of a block with `makesCards`.
 * @class BoardTaskCreateTool
 * @extends Tool
 * @category Tools
 * @memberOf module:harness/core/tools
 */
export class BoardTaskCreateTool extends Tool {
  readonly name = BOARD_TASK_CREATE_TOOL_NAME;
  readonly description =
    "Write cards on the board for a person to decide when they start. Give each card everything its agent needs: it sees only its own text. Put all of them in one call, and name in needs the positions (from 1) of the ones that must come first.";
  readonly parameters = PARAMETERS;

  constructor(private readonly deps: BoardTaskToolDependencies) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    try {
      const maker = makerOf(context.sessionId);
      if (!maker) return refuse(NOT_A_MAKER);
      const rawTasks = args?.tasks;
      if (!Array.isArray(rawTasks)) {
        return refuse("tasks must be a list of 1 to 20 cards");
      }
      if (rawTasks.length < 1 || rawTasks.length > MAX_TASKS) {
        return refuse(`tasks must be a list of 1 to ${MAX_TASKS} cards`);
      }
      const titles = new Set<string>();
      const parsed: ParsedCard[] = [];
      for (let index = 0; index < rawTasks.length; index += 1) {
        const position = index + 1;
        const where = `tasks[${position}]`;
        const raw = rawTasks[index];
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
          return refuse(`${where}: must be an object`);
        }
        if (typeof raw.title !== "string" || !raw.title.trim().length) {
          return refuse(`${where}: title must be a non-empty string`);
        }
        const title = raw.title.trim();
        if (title.length > TITLE_MAX) {
          return refuse(
            `${where}: title must be at most ${TITLE_MAX} characters`
          );
        }
        const folded = title.toLowerCase();
        if (titles.has(folded)) {
          return refuse(
            `${where}: the title "${title}" appears more than once`
          );
        }
        titles.add(folded);
        if (raw.description !== undefined && typeof raw.description !== "string") {
          return refuse(`${where}: description must be a string`);
        }
        if (
          typeof raw.description === "string" &&
          raw.description.trim().length > DESCRIPTION_MAX
        ) {
          return refuse(
            `${where}: description must be at most ${DESCRIPTION_MAX} characters`
          );
        }
        if (
          raw.acceptance !== undefined &&
          (!Array.isArray(raw.acceptance) ||
            raw.acceptance.some((entry: unknown) => typeof entry !== "string"))
        ) {
          return refuse(`${where}: acceptance must be a list of strings`);
        }
        if (
          raw.priority !== undefined &&
          (typeof raw.priority !== "string" ||
            !TASK_PRIORITIES.includes(raw.priority as TaskPriority))
        ) {
          return refuse(
            `${where}: priority must be one of ${TASK_PRIORITIES.join(", ")}`
          );
        }
        let agentProfileId: string | undefined;
        if (raw.agent !== undefined) {
          if (typeof raw.agent !== "string" || !raw.agent.trim().length) {
            return refuse(
              `${where}: agent must be the id or name of a published agent`
            );
          }
          agentProfileId = await publishedAgent(raw.agent, ...ctxArgs);
          if (!agentProfileId) {
            return refuse(
              `${where}: "${raw.agent}" is not a published agent`
            );
          }
        }
        if (raw.needs !== undefined) {
          if (!Array.isArray(raw.needs)) {
            return refuse(
              `${where}: needs must be positions in this list, from 1`
            );
          }
          for (const need of raw.needs) {
            if (
              typeof need !== "number" ||
              !Number.isInteger(need) ||
              need < 1 ||
              need > rawTasks.length
            ) {
              return refuse(
                `${where}: needs must be positions in this list, from 1`
              );
            }
          }
        }
        parsed.push({
          key: String(position),
          id: cardId(maker, title),
          title,
          ...(typeof raw.description === "string"
            ? { description: raw.description }
            : {}),
          ...(Array.isArray(raw.acceptance)
            ? { acceptance: raw.acceptance as string[] }
            : {}),
          ...(raw.priority !== undefined
            ? { priority: raw.priority as TaskPriority }
            : {}),
          ...(agentProfileId ? { agentProfileId } : {}),
          ...(Array.isArray(raw.needs)
            ? {
                needs: (raw.needs as number[]).map((need) => String(need)),
              }
            : {}),
          status: "backlog",
          madeBy: {
            workflowId: maker.workflowId,
            runId: maker.runId,
            blockId: maker.blockId,
          },
        });
      }
      const edges: Array<{ from: string; to: string }> = [];
      for (const item of parsed) {
        for (const need of item.needs ?? []) {
          edges.push({ from: item.key, to: need });
        }
      }
      if (edges.length) {
        const report = findCycle(
          parsed.map((item) => item.key),
          edges
        );
        if (report.hasCycle) {
          return refuse(
            `tasks[${report.cycle[0]}]: needs form a circle (${report.cycle.join(" -> ")})`
          );
        }
      }
      const tasks = this.deps.tasks();
      const existing = await tasks.cardsMadeBy(
        maker.runId,
        maker.blockId,
        ...ctxArgs
      );
      const existingIds = new Set(existing.map((card) => card.id));
      const fresh = parsed.filter((item) => !existingIds.has(item.id as string));
      if (existing.length + fresh.length > MAX_CARDS) {
        return refuse(LIMIT_REACHED);
      }
      const result = await tasks.plan(
        {
          items: parsed,
          owner: {
            ...(maker.projectId ? { projectId: maker.projectId } : {}),
            ...(maker.workspaceId ? { workspaceId: maker.workspaceId } : {}),
          },
        },
        ...ctxArgs
      );
      for (const card of result.tasks) {
        if (existingIds.has(card.id)) continue;
        await tasks.say(
          {
            taskId: card.id,
            kind: "status",
            author: "program",
            text: `Made by the workflow "${maker.name}"`,
          },
          ...ctxArgs
        );
      }
      return ok({
        cards: result.tasks.map((card) => ({
          id: card.id,
          title: card.title,
        })),
      });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}
