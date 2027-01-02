/**
 * @description Ordered list of every task status used by the harness board.
 * @summary The array order is also the board's default column order; the
 * derived {@link TaskStatus} union and the fake API share it.
 * @const TASK_STATUSES
 * @type {Array<string>}
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const TASK_STATUSES = ['backlog', 'todo', 'in_progress', 'in_review', 'done', 'blocked', 'cancelled'] as const;

/**
 * @description Ordered list of every task priority, from lowest to highest.
 * @summary Drives the priority selector options and the derived {@link TaskPriority} union.
 * @const TASK_PRIORITIES
 * @type {Array<string>}
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

/**
 * @description Ordered list of every workflow block kind.
 * @summary Shared by the palette, validation, and the editor; the value is the `kind` discriminator on a workflow block.
 * @const BLOCK_KINDS
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const BLOCK_KINDS = [
  'trigger',
  'llm',
  'agent',
  'human',
  'command',
  'branch',
  'parallel',
  'merge',
  'notify',
] as const;
