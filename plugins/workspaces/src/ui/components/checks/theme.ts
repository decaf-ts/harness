/**
 * @module harness-workspaces/ui/components/checks/theme
 * @description Tailwind class map of the Checks section of the settings.
 */
import type { CheckRunResult } from "@decaf-ts/harness-core/ui/common";

/** Class slots of the Checks section. */
export interface IHarnessWorkspacesChecksTheme {
  /** A muted line of the section (the text over the cards and the helpers of a window). */
  readonly hint: string;
  /** The facts of a check under its command. */
  readonly meta: string;
  /** The body of a window. */
  readonly modalBody: string;
  /** One field of the window: label, control, help and error one under the other. */
  readonly field: string;
  /** The message of one field of the window. */
  readonly fieldError: string;
  /** The row of Run all or Stop at the end of the checks card. */
  readonly actions: string;
}

const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the Checks section. */
export const workspacesChecksTheme = {
  hint: `m-0 ${muted}`,
  meta: `m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 ${muted}`,
  modalBody: "flex flex-col gap-3",
  field: "flex flex-col gap-1.5",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
  actions: "flex flex-wrap justify-end gap-2",
} as const satisfies IHarnessWorkspacesChecksTheme;

/** Color of the badge of a result, by the result of its last run. */
export type WorkspacesCheckResultColor = "primary" | "success" | "error" | "warning" | "light";

/** Color of the badge of each result of a check. */
export const workspacesChecksResultColors = {
  running: "primary",
  pass: "success",
  fail: "error",
  timeout: "warning",
  stopped: "light",
} as const satisfies Record<CheckRunResult, WorkspacesCheckResultColor>;
