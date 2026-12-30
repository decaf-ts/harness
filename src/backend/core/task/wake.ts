import { createHash } from "node:crypto";
import type { MaybeContextualArg } from "@decaf-ts/core";
import type { AgentLoopService } from "../agent/AgentLoopService";
import type { SessionEvent } from "../../../shared/session/models";
import type { SessionLogService } from "../session/SessionLogService";
import { TaskError } from "./errors";
import type { TaskMessageView, TaskView } from "./types";

/** Kinds of thread rows that talk to who works on a task. */
const TOLD_KINDS: ReadonlySet<string> = new Set([
  "message",
  "verdict",
  "check",
  "answer",
]);

/**
 * @description Outcome of starting a turn of a lead conversation by the flow
 * @summary `stored` means the message is in the log (through the turn or, when
 * the model could not start, stored directly); `refused` means the guard said no
 * and nothing was stored; `failed` carries why the message could not be stored.
 * @interface LeadTurnOutcome
 * @category Tasks
 */
export type LeadTurnOutcome =
  | { status: "stored"; fallback?: true; error?: unknown }
  | { status: "refused" }
  | { status: "failed"; error: unknown };

/**
 * @description Whether a task cannot move without somebody else
 * @summary A task is stopped when it is cancelled, blocked, or waits for a
 * person, an agent, a paused agent, a pull request, or the person through an
 * external wait.
 * @param {TaskView} task - the task.
 * @returns {boolean} true when the task is stopped.
 * @function isStopped
 * @category Tasks
 */
export function isStopped(task: TaskView): boolean {
  if (task.status === "cancelled" || task.status === "blocked") return true;
  const on = task.waiting?.on;
  if (on === "person" || on === "agent" || on === "paused") return true;
  if (on === "external") {
    const who = task.waiting?.who;
    return who === "pull-request" || who === "person";
  }
  return false;
}

/**
 * @description Whether a subtask can still move by itself
 * @summary `in_progress` moves by itself (including an agent that rests until
 * its wake); `in_review` moves when the program, the checks or a reviewer is at
 * work; `todo` moves when none of its needs, followed to the end, is stopped.
 * A task the person stopped or that waits on the budget never moves by itself.
 * @param {TaskView} task - the subtask.
 * @param {ReadonlyMap<string, TaskView>} byId - every task by id.
 * @param {function(string): readonly string[]} needsOf - ids of the needs of a task.
 * @param {Set<string>} [visiting] - ids on the current walk, against circles.
 * @returns {boolean} true when the subtask can still move by itself.
 * @function canMoveByItself
 * @category Tasks
 */
export function canMoveByItself(
  task: TaskView,
  byId: ReadonlyMap<string, TaskView>,
  needsOf: (taskId: string) => readonly string[],
  visiting: Set<string> = new Set()
): boolean {
  if (isStopped(task) || task.stoppedBy === "person") return false;
  if (task.waiting?.on === "budget") return false;
  if (task.waiting?.on === "paused") return false;
  if (task.status === "in_progress") return true;
  if (task.status === "in_review") {
    const on = task.waiting?.on;
    return !on || on === "reviewer" || on === "checks";
  }
  if (task.status === "todo") {
    if (visiting.has(task.id)) return false;
    visiting.add(task.id);
    const result = needsOf(task.id).every((id) => {
      const need = byId.get(id);
      if (!need) return true;
      if (isStopped(need)) return false;
      if (need.status === "done") return true;
      return canMoveByItself(need, byId, needsOf, visiting);
    });
    visiting.delete(task.id);
    return result;
  }
  return false;
}

/**
 * @description The status word and reason of one line of a wake
 * @param {TaskView} task - a task whose notice is `due`.
 * @returns {string} `DONE`, `CANCELLED`, `QUESTION - …`, `BLOCKED - …` or `FAILED - …`.
 * @function wakeLabel
 * @category Tasks
 */
export function wakeLabel(task: TaskView): string {
  if (task.status === "done") return "DONE";
  if (task.status === "cancelled") return "CANCELLED";
  const why = task.waiting?.why ?? "";
  if (task.status === "in_review") return `QUESTION - ${why}`;
  if ((task.attempts ?? 0) >= 3) return `FAILED - ${why}`;
  return `BLOCKED - ${why}`;
}

/**
 * @description One line of a wake for one task
 * @param {TaskView} task - the task.
 * @returns {string} `- <title> [<id>]: <status and reason>`.
 * @function wakeLine
 * @category Tasks
 */
export function wakeLine(task: TaskView): string {
  return `- ${task.title} [${task.id}]: ${wakeLabel(task)}`;
}

