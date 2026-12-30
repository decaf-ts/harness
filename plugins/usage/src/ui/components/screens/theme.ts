/**
 * @module harness-usage/ui/components/screens/theme
 * @description Theme of the usage screens: the tabs, the alert, the budgets and the window of the limits.
 */

/**
 * @description Class slots of the usage screens
 * @interface IHarnessUsageScreensTheme
 * @property {string} root - one screen under the other.
 * @property {string} alertAction - the action of the alert over the tabs.
 * @property {string} cardHead - the extra parts at the top of a settings card.
 * @property {string} scopeField - width of the select of the limits.
 * @property {string} list - rows one under the other.
 * @property {string} meter - a name, its bar and its amount.
 * @property {string} meterBar - the bar.
 * @property {string} amount - an amount at the end of a row.
 * @property {string} notes - the lines that explain what is not counted.
 * @property {string} sectionTitle - the name of a group of fields in the window.
 * @property {string} projectRow - one project of the card of projects with a limit.
 * @property {string} projectRowFocus - added to the project row that is chosen.
 * @property {string} fields - the fields of the window of the limits.
 * @property {string} field - one label and its control.
 * @property {string} fieldError - why a field is not valid.
 * @property {string} capRow - one limit of a provider or an agent in the window.
 * @property {string} capAdd - adding a provider or agent limit.
 * @property {string} capSelect - width of the select that adds a limit.
 * @property {string} actions - buttons of the footer of the window.
 */
export interface IHarnessUsageScreensTheme {
  readonly root: string;
  readonly alertAction: string;
  readonly cardHead: string;
  readonly scopeField: string;
  readonly list: string;
  readonly meter: string;
  readonly meterBar: string;
  readonly amount: string;
  readonly notes: string;
  readonly sectionTitle: string;
  readonly projectRow: string;
  readonly projectRowFocus: string;
  readonly fields: string;
  readonly field: string;
  readonly fieldError: string;
  readonly capRow: string;
  readonly capAdd: string;
  readonly capSelect: string;
  readonly actions: string;
}

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]";

/** @const harnessUsageScreensTheme @type {IHarnessUsageScreensTheme} */
export const harnessUsageScreensTheme = {
  root: "flex min-w-0 flex-col gap-6",
  alertAction: "mt-2 flex flex-wrap items-center gap-2",
  cardHead: "flex flex-wrap items-center justify-between gap-2 px-3 py-3",
  scopeField: "min-w-56",
  list: "m-0 flex list-none flex-col gap-2 p-0",
  meter: "flex min-w-0 flex-wrap items-center gap-3 text-xs",
  meterBar: "min-w-32 flex-1",
  amount: "text-right whitespace-nowrap tabular-nums",
  notes: "m-0 flex flex-col gap-1 px-3 py-2 text-xs text-[var(--dcf-harness-fg-muted)]",
  sectionTitle: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  projectRow: `cursor-pointer rounded-md border border-[var(--dcf-harness-color-border)] hover:bg-[var(--dcf-harness-interactive-hover)] ${FOCUS}`,
  projectRowFocus: "border-[var(--dcf-harness-color-brand-primary)]",
  fields: "flex flex-col gap-4",
  field: "flex flex-col gap-1",
  fieldError: "m-0 text-xs text-[var(--dcf-harness-color-text-danger)]",
  capRow: "grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2",
  capAdd: "flex flex-wrap items-end gap-2",
  capSelect: "min-w-48",
  actions: "flex flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessUsageScreensTheme;
