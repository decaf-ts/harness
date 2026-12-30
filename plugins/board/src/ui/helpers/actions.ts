/**
 * @module harness-board/ui/helpers/actions
 * @description What a person may do with a card, by its state: the main button and the menu.
 */
import type { TaskStatus, TaskView } from "@decaf-ts/harness-core/ui/common";

/** What choosing an action runs. */
export type TaskActionKind =
  | "approve"
  | "retry"
  | "stop"
  | "review"
  | "changes"
  | "cancel"
  | "removeFolder"
  | "move";

/** One action of the drawer. */
export interface TaskAction {
  readonly name: string;
  readonly labelKey: string;
  readonly kind: TaskActionKind;
  /** Target status of a `move` action. */
  readonly status?: TaskStatus;
  readonly danger?: boolean;
  readonly separatorBefore?: boolean;
}

/** The main action and the rows of the menu. */
export interface TaskActions {
  readonly main?: TaskAction;
  readonly menu: TaskAction[];
}

const LEGACY: Readonly<
  Record<
    string,
    { kind: TaskActionKind; labelKey: string; status?: TaskStatus }
  >
> = {
  todo: {
    kind: "move",
    status: "todo",
    labelKey: "harness.board.action.start",
  },
  in_progress: {
    kind: "move",
    status: "in_progress",
    labelKey: "harness.board.action.run",
  },
  in_review: {
    kind: "move",
    status: "in_review",
    labelKey: "harness.board.action.toReview",
  },
  retry: { kind: "retry", labelKey: "harness.board.action.retry" },
  approve: { kind: "approve", labelKey: "harness.board.action.approve" },
};

function legacyAction(name: string): TaskAction | undefined {
  const entry = LEGACY[name];
  if (!entry) return undefined;
  return {
    name,
    kind: entry.kind,
    labelKey: entry.labelKey,
    ...(entry.status ? { status: entry.status } : {}),
  };
}

/**
 * @description The actions of a card: the main button and the rows of its menu
 * @summary Approve is the main button on a task in review with no holder that
 * waits for the person, with `on` `person`, `paused` or `external`, and has no open
 * question; it never applies to one waiting for a pull request or for the
 * program. Try again is the main button
 * on a blocked task or one waiting for the folder of the person, when Approve
 * does not apply. When neither applies the first of the legacy actions (`own`)
 * is the main button and the rest go to the menu. The menu also carries Stop
 * the agent (a running agent, not a review), Ask for changes (where Approve
 * applies), Review again (a code task in review, no holder, of a team),
 * Remove the folder (a task whose folder was kept after the merge, dangerous
 * and after a separator) and Cancel task last, dangerous and after a separator.
 * @param {TaskView} task - the card.
 * @param {readonly string[]} own - names of the legacy actions that apply to its state.
 * @return {TaskActions} the main action and the menu rows.
 * @function taskActions
 */
export function taskActions(
  task: TaskView,
  own: readonly string[]
): TaskActions {
  const waitsForPerson =
    (task.waiting?.on === "person" &&
      task.waiting?.who !== "pull-request" &&
      task.waiting?.who !== "program") ||
    task.waiting?.on === "paused" ||
    (task.waiting?.on === "external" && task.waiting?.who === "person");
  const canApprove =
    task.status === "in_review" &&
    !task.holder &&
    waitsForPerson &&
    !task.waiting?.messageId;
  const canChanges =
    canApprove ||
    (task.status === "in_review" &&
      !task.holder &&
      task.waiting?.who === "pull-request");
  const canRetry =
    task.status === "blocked" ||
    (task.status === "todo" && task.waiting?.on === "budget") ||
    (task.waiting?.on === "folder" && task.waiting?.who === "person");
  const legacy: TaskAction[] = [];
  for (const name of own) {
    const action = legacyAction(name);
    if (!action) continue;
    if (action.kind === "approve" && canApprove) continue;
    if (action.kind === "retry" && canRetry) continue;
    legacy.push(action);
  }
  let main: TaskAction | undefined;
  if (canApprove) {
    main = {
      name: "approve",
      kind: "approve",
      labelKey: "harness.board.action.approve",
    };
  } else if (canRetry) {
    main = {
      name: "retry",
      kind: "retry",
      labelKey: "harness.board.action.retry",
    };
  } else if (legacy.length) {
    main = legacy.shift();
  }
  const menu: TaskAction[] = [...legacy];
  const programHolder = Boolean(
    task.holder &&
      (task.holder.startsWith("checks-") ||
        task.holder.startsWith("review-") ||
        task.holder.startsWith("agentic-"))
  );
  if (
    task.status === "in_progress" &&
    Boolean(task.holder) &&
    !programHolder &&
    !task.workflowId &&
    task.waiting?.on !== "reviewer"
  ) {
    menu.push({
      name: "stop",
      kind: "stop",
      labelKey: "harness.board.action.stop",
    });
  }
  if (canChanges) {
    menu.push({
      name: "changes",
      kind: "changes",
      labelKey: "harness.board.action.changes",
    });
  }
  if (
    task.kind === "code" &&
    task.status === "in_review" &&
    !task.holder &&
    Boolean(task.teamId)
  ) {
    menu.push({
      name: "review",
      kind: "review",
      labelKey: "harness.board.action.review",
    });
  }
  if (task.folderKept === "folder") {
    menu.push({
      name: "remove-folder",
      kind: "removeFolder",
      labelKey: "harness.board.action.removeFolder",
      danger: true,
      separatorBefore: true,
    });
  }
  if (task.status !== "done" && task.status !== "cancelled") {
    menu.push({
      name: "cancel",
      kind: "cancel",
      labelKey: "harness.board.action.cancel",
      danger: true,
      separatorBefore: true,
    });
  }
  return { main, menu };
}
