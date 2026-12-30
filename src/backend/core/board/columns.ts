/**
 * @description Board column definitions and the rule that places a card in one.
 * @summary Framework-free rules shared by the board column service and the
 * board view: the six base columns, one for each status, plus the pure
 * {@link placeOf} function that decides which column draws a card.
 * @module harness/core/board/columns
 */
import type { TaskStatus } from "../task/types";

/**
 * @description One column of a board.
 * @summary It holds exactly one status. A base column has the id of its
 * status, one of a plugin `<pluginId>:<id>`, and one of a person `own:<uuid>`.
 * @interface BoardColumnDefinition
 * @category Board
 */
export interface BoardColumnDefinition {
  /** A base column has the id of its status; one of a plugin `<pluginId>:<id>`; one of a person `own:<uuid>`. */
  id: string;
  title: string;
  status: TaskStatus;
  order: number;
  origin: "core" | "plugin" | "person";
  /** Source whose cards enter here by themselves. */
  sourceId?: string;
  pluginId?: string;
  /** Project it belongs to; absent is all. */
  projectId?: string;
  hidden?: boolean;
  /** Revision of the row of this scope; 0 when the scope has no row. */
  revision?: number;
  /** True when no column holds its status any more and this base one answers visible. */
  forced?: boolean;
}

/**
 * @description Canonical board columns.
 * @summary One column for each status the board shows, in board order:
 * Backlog, To Do, In Progress, In Review, Blocked and Done.
 * @const BASE_COLUMNS
 * @category Board
 */
export const BASE_COLUMNS: readonly BoardColumnDefinition[] = [
  { id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" },
  { id: "todo", title: "To Do", status: "todo", order: 20, origin: "core" },
  {
    id: "in_progress",
    title: "In Progress",
    status: "in_progress",
    order: 30,
    origin: "core",
  },
  {
    id: "in_review",
    title: "In Review",
    status: "in_review",
    order: 40,
    origin: "core",
  },
  { id: "blocked", title: "Blocked", status: "blocked", order: 50, origin: "core" },
  { id: "done", title: "Done", status: "done", order: 60, origin: "core" },
];

/**
 * @description Column that draws a card.
 * @summary Looks only at the columns that are not hidden and hold the status
 * of the card, ordered by `order` and then `id`: the chosen column while it is
 * one of them, else the first that receives the cards of its source, else the
 * first with no source, else the first. Answers `undefined` when no visible
 * column holds the status.
 * @param {{ status: TaskStatus; columnId?: string; source: string }} card - the card to place.
 * @param {readonly BoardColumnDefinition[]} columns - the columns of the board.
 * @returns {string | undefined} the id of the column, or `undefined` when none holds the status.
 * @function placeOf
 * @category Board
 */
export function placeOf(
  card: { status: TaskStatus; columnId?: string; source: string },
  columns: readonly BoardColumnDefinition[]
): string | undefined {
  const candidates = columns
    .filter((column) => !column.hidden && column.status === card.status)
    .sort((left, right) => {
      if (left.order !== right.order) return left.order - right.order;
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });
  if (!candidates.length) return undefined;
  if (card.columnId) {
    const chosen = candidates.find((column) => column.id === card.columnId);
    if (chosen) return chosen.id;
  }
  const bySource = candidates.find(
    (column) => column.sourceId !== undefined && column.sourceId === card.source
  );
  if (bySource) return bySource.id;
  const plain = candidates.find((column) => column.sourceId === undefined);
  if (plain) return plain.id;
  return candidates[0].id;
}
