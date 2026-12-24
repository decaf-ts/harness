/**
 * @module harness-genui/ui/helpers/terminal-classes
 * @description The classes of the terminal look, shared by the themes of the generated UI.
 * @summary Copied from `terminalApprovalTheme` of `@decaf-ts/for-angular/terminal`, which the library does not
 * export, without its hook names. Change them when that theme changes.
 */

/**
 * @description Class strings of the terminal approval card.
 * @property {string} root - Frame of a card: bordered, no fill.
 * @property {string} ink - Text colour of the card.
 * @property {string} title - Card title.
 * @property {string} block - Monospace block inside the card.
 * @property {string} muted - Muted text.
 * @property {string} option - One flat row of a choice list.
 * @property {string} optionSelected - Highlight of the picked row.
 * @const terminalClasses
 */
export const terminalClasses = {
  root: "rounded-lg border border-gray-200 px-4 py-3 dark:border-gray-700",
  ink: "text-gray-900 dark:text-white",
  title: "m-0 font-semibold text-gray-900 dark:text-white",
  block:
    "rounded-md border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white",
  muted: "text-gray-500 dark:text-gray-400",
  option:
    "flex w-full min-w-0 cursor-pointer flex-wrap items-center gap-2 rounded-sm min-h-(--dcf-control-height) px-2 py-1 text-left text-gray-900 transition-colors hover:bg-gray-100 focus-visible:bg-primary-50 focus-within:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 motion-reduce:transition-none dark:text-white dark:hover:bg-white/[0.05] dark:focus-visible:bg-primary-500/15 dark:focus-within:bg-primary-500/15 dark:focus-visible:outline-primary-400",
  optionSelected: "bg-primary-50! dark:bg-primary-500/15!",
} as const;
