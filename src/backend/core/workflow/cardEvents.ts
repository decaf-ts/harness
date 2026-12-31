import { Logging } from "@decaf-ts/logging";
import type { MaybeContextualArg } from "@decaf-ts/core";
import type { BoardColumnService } from "../board/BoardColumnService";
import { placeOf, type BoardColumnDefinition } from "../board/columns";
import { TaskError } from "../task/errors";
import type { TaskEvent, TaskService } from "../task/TaskService";
import type { TaskFlowService } from "../task/TaskFlowService";
import type { TaskView } from "../task/types";
import type { WorkflowEvent } from "./triggers";
import type { WorkflowTriggerService } from "./WorkflowTriggerService";

const log = Logging.for("HarnessCardEvents");

/** Reason stored when the column a card trigger names is gone. */
const COLUMN_GONE = "The column of this trigger does not exist any more";

/** Most characters of the card description the event carries. */
const DESCRIPTION_MAX = 4000;

/** Kinds of task that are on no board and start nothing. */
const NO_CARD_KINDS: ReadonlySet<string> = new Set(["consult", "list"]);

/**
 * @description Collaborators of the card events of the workflow triggers
 * @summary The task store and its flow, the board columns and the one owner of the triggers.
 * @interface CardEventDependencies
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface CardEventDependencies {
  tasks: TaskService;
  flow: Pick<TaskFlowService, "settled">;
  columns: BoardColumnService;
  triggers: WorkflowTriggerService;
}

/** The scope of the board columns of a card. */
function scopeOf(task: TaskView): { projectId?: string } {
  return task.projectId !== undefined ? { projectId: task.projectId } : {};
}

/** The card as the event carries it. */
function cardOf(task: TaskView): Record<string, unknown> {
  return {
    id: task.id,
    title: task.title,
    ...(task.description !== undefined
      ? { description: task.description.slice(0, DESCRIPTION_MAX) }
      : {}),
    status: task.status,
    priority: task.priority,
    source: task.source,
    ...(task.externalId !== undefined ? { externalId: task.externalId } : {}),
    ...(task.externalUrl !== undefined ? { externalUrl: task.externalUrl } : {}),
    ...(task.branch !== undefined ? { branch: task.branch } : {}),
  };
}

/** One event of a card, with its place in the board. */
function cardEvent(
  name: "created" | "moved" | "approved",
  id: string,
  text: string,
  card: TaskView,
  place: string | undefined,
  column: BoardColumnDefinition | undefined,
  madeByWorkflowId?: string
): WorkflowEvent {
  return {
    id,
    kind: "task",
    text,
    ...(card.projectId !== undefined ? { projectId: card.projectId } : {}),
    ...(card.workflowId !== undefined ? { cardWorkflowId: card.workflowId } : {}),
    ...(madeByWorkflowId ? { madeByWorkflowId } : {}),
    data: {
      event: name,
      ...(place !== undefined ? { columnId: place } : {}),
      ...(column !== undefined ? { column: column.title } : {}),
      status: card.status,
      source: card.source,
      labels: card.labels,
      card: cardOf(card),
    },
  };
}

/** Fires the events of one stored change of a task. */
async function handleTaskEvent(
  deps: CardEventDependencies,
  event: TaskEvent,
  ...args: MaybeContextualArg<any>[]
): Promise<void> {
  const task = event?.task;
  if (!task || NO_CARD_KINDS.has(String(task.kind ?? "work"))) return;
  if (event.type === "changed") return;
  if (event.type === "created") {
    const definitions = await deps.columns.all(scopeOf(task), ...args);
    const place = placeOf(task, definitions);
    const column = definitions.find((entry) => entry.id === place);
    await deps.triggers.fire(
      cardEvent(
        "created",
        `task:${task.id}:created`,
        `Card "${task.title}" was created`,
        task,
        place,
        column,
        task.madeBy?.workflowId
      ),
      ...args
    );
    return;
  }
  await deps.flow.settled(task.id, ...args);
  const card = await deps.tasks.get(task.id, ...args);
  const definitions = await deps.columns.all(scopeOf(card), ...args);
  const place = placeOf(card, definitions);
  if (placeOf(event.task, definitions) !== place) return;
  const before = event.from
    ? placeOf(
        {
          status: event.from.status,
          ...(event.from.columnId !== undefined
            ? { columnId: event.from.columnId }
            : {}),
          source: card.source,
        },
        definitions
      )
    : undefined;
  const column = definitions.find((entry) => entry.id === place);
  if (before !== place) {
    await deps.triggers.fire(
      cardEvent(
        "moved",
        `task:${card.id}:${card.revision}:moved`,
        `Card "${card.title}" moved to ${column?.title ?? place ?? ""}`,
        card,
        place,
        column
      ),
      ...args
    );
  }
  if (card.status === "done") {
    await deps.triggers.fire(
      cardEvent(
        "approved",
        `task:${card.id}:approved`,
        `Card "${card.title}" was approved`,
        card,
        place,
        column
      ),
      ...args
    );
  }
}

/**
 * @description Listen to the cards of the board and hand what happened to the triggers
 * @summary Each created card, each move that changes its column and each move to
 * `done` fires a task event of the trigger owner, with the card in `event.card`.
 * A move waits for the task queue (`flow.settled`) first and is passed over when
 * the final place is another column. A trigger on by a card whose column is gone
 * pauses with "The column of this trigger does not exist any more" when the
 * columns change and before the trigger starts a run; a workflow with no project
 * accepts a column any scope knows. The `created` event of a card a workflow made
 * carries `madeByWorkflowId`, so that workflow does not start itself. The work of
 * each event runs after the listener returned, in order, and a failure is logged.
 * Kinds `consult` and `list` start nothing.
 * @param {CardEventDependencies} deps - the task service, the flow, the columns and the triggers.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {function(): void} stops listening and removes the checks.
 * @function registerCardEvents
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function registerCardEvents(
  deps: CardEventDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  let chain: Promise<void> = Promise.resolve();
  const stopTasks = deps.tasks.onTask((event) => {
    chain = chain.then(async () => {
      try {
        await handleTaskEvent(deps, event, ...args);
      } catch (error: unknown) {
        log.error("The card events of a task failed", {
          taskId: event?.task?.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
  });
  const stopCheck = deps.triggers.useTakeCheck(async (trigger, projectId) => {
    if (trigger.kind !== "task" || trigger.columnId === undefined) {
      return undefined;
    }
    try {
      const known =
        projectId !== undefined
          ? await deps.columns
              .find(trigger.columnId, { projectId }, ...args)
              .then(() => true)
          : await deps.columns.exists(trigger.columnId, ...args);
      return known ? undefined : COLUMN_GONE;
    } catch (error: unknown) {
      if (error instanceof TaskError && error.code === 404) return COLUMN_GONE;
      throw error;
    }
  });
  const stopNote = deps.triggers.useNote("task", async () => undefined);
  const stopColumns = deps.columns.onChange(() => {
    void deps.triggers.recheck(...args).catch(() => undefined);
  });
  return () => {
    stopColumns();
    stopNote();
    stopCheck();
    stopTasks();
  };
}
