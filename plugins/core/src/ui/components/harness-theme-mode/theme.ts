/**
 * @module harness-core/ui/components/harness-theme-mode/theme
 * @description Tailwind class map and options of the light / dark / system button group.
 */
import type { ThemeMode } from "../../theme/theme-mode.service";

/** One button of the group. */
export interface IHarnessThemeModeOption {
  readonly mode: ThemeMode;
  /** Tabler icon name. */
  readonly icon: string;
}

/** Buttons in display order. */
export const HARNESS_THEME_MODE_OPTIONS: readonly IHarnessThemeModeOption[] = [
  { mode: "light", icon: "sun" },
  { mode: "dark", icon: "moon" },
  { mode: "system", icon: "device-desktop" },
];

/**
 * @description Class slots of the button group
 * @interface IHarnessThemeModeTheme
 * @property {string} group - Buttons in a row.
 * @property {string} groupCollapsed - Buttons in a column, for the collapsed rail.
 * @property {string} option - Button of a mode that is not selected.
 * @property {string} optionActive - Button of the selected mode.
 * @property {string} optionCollapsed - `option` in the collapsed rail.
 * @property {string} optionActiveCollapsed - `optionActive` in the collapsed rail.
 * @memberOf module:harness-core/ui/components/harness-theme-mode/theme
 */
export interface IHarnessThemeModeTheme {
  readonly group: string;
  readonly groupCollapsed: string;
  readonly option: string;
  readonly optionActive: string;
  readonly optionCollapsed: string;
  readonly optionActiveCollapsed: string;
}

/**
 * @description Theme of the button group
 * @const harnessThemeModeTheme
 * @type {IHarnessThemeModeTheme}
 * @memberOf module:harness-core/ui/components/harness-theme-mode/theme
 */
export const harnessThemeModeTheme = {
  group: "flex",
  groupCollapsed: "flex flex-col items-center gap-1",
  option:
    "dcf-touch-target inline-flex flex-1 shrink-0 cursor-pointer items-center justify-center rounded-md p-1.5 text-xs font-medium text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  optionActive:
    "dcf-touch-target inline-flex flex-1 shrink-0 cursor-pointer items-center justify-center rounded-md bg-[var(--dcf-harness-interactive-active)] p-1.5 text-xs font-semibold text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  optionCollapsed:
    "dcf-touch-target inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  optionActiveCollapsed:
    "dcf-touch-target inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
} as const satisfies IHarnessThemeModeTheme;
