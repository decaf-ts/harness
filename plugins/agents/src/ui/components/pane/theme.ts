/**
 * @module harness-agents/ui/components/pane/theme
 * @description Theme of the header, form and save notice of the selected agent.
 */

/**
 * @description Class slots of the agent pane
 * @interface IHarnessAgentsPaneTheme
 * @property {string} header - initials, name and actions.
 * @property {string} avatar - the initials of the agent.
 * @property {string} heading - name and publication state, one over the other.
 * @property {string} name - the name of the agent.
 * @property {string} stateText - the publication state in words.
 * @property {string} body - the groups of fields, one over the other.
 * @property {string} control - a control of a row.
 * @property {string} inset - padding of a group inside a card.
 * @property {string} value - what is chosen now in a row that opens a window.
 * @property {string} notice - what the model group says with no provider configured.
 * @property {string} muted - a neutral text.
 * @property {string} link - the link to Settings > AI providers.
 * @property {string} error - a refusal of a field or an action.
 * @property {string} status - the save notice.
 * @property {string} approval - the approval question.
 * @property {string} approvalLabel - the label of the approval question.
 * @property {string} approvalInput - the field of the approval credential.
 */
export interface IHarnessAgentsPaneTheme {
  readonly header: string;
  readonly avatar: string;
  readonly heading: string;
  readonly name: string;
  readonly stateText: string;
  readonly body: string;
  readonly control: string;
  readonly inset: string;
  readonly value: string;
  readonly notice: string;
  readonly muted: string;
  readonly link: string;
  readonly error: string;
  readonly status: string;
  readonly approval: string;
  readonly approvalLabel: string;
  readonly approvalInput: string;
}

export const harnessAgentsPaneTheme = {
  header: "flex min-w-0 flex-wrap items-center gap-2 text-sm text-[var(--dcf-harness-fg)]",
  avatar:
    "flex size-9 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] text-xs font-semibold text-[var(--dcf-harness-fg)]",
  heading: "flex min-w-0 flex-1 flex-col",
  name: "m-0 min-w-0 truncate text-base font-semibold",
  stateText: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  body: "flex min-w-0 flex-col gap-6 text-sm text-[var(--dcf-harness-fg)]",
  control: "w-full",
  inset: "px-6 py-3",
  value: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  notice: "flex flex-col gap-1 px-6 py-4",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  link:
    "text-[length:calc(var(--dcf-font-size)*13/14)] font-medium text-[var(--dcf-harness-color-brand-primary)] underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  status: "flex min-w-0 flex-col gap-2 text-sm text-[var(--dcf-harness-fg)]",
  approval: "mt-2 flex flex-wrap items-center gap-2 rounded-md border border-[var(--dcf-harness-color-border)] px-3 py-2 text-sm",
  approvalLabel: "font-medium",
  approvalInput:
    "rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-sm text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessAgentsPaneTheme;
