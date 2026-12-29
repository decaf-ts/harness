/**
 * @module harness-projects/ui/components/replan/theme
 * @description Theme and shared types of the window "Plan again".
 */

/** An agent the plan may choose: its profile id and its name. */
export interface ReplanAgent {
  readonly id: string;
  readonly name: string;
}

/**
 * @description Class slots of the window "Plan again"
 * @interface IHarnessProjectsReplanTheme
 * @property {string} root - the body of the window, one column.
 * @property {string} block - the content of one task card, one column.
 * @property {string} cardActions - the row holding the Remove button, at the right.
 * @property {string} field - one field with its label.
 * @property {string} control - the control, full width.
 * @property {string} error - a refusal or the stale notice.
 * @property {string} section - one list of the difference page.
 * @property {string} sectionTitle - the heading of that list.
 * @property {string} list - the list reset.
 * @property {string} item - one entry of a list.
 * @property {string} itemTitle - the title of an entry.
 * @property {string} itemMeta - the secondary line of an entry.
 * @property {string} kept - the titles of the tasks that do not change.
 * @property {string} keptList - the list of those titles.
 */
export interface IHarnessProjectsReplanTheme {
  readonly root: string;
  readonly block: string;
  readonly cardActions: string;
  readonly field: string;
  readonly control: string;
  readonly error: string;
  readonly section: string;
  readonly sectionTitle: string;
  readonly list: string;
  readonly item: string;
  readonly itemTitle: string;
  readonly itemMeta: string;
  readonly kept: string;
  readonly keptList: string;
}

export const harnessProjectsReplanTheme = {
  root: "flex flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  block: "flex flex-col gap-2",
  cardActions: "flex justify-end",
  field: "flex flex-col gap-1",
  control: "w-full",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  section: "flex flex-col gap-2",
  sectionTitle: "m-0 text-sm font-semibold",
  list: "m-0 flex list-none flex-col gap-2 p-0",
  item: "flex flex-col gap-1",
  itemTitle: "m-0 text-sm font-semibold",
  itemMeta: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  kept: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  keptList: "m-0 flex list-none flex-col gap-1 p-0 text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessProjectsReplanTheme;
