/**
 * @module harness-agents/ui/components/list/theme
 * @description Theme of the agents list.
 */

/**
 * @description Class slots of the agents list
 * @interface IHarnessAgentsListTheme
 * @property {string} root - the column.
 * @property {string} search - the search field.
 * @property {string} tabs - the tab list.
 * @property {string} group - the title of a department.
 * @property {string} tab - one agent.
 * @property {string} selected - added to the selected one.
 * @property {string} avatar - the initials of the agent.
 * @property {string} body - name and role, one over the other.
 * @property {string} name - the name of the agent.
 * @property {string} role - the role of the agent.
 * @property {string} state - the publication state.
 * @property {string} emptyAction - the New agent button under the empty state.
 */
export interface IHarnessAgentsListTheme {
  readonly root: string;
  readonly search: string;
  readonly tabs: string;
  readonly group: string;
  readonly tab: string;
  readonly selected: string;
  readonly avatar: string;
  readonly body: string;
  readonly name: string;
  readonly role: string;
  readonly state: string;
  readonly emptyAction: string;
}

export const harnessAgentsListTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  search: "w-full",
  tabs: "flex flex-col gap-1",
  group:
    "m-0 mt-2 px-2 text-xs font-medium tracking-normal text-[var(--dcf-harness-fg-muted)] uppercase first:mt-0",
  tab: "flex w-full cursor-pointer items-center gap-2 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-left hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  selected: "border-[var(--dcf-harness-color-border)]! bg-[var(--dcf-harness-interactive-hover)]!",
  avatar:
    "flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] text-xs font-semibold text-[var(--dcf-harness-fg)]",
  body: "flex min-w-0 flex-1 flex-col",
  name: "min-w-0 truncate text-sm font-medium",
  role: "min-w-0 truncate text-xs text-[var(--dcf-harness-fg-muted)]",
  state:
    "shrink-0 rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-0.5 text-[11px] text-[var(--dcf-harness-fg-muted)]",
  emptyAction: "mt-3",
} as const satisfies IHarnessAgentsListTheme;