/**
 * @description The text of one wake, never the text of a report
 * @param {readonly TaskView[]} tasks - the tasks whose notice is `due`, in the order they ended.
 * @param {number} moving - how many subtasks can still move by themselves.
 * @returns {string} one line for each task, the count when any still works, and the pointer to the reports.
 * @function wakeText
 * @category Tasks
 */
export function wakeText(tasks: readonly TaskView[], moving: number): string {
  const lines = tasks.map(wakeLine);
  if (moving > 0) lines.push(`${moving} task(s) still work.`);
  lines.push("Full reports: task_read.");
  return lines.join("\n");
}

/**
 * @description Deterministic id of one wake
 * @summary `task-wake-` and the SHA-1 of the ids of those tasks with their revisions.
 * @param {readonly Pick<TaskView, "id" | "revision">[]} tasks - the tasks of the wake.
 * @returns {string} the message id.
 * @function wakeMessageId
 * @category Tasks
 */
export function wakeMessageId(
  tasks: readonly Pick<TaskView, "id" | "revision">[]
): string {
  const key = tasks
    .map((task) => `${task.id}:${task.revision}`)
    .sort()
    .join("|");
  return `task-wake-${createHash("sha1").update(key).digest("hex")}`;
}

/**
 * @description Ids of the user messages stored in a conversation
 * @param {readonly SessionEvent[]} events - the conversation log.
 * @returns {Set<string>} ids of every stored `user/message`.
 * @function storedMessageIds
 * @category Tasks
 */
export function storedMessageIds(events: readonly SessionEvent[]): Set<string> {
  const ids = new Set<string>();
  for (const event of events) {
    if (
      event.type === "user/message" &&
      typeof event.payload?.id === "string"
    ) {
      ids.add(event.payload.id);
    }
  }
  return ids;
}

/**
 * @description The rows of the thread that still wait for the agent
 * @summary The rows of the kinds that talk to the agent (`message`, `verdict`,
 * `check`, `answer`) after the last row whose message is in the conversation
 * log, plus a row before it not told that has a `status` row with `facts.held`
 * naming it after the last stored message.
 * @param {readonly TaskMessageView[]} thread - the thread, oldest first.
 * @param {ReadonlySet<string>} stored - ids of the stored `user/message` events.
 * @returns {TaskMessageView[]} the waiting rows, oldest first.
 * @function waitingRows
 * @category Tasks
 */
export function waitingRows(
  thread: readonly TaskMessageView[],
  stored: ReadonlySet<string>
): TaskMessageView[] {
  let lastTold = -1;
  for (let index = thread.length - 1; index >= 0; index -= 1) {
    if (stored.has(`task-message-${thread[index].id}`)) {
      lastTold = index;
      break;
    }
  }
  const heldSince = new Set<string>();
  for (let index = lastTold + 1; index < thread.length; index += 1) {
    const row = thread[index];
    if (
      row.kind === "status" &&
      typeof row.facts?.held === "string" &&
      row.facts.held.length > 0
    ) {
      heldSince.add(row.facts.held);
    }
  }
  const waiting: TaskMessageView[] = [];
  for (let index = 0; index < thread.length; index += 1) {
    const row = thread[index];
    if (!TOLD_KINDS.has(row.kind)) continue;
    // A row already told to who asked never waits, whatever its kind.
    if (row.facts?.told === true) continue;
    // A passed check is evidence, never a message that waits for the agent.
    if (row.kind === "check" && row.facts?.result === "pass") continue;
    const afterLast = index > lastTold;
    const held = heldSince.has(row.id) && !stored.has(`task-message-${row.id}`);
    if (afterLast || held) waiting.push(row);
  }
  return waiting;
}

/** One note told to the lead by the check of the team. */
export interface LeadCheckNote {
  /** Task id. */
  id: string;
  /** Task title. */
  title: string;
  /** Note text. */
  text: string;
  /** Time of the note. */
  at: number;
}

/**
 * @description Id of the notice of the check of a lead
 * @summary `task-check-` + the id of the main task + the time of the newest note.
 * @param {string} mainTaskId - the main task of the lead.
 * @param {number} newestNoteAt - time of the newest note told.
 * @returns {string} the message id.
 * @function leadCheckMessageId
 * @category Tasks
 */
export function leadCheckMessageId(
  mainTaskId: string,
  newestNoteAt: number
): string {
  return `task-check-${mainTaskId}-${newestNoteAt}`;
}

/**
 * @description Text of the notice of the check of a lead
 * @summary One line for each task with its note in one line (300 characters at
 * most) and how many minutes ago it was, then the fixed closing lines.
 * @param {readonly LeadCheckNote[]} notes - new notes, oldest first.
 * @param {number} now - the time the notice is written.
 * @returns {string} the text.
 * @function leadCheckText
 * @category Tasks
 */
