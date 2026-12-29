/**
 * @module harness-workspaces/ui/components/archived/theme
 * @description Tailwind class map of the Archived conversations section of the settings.
 */

/** Class slots of the archived conversations section. */
export interface IHarnessWorkspacesArchivedTheme {
  /** Column of the groups, one card each. */
  readonly root: string;
  /** Heading around the first row of a card. */
  readonly heading: string;
  /** The first row of a card, a button as wide as the card with the inset of a settings row. */
  readonly toggle: string;
  /** Name of the workspace. */
  readonly name: string;
  /** How many conversations it has, at the right. */
  readonly count: string;
  /** What the first row opens, under a line. */
  readonly region: string;
  /** Last activity under the title of a row. */
  readonly meta: string;
  /** Show more, the wait and the failure, after the rows. */
  readonly state: string;
}

/** Theme of the archived conversations section. */
export const workspacesArchivedTheme = {
  root: "flex w-full flex-col gap-3",
  heading: "m-0",
  toggle: "h-auto! px-6! py-4!",
  name: "min-w-0 truncate text-left",
  count: "ml-auto shrink-0 text-xs font-normal text-gray-500 dark:text-gray-400",
  region: "border-t border-[var(--dcf-harness-color-border)]",
  meta: "m-0 text-xs text-gray-500 dark:text-gray-400",
  state: "px-6 py-4",
} as const satisfies IHarnessWorkspacesArchivedTheme;
