/**
 * @module harness-core/ui/components/home-row/theme
 * @description Tailwind class map and text types of the global folder row.
 */

/**
 * @description Translation key and parameters of a failure shown under the field
 * @property {string} key - translation key of the message.
 * @property {Readonly<Record<string, unknown>>} [params] - interpolation parameters.
 * @interface HomeRowErrorText
 * @memberOf module:harness-core/ui/components/home-row/theme
 */
export interface HomeRowErrorText {
  readonly key: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

/**
 * @description Tailwind class slots rendered by the global folder row
 * @property {string} root - Bordered card row of the global folder.
 * @property {string} head - Header line: label, description and the change button.
 * @property {string} grow - Growing text cell of the header.
 * @property {string} label - Name of the row (14 medium).
 * @property {string} description - One line saying what the folder holds.
 * @property {string} path - Folder path in the monospace token font on the code surface.
 * @property {string} body - Body under the header: open form or restart pair.
 * @property {string} field - Column of the path field, error and helper.
 * @property {string} helper - Muted helper line under the field or the path.
 * @property {string} actions - Row of the save and cancel buttons.
 * @property {string} pairs - Folder in use and folder after the restart, one under the other.
 * @property {string} pair - One labelled path.
 * @property {string} pairLabel - Label of a path ("In use", "After restart").
 * @property {string} button - `normal-case!` for the buttons the kit capitalises on every word.
 * @property {string} settingsControl - Control column of the settings-item look: the buttons at the right edge.
 * @interface IHarnessHomeRowTheme
 * @memberOf module:harness-core/ui/components/home-row/theme
 */
export interface IHarnessHomeRowTheme {
  readonly root: string;
  readonly head: string;
  readonly grow: string;
  readonly label: string;
  readonly description: string;
  readonly path: string;
  readonly body: string;
  readonly field: string;
  readonly helper: string;
  readonly actions: string;
  readonly pairs: string;
  readonly pair: string;
  readonly pairLabel: string;
  readonly button: string;
  readonly settingsControl: string;
}

/**
 * @description Tailwind classes consumed by the global folder row template
 * @const harnessHomeRowTheme
 * @type {IHarnessHomeRowTheme}
 * @memberOf module:harness-core/ui/components/home-row/theme
 */
export const harnessHomeRowTheme = {
  root: "flex flex-col gap-3 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-interactive-hover)] p-3",
  head: "flex items-start gap-3",
  grow: "min-w-0 flex-1",
  label: "text-sm font-medium leading-5",
  description: "m-0 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  path: "inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-md bg-[var(--dcf-harness-alias-code-bg)] px-2 py-1 font-mono! text-xs leading-[18px]",
  body: "flex flex-col gap-2",
  field: "flex flex-col",
  helper: "m-0 mt-1 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  actions: "flex items-center gap-2",
  pairs: "flex flex-col gap-1.5",
  pair: "flex flex-col gap-0.5",
  pairLabel: "text-xs text-[var(--dcf-harness-fg-muted)]",
  button: "normal-case!",
  settingsControl: "flex w-full flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessHomeRowTheme;
