/**
 * @module harness-agents/ui/components/list/theme
 * @description Theme of the agents list.
 */

/**
 * @description Class slots of the agents list
 * @interface IHarnessAgentsListTheme
 * @property {string} root - the column.
 * @property {string} search - the search field, fixed above the rows.
 * @property {string} rows - the box that scrolls the rows under the search.
 * @property {string} tabs - the tab list.
 * @property {string} group - the title of a department.
 * @property {string} tab - one agent.
 * @property {string} selected - added to the selected one.
 * @property {string} avatar - the initials of the agent.
 * @property {string} body - name and state, one over the other.
 * @property {string} name - the name of the agent.
 * @property {string} stateLine - the dot and the text of the state.
 * @property {Readonly<Record<string, string>>} dot - the state dot, by publication state.
 * @property {string} stateText - the publication state in words.
 * @property {string} noMatch - no agent matches the search.
 * @property {string} loading - the wait, centred in the frame.
 */
export interface IHarnessAgentsListTheme {
  readonly root: string;
  readonly search: string;
  readonly rows: string;
  readonly tabs: string;
  readonly group: string;
  readonly tab: string;
  readonly selected: string;
  readonly avatar: string;
  readonly body: string;
  readonly name: string;
  readonly stateLine: string;
  readonly dot: Readonly<Record<string, string>>;
  readonly stateText: string;
  readonly noMatch: string;
  readonly loading: string;
}

export const harnessAgentsListTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  search: "w-full shrink-0",
  rows: "min-h-0 max-h-64 overflow-x-hidden overflow-y-auto sm:max-h-[calc(100dvh-8rem)]",
  tabs: "flex flex-col gap-1",
  group:
    "m-0 mt-2 px-2 text-xs font-medium tracking-normal text-[var(--dcf-harness-fg-muted)] first:mt-0",
  tab: "flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-left hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  selected: "border-[var(--dcf-harness-color-border)]! bg-[var(--dcf-harness-interactive-hover)]!",
  avatar:
    "flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] text-xs font-semibold text-[var(--dcf-harness-fg)]",
  body: "flex min-w-0 flex-1 flex-col",
  name: "min-w-0 truncate text-sm font-medium",
  stateLine: "flex min-w-0 items-center gap-1.5",
  dot: {
    draft: "size-2 shrink-0 rounded-full bg-gray-500 dark:bg-gray-400",
    changed: "size-2 shrink-0 rounded-full bg-warning-600 dark:bg-warning-500",
    published: "size-2 shrink-0 rounded-full bg-success-700 dark:bg-success-500",
  },
  stateText: "min-w-0 truncate text-xs text-[var(--dcf-harness-fg-muted)]",
  noMatch: "m-0 px-2 text-sm text-[var(--dcf-harness-fg-muted)]",
  loading: "flex w-full justify-center py-8",
} as const satisfies IHarnessAgentsListTheme;