export function leadCheckText(
  notes: readonly LeadCheckNote[],
  now: number
): string {
  const lines = [
    "Progress, asked for by your team. Nothing ended and nothing waits for you.",
  ];
  for (const note of notes) {
    const oneLine = note.text.replace(/\s+/g, " ").trim().slice(0, 300);
    const minutes = Math.max(1, Math.floor((now - note.at) / 60_000));
    lines.push(`- ${note.title} [${note.id}]: ${oneLine} (${minutes} min ago)`);
  }
  lines.push(
    "End your turn, unless a note shows that the work goes the wrong way: then use task_message."
  );
  return lines.join("\n");
}

/**
 * @description One line of a wake for a task the person stopped
 * @param {TaskView} task - the stopped task.
 * @returns {string} `- <title> [<id>]: STOPPED BY THE PERSON - it waits for the person`.
 * @function stoppedLine
 * @category Tasks
 */
export function stoppedLine(task: TaskView): string {
  return `- ${task.title} [${task.id}]: STOPPED BY THE PERSON - it waits for the person`;
}

/** Most characters of the answer of a called agent a wake carries. */
export const CONSULT_ANSWER_LIMIT = 4000;

/** Last line of a wake entry whose answer was cut. */
export const CONSULT_ANSWER_CUT =
  "The answer goes on: read it with task_read.";

/**
 * @description One entry of a wake of a called agent
 * @interface ConsultWakeEntry
 * @category Tasks
 */
export interface ConsultWakeEntry {
  /** Task id of the consult. */
  id: string;
  /** Agent that answered. */
  agent: string;
  /** Answer text of the report row. */
  answer: string;
}

/**
 * @description The text of one wake of called agents of an ordinary conversation
 * @summary One entry for each consult in the order they ended: `- <agent>
 * [<task id>]:`, a line break and the answer itself up to 4,000 characters;
 * when it was cut, a last line pointing to `task_read`.
 * @param {readonly ConsultWakeEntry[]} entries - the ended consults, in order.
 * @returns {string} the text of the wake.
 * @function consultWakeText
 * @category Tasks
 */
export function consultWakeText(
  entries: readonly ConsultWakeEntry[]
): string {
  return entries
    .map((entry) => {
      const answer = entry.answer ?? "";
      const head = `- ${entry.agent} [${entry.id}]:\n`;
      if (answer.length <= CONSULT_ANSWER_LIMIT) return `${head}${answer}`;
      return `${head}${answer.slice(0, CONSULT_ANSWER_LIMIT)}\n${CONSULT_ANSWER_CUT}`;
    })
    .join("\n\n");
}

/**
 * @description The sentence a cut tells the agent or the lead
 * @summary Sent when a server stops in the middle of a turn and the work goes
 * on after the restart.
 * @const CUT_TEXT
 * @category Tasks
 */
export const CUT_TEXT =
  "The server stopped while you worked. Look at what is already done before you repeat anything, and go on.";

/**
 * @description Id of the durable user message that tells an agent a run was cut
 * @param {string} conversationId - the conversation of the run.
 * @param {number} seq - seq of its last `turn/start`, or 0.
 * @returns {string} `task-cut-<conversationId>-<seq>`.
 * @function cutMessageId
 * @category Tasks
 */
export function cutMessageId(conversationId: string, seq: number): string {
  return `task-cut-${conversationId}-${seq}`;
}

/**
 * @description Id of the `status` row left by a cut of a conversation
 * @param {string} conversationId - the conversation of the run.
 * @param {number} seq - seq of its last `turn/start`, or 0.
 * @returns {string} `cut-<conversationId>-<seq>`.
 * @function cutRowId
 * @category Tasks
 */
export function cutRowId(conversationId: string, seq: number): string {
  return `cut-${conversationId}-${seq}`;
}

/**
 * @description Text of one cut: what it was asked, when it never got it, then the cut sentence
 * @param {string} [prefix] - what the agent never received, when there is such a text.
 * @returns {string} the text.
 * @function cutText
 * @category Tasks
 */
export function cutText(prefix?: string): string {
  const head = prefix?.trim();
  return head ? `${head}\n\n${CUT_TEXT}` : CUT_TEXT;
}

/**
 * @description The last `turn/start` of a conversation log
 * @param {readonly SessionEvent[]} history - the conversation log, oldest first.
 * @returns {{ seq: number; inputId?: string; index: number } | undefined} its seq, the id of its input and its index; nothing when there is none.
 * @function lastTurnStart
 * @category Tasks
 */
export function lastTurnStart(
  history: readonly SessionEvent[]
): { seq: number; inputId?: string; index: number } | undefined {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const event = history[index];
    if (event.type !== "turn/start") continue;
    const inputId =
      typeof event.payload?.inputId === "string"
        ? event.payload.inputId
        : undefined;
    return {
      seq: typeof event.seq === "number" ? event.seq : 0,
      ...(inputId !== undefined ? { inputId } : {}),
      index,
    };
  }
  return undefined;
}

