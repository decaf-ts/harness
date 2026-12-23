/**
 * @module harness-browser/ui/components/chrome-install/theme
 * @description Tailwind class map of the no-chrome screen.
 * @summary It continues the blocked notice of the browser panel, whose title, text and button
 * classes it reuses.
 */
import { browserPanelTheme } from "../panel/theme.js";

/**
 * @description Class slots of the no-chrome screen.
 * @interface IHarnessBrowserChromeInstallTheme
 * @property {string} root - centred column that scrolls when the panel is short
 * @property {string} icon - browser icon above the title
 * @property {string} title - notice title
 * @property {string} text - explanations and the confirmation line
 * @property {string} actions - row of the main actions
 * @property {string} download - main action
 * @property {string} cancel - secondary action
 * @property {string} progress - status label and progress bar
 * @property {string} status - label of the running step
 * @property {string} failure - failure message
 * @property {string} libraries - system-libraries command and its explanation
 * @property {string} advanced - fold with the manual instructions
 * @property {string} summary - header of the fold
 * @property {string} fold - content of the fold
 * @property {string} command - one command with its copy button
 * @property {string} code - command text
 * @property {string} copy - copy button
 * @memberOf module:harness-browser/ui/components/chrome-install/theme
 */
export interface IHarnessBrowserChromeInstallTheme {
  readonly root: string;
  readonly icon: string;
  readonly title: string;
  readonly text: string;
  readonly actions: string;
  readonly download: string;
  readonly cancel: string;
  readonly progress: string;
  readonly status: string;
  readonly failure: string;
  readonly libraries: string;
  readonly advanced: string;
  readonly summary: string;
  readonly fold: string;
  readonly command: string;
  readonly code: string;
  readonly copy: string;
}

const disabled = "disabled:cursor-default disabled:opacity-40";
const text = "text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-600 dark:text-gray-300";

/**
 * @description Theme class map of the no-chrome screen.
 * @const harnessBrowserChromeInstallTheme
 * @type {IHarnessBrowserChromeInstallTheme}
 * @memberOf module:harness-browser/ui/components/chrome-install/theme
 */
export const harnessBrowserChromeInstallTheme = {
  root: "m-auto flex w-full max-w-[420px] flex-col items-center gap-2 p-6 text-center",
  icon: "text-gray-500 dark:text-gray-400",
  title: "text-sm leading-[calc(var(--dcf-font-size)*20/14)] font-medium text-gray-900 dark:text-white",
  text: `${text} text-pretty`,
  actions: "mt-1 flex flex-wrap justify-center gap-2",
  download: `${browserPanelTheme.cardButtonPrimary} ${disabled}`,
  cancel: `${browserPanelTheme.cardButton} ${disabled}`,
  progress: "mt-1 flex w-full flex-col gap-1.5",
  status: text,
  failure: "text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-error-600 dark:text-error-400",
  libraries: "mt-1 flex w-full flex-col gap-2 text-left",
  advanced: "mt-3 w-full border-t border-gray-200 pt-3 text-left dark:border-gray-700",
  summary: `cursor-pointer rounded text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-100 dark:focus-visible:outline-primary-400`,
  fold: "mt-2 flex flex-col gap-2",
  command:
    "flex min-w-0 items-start gap-1 rounded-md border border-gray-200 bg-gray-50 py-1 pl-2.5 pr-1 dark:border-gray-700 dark:bg-white/[0.04]",
  code: "min-w-0 flex-1 py-1 font-mono text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*16/14)] break-words whitespace-pre-wrap text-gray-900 dark:text-gray-100",
  copy: browserPanelTheme.toolButton,
} as const satisfies IHarnessBrowserChromeInstallTheme;
