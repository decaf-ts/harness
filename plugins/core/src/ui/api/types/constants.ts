import type { BlockPaletteEntry } from "./workflows";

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

/**
 * @description Ordered palette of every available block kind.
 * @const BLOCK_PALETTE
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const BLOCK_PALETTE: readonly BlockPaletteEntry[] = [
  {
    kind: 'trigger',
    class: 'control',
    labelKey: 'harness.workflow.palette.trigger.label',
    descriptionKey: 'harness.workflow.palette.trigger.description',
  },
  {
    kind: 'llm',
    class: 'llm',
    labelKey: 'harness.workflow.palette.llm.label',
    descriptionKey: 'harness.workflow.palette.llm.description',
  },
  {
    kind: 'agent',
    class: 'llm',
    labelKey: 'harness.workflow.palette.agent.label',
    descriptionKey: 'harness.workflow.palette.agent.description',
  },
  {
    kind: 'human',
    class: 'control',
    labelKey: 'harness.workflow.palette.human.label',
    descriptionKey: 'harness.workflow.palette.human.description',
  },
  {
    kind: 'command',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.command.label',
    descriptionKey: 'harness.workflow.palette.command.description',
  },
  {
    kind: 'branch',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.branch.label',
    descriptionKey: 'harness.workflow.palette.branch.description',
  },
  {
    kind: 'parallel',
    class: 'control',
    labelKey: 'harness.workflow.palette.parallel.label',
    descriptionKey: 'harness.workflow.palette.parallel.description',
  },
  {
    kind: 'merge',
    class: 'control',
    labelKey: 'harness.workflow.palette.merge.label',
    descriptionKey: 'harness.workflow.palette.merge.description',
  },
  {
    kind: 'notify',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.notify.label',
    descriptionKey: 'harness.workflow.palette.notify.description',
  },
];