/**
 * @description Text of one assistant message payload
 * @param {unknown} message - the `message` of the `assistant/message` event.
 * @returns {string} its text content.
 * @function messageText
 * @category Tasks
 */
export function messageText(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .map((block) => block.text ?? "")
    .join("");
}

/**
 * @description Start a turn of a lead conversation the way a scheduled turn starts
 * @summary Calls `agents.runTurn` with the message and waits only until the
 * message is in the log (`onInputCommitted`) or the guard refuses; a turn whose
 * model could not start stores the message directly after the guard answers
 * yes, so nothing decided is lost. The turn goes on after this resolves.
 * @param {object} deps - the agent loop and the session log.
 * @param {string} sessionId - the conversation of the lead.
 * @param {string} content - the text the lead reads.
 * @param {string} id - id of the durable user message.
 * @param {{ kind: "task" | "consult"; taskId: string }} source - the source mark of the notice.
 * @param {object} [options] - hooks of the turn.
 * @param {function(): Promise<boolean>} [options.inputGuard] - asks again if the input may enter the log.
 * @param {function({ fallback: boolean }): Promise<void>} [options.onCommitted] - runs after the message is in the log; `fallback` is true when the turn could not start and the flow stored the message.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {Promise<LeadTurnOutcome>} whether the message is stored, refused or failed.
 * @function startLeadTurn
 * @category Tasks
 */
export async function startLeadTurn(
  deps: {
    agents?: Pick<AgentLoopService, "runTurn">;
    sessions: Pick<SessionLogService, "append" | "history">;
  },
  sessionId: string,
  content: string,
  id: string,
  source: { kind: "task" | "consult"; taskId: string },
  options: {
    inputGuard?: () => Promise<boolean>;
    onCommitted?: (info: { fallback: boolean }) => Promise<void> | void;
  } = {},
  ...args: MaybeContextualArg<any>[]
): Promise<LeadTurnOutcome> {
  if (!deps.agents) {
    return {
      status: "failed",
      error: new TaskError("The agent loop is not available"),
    };
  }
  const message = { id, role: "user" as const, content, source };
  let resolveCommit!: () => void;
  let rejectCommit!: (error: unknown) => void;
  let settled = false;
  const committed = new Promise<void>((resolve, reject) => {
    resolveCommit = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    rejectCommit = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
  });
  const guardState = {
    rejected: false,
    error: undefined as unknown,
  };
  let turnError: unknown;
  const turn = deps.agents.runTurn(
    sessionId,
    { content, id, message },
    {
      onInputCommitted: resolveCommit,
      inputGuard: async () => {
        if (!options.inputGuard) return true;
        try {
          const allowed = await options.inputGuard();
          if (!allowed) guardState.rejected = true;
          return allowed;
        } catch (error: unknown) {
          guardState.rejected = true;
          guardState.error = error;
          throw error;
        }
      },
    },
    ...args
  );
  void turn.then(
    () =>
      rejectCommit(
        new TaskError("The lead turn ended before storing its message")
      ),
    (error: unknown) => {
      turnError = error;
      rejectCommit(error);
    }
  );
  try {
    await committed;
    await options.onCommitted?.({ fallback: false });
    return { status: "stored" };
  } catch {
    if (guardState.rejected) {
      if (guardState.error !== undefined) {
        return { status: "failed", error: guardState.error };
      }
      return { status: "refused" };
    }
    const already = await hasStoredMessage(
      deps.sessions,
      sessionId,
      id,
      ...args
    );
    if (turnError === undefined && !already) {
      return { status: "refused" };
    }
    if (!already) {
      if (options.inputGuard) {
        let allowed: boolean;
        try {
          allowed = await options.inputGuard();
        } catch (error: unknown) {
          return { status: "failed", error };
        }
        if (!allowed) return { status: "refused" };
      }
      const error =
        turnError ??
        new TaskError("The lead turn ended before storing its message");
      try {
        await deps.sessions.append(sessionId, "user/message", message, ...args);
      } catch (appendError: unknown) {
        return { status: "failed", error: appendError };
      }
      await options.onCommitted?.({ fallback: true });
      return { status: "stored", fallback: true, error };
    }
    await options.onCommitted?.({ fallback: false });
    return { status: "stored" };
  }
}

async function hasStoredMessage(
  sessions: Pick<SessionLogService, "history">,
  sessionId: string,
  id: string,
  ...args: MaybeContextualArg<any>[]
): Promise<boolean> {
  if (typeof sessions.history !== "function") return false;
  try {
    const events = await sessions.history(sessionId, ...args);
    return events.some(
      (event) => event.type === "user/message" && event.payload?.id === id
    );
  } catch {
    return false;
  }
}
