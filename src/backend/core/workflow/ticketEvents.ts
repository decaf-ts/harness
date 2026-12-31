import { Logging } from "@decaf-ts/logging";
import type { MaybeContextualArg } from "@decaf-ts/core";
import type {
  BoardSyncService,
  BoardTicketEvent,
} from "../board/BoardSyncService";
import type { TaskView } from "../task/types";
import type { WorkflowEvent } from "./triggers";
import type { WorkflowTriggerService } from "./WorkflowTriggerService";

const log = Logging.for("HarnessTicketEvents");

/** Most characters of the ticket description the event carries. */
const DESCRIPTION_MAX = 4000;

/**
 * @description Collaborators of the ticket events of the workflow triggers
 * @summary The board sync that tells when a ticket is new or moved, and the
 * one owner of the triggers.
 * @interface TicketEventDependencies
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface TicketEventDependencies {
  sync: BoardSyncService;
  triggers: WorkflowTriggerService;
}

/** The ticket id as the event names it. */
function ticketIdOf(task: TaskView): string {
  const external = typeof task.externalId === "string" ? task.externalId.trim() : "";
  return external.length ? external : task.id;
}

/** The title of a source for the text of an event. */
async function sourceTitleOf(
  deps: TicketEventDependencies,
  source: string,
  projectId: string | undefined,
  ...args: MaybeContextualArg<any>
): Promise<string> {
  try {
    const lines = await deps.sync.settings(
      projectId !== undefined ? { projectId } : {},
      ...args
    );
    const line = lines.find(
      (entry) => entry.sourceId.toLowerCase() === source.toLowerCase()
    );
    return line?.title ?? source;
  } catch {
    return source;
  }
}

/** Fires the event of one ticket change, or nothing on the first reading. */
async function handleTicketEvent(
  deps: TicketEventDependencies,
  event: BoardTicketEvent,
  ...args: MaybeContextualArg<any>
): Promise<void> {
  if (!event || event.first) return;
  const task = event.task;
  if (!task) return;
  const source = event.sourceId || task.source;
  const ticketId = ticketIdOf(task);
  const status = event.to ?? task.externalStatus ?? task.status;
  const from = event.from;
  const name = event.type === "new" ? "new" : "moved";
  const title = await sourceTitleOf(deps, source, task.projectId, ...args);
  const text =
    name === "new"
      ? `${title} ticket ${ticketId} is new`
      : `${title} ticket ${ticketId} moved from "${from ?? ""}" to "${status}"`;
  const id =
    name === "new"
      ? `ticket:${source}:${ticketId}:new`
      : `ticket:${source}:${ticketId}:${task.revision}`;
  const labels = task.labels ?? [];
  const workflowEvent: WorkflowEvent = {
    id,
    kind: "ticket",
    text,
    ...(task.projectId !== undefined ? { projectId: task.projectId } : {}),
    ...(task.workflowId !== undefined
      ? { cardWorkflowId: task.workflowId }
      : {}),
    data: {
      event: name,
      source,
      status,
      ...(from !== undefined ? { from } : {}),
      labels,
      ticket: {
        id: ticketId,
        title: task.title,
        ...(task.description !== undefined
          ? { description: task.description.slice(0, DESCRIPTION_MAX) }
          : {}),
        status,
        ...(from !== undefined ? { from } : {}),
        ...(task.externalUrl !== undefined ? { url: task.externalUrl } : {}),
        labels,
      },
    },
  };
  await deps.triggers.fire(workflowEvent, ...args);
}

/**
 * @description Listen to the ticket changes of the board and hand what happened to the triggers
 * @summary Each ticket of a reading that is not the first of its binding fires a
 * ticket event of the trigger owner: `new` for a new ticket and `moved` for one
 * whose status changed, with the ticket in `event.ticket` (its description cut
 * at 4,000 characters). The first reading of a binding fires nothing. A ticket
 * brought by address is never first and fires `new`. The note of a ticket
 * trigger says when the source cannot tell (turned off, not connected, only
 * written or read only when asked) and the trigger stays on. The work of each
 * event runs after the listener returned, in order, and a failure is logged.
 * @param {TicketEventDependencies} deps - the board sync and the triggers.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {function(): void} stops listening and removes the note.
 * @function registerTicketEvents
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function registerTicketEvents(
  deps: TicketEventDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  let chain: Promise<void> = Promise.resolve();
  const stopTickets = deps.sync.onTicket((event) => {
    chain = chain.then(async () => {
      try {
        await handleTicketEvent(deps, event, ...args);
      } catch (error: unknown) {
        log.error("The ticket events of a board source failed", {
          ticketId: event?.task?.externalId ?? event?.task?.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
  });
  const stopNote = deps.triggers.useNote(
    "ticket",
    async (trigger, projectId) => {
      if (trigger.kind !== "ticket") return undefined;
      const lines = await deps.sync.settings(
        projectId !== undefined ? { projectId } : {},
        ...args
      );
      const line = lines.find(
        (entry) =>
          entry.sourceId.toLowerCase() === trigger.source.toLowerCase()
      );
      if (!line || !line.on) return "The source is turned off";
      if (!line.binding || line.binding.enabled === false) {
        return "The source is not connected";
      }
      if (line.binding.config.direction === "push") {
        return "The source is only written";
      }
      if (!line.binding.config.everyMinutes) {
        return "The source is read only when you ask";
      }
      return undefined;
    }
  );
  return () => {
    stopNote();
    stopTickets();
  };
}
