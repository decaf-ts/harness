/**
 * @module harness-workspaces/ui/components/first/theme
 * @description Tailwind class slots of the first-workspace screen.
 */

/** Tailwind class slots of the first-workspace screen. */
export interface IHarnessWorkspacesFirstTheme {
  readonly root: string;
}

/** Tailwind classes of the first-workspace screen. */
export const harnessWorkspacesFirstTheme = {
  root: "flex h-full w-full flex-col items-center justify-center gap-4 p-6",
} as const satisfies IHarnessWorkspacesFirstTheme;
