/**
 * @module harness-files/ui/components/harness-file-frame/theme
 * @description Tailwind class map of the sandboxed document frame.
 */

/**
 * @description Class slots of the document frame.
 * @interface IDcfHarnessFileFrameTheme
 * @property {string} root - column holding the controls and the frame
 * @property {string} toolbar - PDF controls row
 * @property {string} toolButton - one control of the toolbar
 * @property {string} zoomLabel - zoom percentage
 * @property {string} frameHost - box the frame is put into
 * @property {string} frame - the sandboxed iframe
 * @property {string} linkBar - address of an activated link and its controls
 * @property {string} linkAddress - the address
 * @property {string} state - loading line
 * @property {string} failure - failure message
 * @property {string} actions - actions under a failure
 * @property {string} actionButton - download or settings action
 * @property {string} srOnly - screen-reader-only text
 * @memberOf module:harness-files/ui/components/harness-file-frame/theme
 */
export interface IDcfHarnessFileFrameTheme {
  readonly root: string;
  readonly toolbar: string;
  readonly toolButton: string;
  readonly zoomLabel: string;
  readonly frameHost: string;
  readonly frame: string;
  readonly linkBar: string;
  readonly linkAddress: string;
  readonly state: string;
  readonly failure: string;
  readonly actions: string;
  readonly actionButton: string;
  readonly srOnly: string;
}

/**
 * @description Theme class map of the document frame.
 * @const dcfHarnessFileFrameTheme
 * @type {IDcfHarnessFileFrameTheme}
 * @memberOf module:harness-files/ui/components/harness-file-frame/theme
 */
export const dcfHarnessFileFrameTheme = {
  root: "flex min-h-0 flex-1 flex-col",
  toolbar:
    "flex shrink-0 flex-wrap items-center gap-1 border-b border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs",
  toolButton:
    "inline-flex cursor-pointer items-center justify-center rounded-md border-0 bg-transparent px-2 py-1 text-xs text-gray-900 hover:bg-[var(--dcf-harness-interactive-hover)] disabled:cursor-default disabled:opacity-50 dark:text-gray-100",
  zoomLabel: "min-w-12 text-center text-xs text-gray-600 dark:text-gray-300",
  frameHost: "flex min-h-0 flex-1 flex-col",
  frame: "min-h-0 w-full flex-1 border-0 bg-white",
  linkBar:
    "flex shrink-0 items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs",
  linkAddress: "min-w-0 flex-1 truncate text-gray-900 dark:text-gray-100",
  state: "p-2 text-xs text-gray-600 dark:text-gray-300",
  failure: "p-2 text-xs text-error-600 dark:text-error-400",
  actions: "flex flex-wrap gap-2 px-2 pb-2",
  actionButton:
    "inline-flex cursor-pointer items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 py-1 text-xs font-medium text-gray-900 hover:bg-[var(--dcf-harness-interactive-hover)] dark:text-gray-100",
  srOnly: "sr-only",
} as const satisfies IDcfHarnessFileFrameTheme;
