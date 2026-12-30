/**
 * @module harness-agents/ui/components/run/theme
 * @description Theme of the team-run screen and its conversation.
 */

/**
 * @description Class slots of the team-run screen
 * @interface IHarnessRunTheme
 * @property {string} root - the screen column.
 * @property {string} header - the title line with the back button.
 * @property {string} heading - the title and what is under it.
 * @property {string} subtitle - the name of the team or the sentence of the page.
 * @property {string} card - the request card, with its inner padding.
 * @property {string} fields - the main agent and the workspace, two equal columns.
 * @property {string} field - one field with its label and control.
 * @property {string} full - a field across the card.
 * @property {string} control - a control of a field.
 * @property {string} requestRow - the state and tokens on the left, the buttons on the right.
 * @property {string} stateLine - the state with its dot and the usage sentence.
 * @property {string} status - the state text.
 * @property {string} dot - the status dot.
 * @property {Readonly<Record<string, string>>} dotTone - the colour of the dot by state.
 * @property {string} usage - the tokens of the run.
 * @property {string} actions - Stop and Run.
 * @property {string} alerts - the alerts under the request.
 * @property {string} sectionTitle - the muted title over a card.
 * @property {string} row - one approval or one agent of the run.
 * @property {string} rowSelected - the agent whose conversation is shown.
 * @property {string} rowMain - the name over the state.
 * @property {string} rowName - the name in the row.
 * @property {string} rowState - the state with its dot.
 * @property {string} avatar - the initials of an agent.
 * @property {string} agentBody - the name and state of an agent.
 * @property {string} emptyCard - the empty state inside its card.
 * @property {string} body - the agents on the left and the conversation on the right.
 * @property {string} agentsPanel - the left column.
 * @property {string} conversationPanel - the right column.
 */
export interface IHarnessRunTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly subtitle: string;
  readonly card: string;
  readonly fields: string;
  readonly field: string;
  readonly full: string;
  readonly control: string;
  readonly requestRow: string;
  readonly stateLine: string;
  readonly status: string;
  readonly dot: string;
  readonly dotTone: Readonly<Record<string, string>>;
  readonly usage: string;
  readonly actions: string;
  readonly alerts: string;
  readonly sectionTitle: string;
  readonly row: string;
  readonly rowSelected: string;
  readonly rowMain: string;
  readonly rowName: string;
  readonly rowState: string;
  readonly avatar: string;
  readonly agentBody: string;
  readonly emptyCard: string;
  readonly body: string;
  readonly agentsPanel: string;
  readonly conversationPanel: string;
}

const DOT = "size-2 shrink-0 rounded-full";

export const harnessRunTheme = {
  root: "flex min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex min-w-0 flex-wrap items-start justify-between gap-3",
  heading: "flex min-w-0 flex-1 flex-col gap-0.5",
  subtitle: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  card: "p-6!",
  fields: "grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2",
  field: "flex min-w-0 flex-col gap-1.5",
  full: "flex min-w-0 flex-col gap-1.5 sm:col-span-2",
  control: "w-full",
  requestRow: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  stateLine: "flex min-w-0 flex-wrap items-center gap-2 text-xs text-[var(--dcf-harness-fg-muted)]",
  status: "font-medium text-[var(--dcf-harness-fg)]",
  dot: DOT,
  dotTone: {
    running: "bg-[var(--dcf-harness-color-brand-primary)]",
    waiting: "bg-warning-600 dark:bg-warning-500",
    done: "bg-success-700 dark:bg-success-500",
    error: "bg-[var(--dcf-harness-color-text-danger)]",
    stopped: "bg-warning-600 dark:bg-warning-500",
    cancelled: "bg-warning-600 dark:bg-warning-500",
    interrupted: "bg-warning-600 dark:bg-warning-500",
    default: "bg-gray-500 dark:bg-gray-400",
  },
  usage: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-2",
  alerts: "flex min-w-0 flex-col gap-2",
  sectionTitle: "m-0 mb-3 text-sm leading-5 font-medium text-[var(--dcf-harness-fg-muted)]",
  row: "flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-left hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  rowSelected: "border-[var(--dcf-harness-color-border)]! bg-[var(--dcf-harness-interactive-hover)]!",
  rowMain: "flex min-w-0 flex-1 flex-col",
  rowName: "min-w-0 truncate text-sm font-medium",
  rowState: "flex min-w-0 items-center gap-1.5 text-xs text-[var(--dcf-harness-fg-muted)]",
  avatar:
    "flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] text-xs font-semibold text-[var(--dcf-harness-fg)]",
  agentBody: "flex min-w-0 flex-1 flex-col",
  emptyCard: "flex min-w-0 items-center justify-center",
  body: "grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-[288px_minmax(0,1fr)]",
  agentsPanel: "flex min-w-0 flex-col",
  conversationPanel: "flex min-w-0 flex-col",
} as const satisfies IHarnessRunTheme;

/** Message of a transcript: a code box for the tool input, a line between messages. */
export interface IHarnessRunConversationTheme {
  readonly transcript: string;
  readonly message: string;
  readonly role: string;
  readonly text: string;
  readonly tool: string;
  readonly code: string;
  readonly marker: string;
  readonly empty: string;
}

export const harnessRunConversationTheme = {
  transcript: "flex max-h-[32rem] min-w-0 flex-col overflow-y-auto",
  message: "flex min-w-0 flex-col gap-1 py-3 first:pt-0 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-[var(--dcf-harness-color-border)]",
  role: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  text: "m-0 whitespace-pre-wrap break-words text-sm",
  tool: "flex min-w-0 flex-col gap-1 border-t border-[var(--dcf-harness-color-border)] py-3 first:border-t-0 first:pt-0",
  code:
    "m-0 max-h-48 overflow-y-auto rounded-md bg-[var(--dcf-harness-interactive-hover)] px-2 py-1.5 font-mono text-xs whitespace-pre-wrap break-words text-[var(--dcf-harness-fg)]",
  marker: "m-0 border-t border-[var(--dcf-harness-color-border)] py-3 text-xs text-[var(--dcf-harness-fg-muted)]",
  empty: "m-0 py-3 text-sm text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessRunConversationTheme;
