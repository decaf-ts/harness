/**
 * @module harness-providers/ui/components/onboarding/theme
 * @description Theme of the default provider step of the onboarding window.
 */

/**
 * @description Class slots of the default provider step
 * @interface IHarnessProvidersOnboardingTheme
 * @property {string} root - the column of the content of the step.
 * @property {string} radiogroup - the group of the two cards.
 * @property {string} card - one card, not chosen.
 * @property {string} cardChosen - added to the chosen card.
 * @property {string} cardRow - the row of the mark, the texts and the state.
 * @property {string} radio - the unstyled button of the card that acts as its radio.
 * @property {string} mark - the box of the mark.
 * @property {string} markImage - an image mark.
 * @property {string} texts - the name and the description.
 * @property {string} textsWithCommand - the same, narrower at 390 to leave room for "Check again".
 * @property {string} name - the name of the option.
 * @property {string} description - the text under the name.
 * @property {string} statusReady - "Ready" with its check.
 * @property {string} command - the hint and the box of a command.
 * @property {string} commandHint - the line above the command.
 * @property {string} commandBox - the code box with the copy button.
 * @property {string} commandCode - the command itself.
 * @property {string} copyButton - the copy icon button.
 * @property {string} fields - the grid of two columns of the form.
 * @property {string} field - one field of the form.
 */
export interface IHarnessProvidersOnboardingTheme {
  readonly root: string;
  readonly radiogroup: string;
  readonly card: string;
  readonly cardChosen: string;
  readonly cardRow: string;
  readonly radio: string;
  readonly mark: string;
  readonly markImage: string;
  readonly texts: string;
  readonly textsWithCommand: string;
  readonly name: string;
  readonly description: string;
  readonly statusReady: string;
  readonly command: string;
  readonly commandHint: string;
  readonly commandBox: string;
  readonly commandCode: string;
  readonly copyButton: string;
  readonly fields: string;
  readonly field: string;
}

/** @const harnessProvidersOnboardingTheme @type {IHarnessProvidersOnboardingTheme} */
export const harnessProvidersOnboardingTheme = {
  root: "flex flex-col gap-4",
  radiogroup: "flex flex-col gap-2.5",
  card: "flex flex-col gap-3 rounded-lg border p-4 border-[var(--dcf-harness-color-border)]",
  cardChosen: "border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-hover)]",
  cardRow: "flex flex-wrap items-center gap-3",
  radio:
    "flex w-full min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  mark: "inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-card-background)]",
  markImage: "size-5",
  texts: "flex min-w-0 flex-1 flex-col",
  textsWithCommand: "flex min-w-0 flex-1 flex-col max-sm:basis-[60%]",
  name: "text-sm font-medium text-[var(--dcf-harness-fg)]",
  description: "text-xs text-[var(--dcf-harness-fg-muted)]",
  statusReady: "inline-flex items-center gap-1 text-xs font-medium text-[var(--dcf-harness-color-text-success)]",
  command: "flex flex-col gap-1.5",
  commandHint: "text-xs text-[var(--dcf-harness-fg-muted)]",
  commandBox: "flex items-center gap-2 rounded-md bg-[var(--dcf-harness-alias-code-bg)] py-1 ps-3 pe-1",
  commandCode:
    "min-w-0 flex-1 [overflow-wrap:anywhere] font-mono! text-xs text-[var(--dcf-harness-alias-code-text)]",
  copyButton:
    "inline-flex size-7 pointer-coarse:size-11 shrink-0 items-center justify-center rounded-md border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] cursor-pointer focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  fields: "grid grid-cols-1 gap-4 sm:grid-cols-2",
  field: "min-w-0",
} as const satisfies IHarnessProvidersOnboardingTheme;
