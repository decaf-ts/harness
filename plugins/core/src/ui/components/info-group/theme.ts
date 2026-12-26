/**
 * @module harness-core/ui/components/info-group/theme
 * @description Types and Tailwind class maps of a group of the session info box.
 */

/** Class slots of the group. */
export interface IHarnessInfoGroupTheme {
  readonly root: string;
  readonly title: string;
  readonly message: string;
  readonly retry: string;
}

/** Class slots of the rows a plugin draws inside a group. */
export interface IHarnessInfoRowTheme {
  readonly row: string;
  readonly label: string;
  readonly value: string;
  readonly mono: string;
  readonly muted: string;
  readonly link: string;
}

export const harnessInfoGroupTheme = {
  // The box that stacks the groups hides the line of the first one.
  root: "flex min-w-0 flex-col gap-1.5 border-t border-[var(--dcf-harness-color-border)] py-2.5",
  title: "m-0 text-xs font-medium text-[var(--dcf-harness-fg-muted)]",
  message: "flex flex-wrap items-center gap-2 text-[var(--dcf-harness-fg-muted)]",
  retry:
    "inline-flex min-h-6 cursor-pointer items-center rounded-md border-0 bg-transparent px-2 text-[var(--dcf-harness-fg)] underline hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
} as const satisfies IHarnessInfoGroupTheme;

export const harnessInfoRowTheme = {
  row: "flex min-w-0 items-baseline justify-between gap-3",
  label: "shrink-0 text-[var(--dcf-harness-fg-muted)]",
  value: "min-w-0 truncate text-right text-[var(--dcf-harness-fg)]",
  mono: "min-w-0 truncate text-right font-mono text-xs text-[var(--dcf-harness-fg)]",
  muted: "text-xs text-[var(--dcf-harness-fg-muted)]",
  link: "inline-flex min-h-6 cursor-pointer items-center rounded text-[var(--dcf-harness-fg)] underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
} as const satisfies IHarnessInfoRowTheme;
