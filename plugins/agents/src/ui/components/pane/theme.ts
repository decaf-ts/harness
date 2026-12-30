/**
 * @module harness-agents/ui/components/pane/theme
 * @description Theme of the header, notices and form of the selected agent.
 */

/**
 * @description Class slots of the agent pane
 * @interface IHarnessAgentsPaneTheme
 * @property {string} header - initials, name and state on the left, the actions on the right.
 * @property {string} heading - initials with the name and the state beside them.
 * @property {string} avatar - the initials of the agent.
 * @property {string} titleBlock - name and publication state, one over the other.
 * @property {string} name - the name of the agent.
 * @property {string} stateText - the publication state in words, or the saving notice.
 * @property {string} actions - Publish, Test and the menu.
 * @property {string} notices - what is under the header: save error, action error, approval question.
 * @property {string} body - the sections, one over the other.
 * @property {string} section - one section.
 * @property {string} heading - the muted title of a section.
 * @property {string} fields - two fields side by side, stacked when narrow.
 * @property {string} field - one field with its label, control, error and help.
 * @property {string} control - a control of a field.
 * @property {string} value - what is chosen now in a row that opens a window.
 * @property {string} help - the help under a control.
 * @property {string} error - a refusal of a field or of an action.
 * @property {string} muted - a neutral text.
 * @property {string} link - the link to Settings > Providers.
 * @property {string} notice - what the model section says with no provider configured.
 * @property {string} row - one settings row, no side inset and a line below.
 * @property {string} rowFirst - the first row under a heading: no top padding.
 * @property {string} rowLast - the last row of a section: no bottom padding and no line below.
 * @property {string} rowControl - the control column of a row.
 */
export interface IHarnessAgentsPaneTheme {
  readonly header: string;
  readonly heading: string;
  readonly avatar: string;
  readonly titleBlock: string;
  readonly name: string;
  readonly stateText: string;
  readonly actions: string;
  readonly notices: string;
  readonly body: string;
  readonly section: string;
  readonly heading2: string;
  readonly fields: string;
  readonly field: string;
  readonly control: string;
  readonly value: string;
  readonly help: string;
  readonly error: string;
  readonly muted: string;
  readonly link: string;
  readonly notice: string;
  readonly row: string;
  readonly rowFirst: string;
  readonly rowLast: string;
  readonly rowControl: string;
}

const ROW =
  "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-[var(--dcf-harness-color-border)] px-0 py-3";

export const harnessAgentsPaneTheme = {
  header: "flex min-w-0 flex-wrap items-center gap-2 text-sm text-[var(--dcf-harness-fg)]",
  heading: "flex min-w-0 flex-1 items-center gap-2 max-sm:basis-full",
  avatar:
    "flex size-9 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] text-xs font-semibold text-[var(--dcf-harness-fg)]",
  titleBlock: "flex min-w-0 flex-1 flex-col",
  name: "m-0 min-w-0 truncate text-base leading-6 font-semibold",
  stateText: "m-0 min-w-0 truncate text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-2 max-sm:ml-auto",
  notices: "mt-3 flex min-w-0 flex-col gap-2",
  body: "flex min-w-0 flex-col gap-6 text-sm text-[var(--dcf-harness-fg)]",
  section: "flex min-w-0 flex-col",
  heading2: "m-0 mb-3 text-sm leading-5 font-medium text-[var(--dcf-harness-fg-muted)]",
  fields: "grid grid-cols-1 gap-4 sm:grid-cols-2",
  field: "flex min-w-0 flex-col gap-1.5",
  control: "w-full",
  value: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  help: "m-0 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  link:
    "text-[length:calc(var(--dcf-font-size)*13/14)] font-medium text-[var(--dcf-harness-color-brand-primary)] underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  notice: "flex min-w-0 flex-col gap-1",
  row: ROW,
  rowFirst: ROW.replace("py-3", "pt-0 pb-3"),
  rowLast: ROW.replace("py-3", "pt-3 pb-0").replace("border-b ", "border-b-0 "),
  rowControl: "flex min-w-0 flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessAgentsPaneTheme;
