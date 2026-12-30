/**
 * @module harness-git/ui/components/changes/theme
 * @description Tailwind class map of the changes tab.
 */

import type { DcfButtonComponent, DcfTabComponent } from "@decaf-ts/for-angular";

/** Class slots of the changes tab. */
export interface IHarnessGitChangesTheme {
  readonly root: string;
  readonly lensRow: string;
  readonly lenses: string;
  readonly scroll: string;
  readonly row: string;
  readonly label: string;
  readonly grow: string;
  readonly tabs: string;
  readonly commitBox: string;
  readonly commitRow: string;
  readonly messageField: string;
  readonly previewHost: string;
  readonly section: string;
  readonly sectionHeader: string;
  readonly sectionToggle: string;
  readonly bandToggle: string;
  readonly bandAction: string;
  readonly link: string;
  readonly empty: string;
  readonly error: string;
  readonly treeRow: string;
  readonly treeRowSelected: string;
  readonly treeMain: string;
  readonly name: string;
  readonly letter: string;
  readonly added: string;
  readonly removed: string;
  readonly logRow: string;
  readonly logLine: string;
  readonly logMeta: string;
  readonly refBadge: string;
  readonly details: string;
  readonly message: string;
  readonly footer: string;
}

export const harnessGitChangesTheme = {
  root: "flex h-full min-h-0 w-full flex-col text-xs text-[var(--dcf-harness-fg)]",
  // As tall as the refresh button, so that nothing moves on the Session side, which has none.
  lensRow: "flex min-h-[calc(var(--dcf-control-height)+0.5rem)] shrink-0 items-center justify-between gap-2 px-2",
  lenses: "flex gap-1",
  // The list keeps a few rows when the preview below is taller than what is left.
  // No scrollbar: it takes 10px of the width once the list overflows, and the dividers stop there.
  scroll: "min-h-24 flex-1 overflow-auto overscroll-contain [scrollbar-width:none]!",
  row: "flex flex-wrap items-center gap-2 px-2 py-1",
  label: "shrink-0 text-[var(--dcf-harness-fg-muted)]",
  grow: "min-w-0 flex-1",
  tabs: "mt-1 border-t border-[var(--dcf-harness-color-border)]",
  // The section spacing without its divider: the tab list above draws one.
  commitBox: "py-1",
  commitRow: "flex flex-wrap items-center justify-end gap-2 px-2 py-1",
  // Its own line: beside the two buttons it is too narrow to read at the default panel width.
  messageField: "min-w-0 basis-full",
  previewHost: "flex min-h-0 flex-col",
  section: "border-t border-[var(--dcf-harness-color-border)] py-1",
  sectionHeader: "flex items-center gap-2 px-2",
  sectionToggle:
    "flex min-w-0 flex-1 cursor-pointer items-center gap-2 bg-transparent py-1 text-left text-[length:calc(var(--dcf-font-size)*11/14)] uppercase text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  // The header buttons keep 4px of padding for hover and focus; the margin puts their text on the inset.
  bandToggle: "-ml-1 min-w-0 flex-1",
  bandAction: "-mr-1 shrink-0",
  link: "cursor-pointer bg-transparent text-primary-700 hover:underline disabled:opacity-50 dark:text-primary-300",
  empty: "px-2 py-1 text-[var(--dcf-harness-fg-muted)]",
  error: "px-2 py-1 break-words whitespace-pre-wrap text-[var(--dcf-harness-color-text-danger)]",
  treeRow: "flex items-center gap-1 pr-1 pl-[calc(0.5rem+var(--dcf-git-level)*0.75rem)] hover:bg-[var(--dcf-harness-interactive-hover)]",
  treeRowSelected: "bg-[var(--dcf-harness-interactive-hover)]",
  treeMain:
    "flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 bg-transparent py-1 text-left text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  name: "min-w-0 flex-1 truncate",
  letter: "w-4 shrink-0 rounded text-center font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)] bg-[var(--dcf-harness-interactive-hover)]",
  added: "shrink-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-emerald-700 dark:text-emerald-400",
  removed: "shrink-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-red-700 dark:text-red-400",
  logRow:
    "flex w-full min-w-0 cursor-pointer flex-col bg-transparent px-2 py-1 text-left text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  logLine: "flex min-w-0 items-center gap-2",
  logMeta: "flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  refBadge: "shrink-0 rounded border border-[var(--dcf-harness-color-border)] px-1",
  details: "flex flex-col gap-1 border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-3 py-2",
  message: "m-0 max-h-32 overflow-auto font-mono text-[length:calc(var(--dcf-font-size)*11/14)] whitespace-pre-wrap",
  footer: "flex justify-between gap-2 border-t border-[var(--dcf-harness-color-border)] px-3 py-1 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessGitChangesTheme;

/** Tab slots changed here: the list keeps the inset of the sections and the panel has none. */
export const harnessGitTabTheme = {
  tabList: () =>
    "flex flex-row items-center gap-2 overflow-x-auto overflow-y-clip border-b border-[var(--dcf-harness-color-border)] px-2",
  panel: "min-w-0 text-[var(--dcf-harness-fg)]",
} satisfies NonNullable<ReturnType<DcfTabComponent["theme"]>>;

/**
 * Overrides of the library select for the repository selector of the Changes tab. The dropdown
 * is a flex column capped at 20rem (320 px) or what the window leaves, so it fits the narrow
 * side panel instead of growing to the viewport; the list is the only part that shrinks and
 * scrolls, under the fixed filter field, and a long repository name is cut with an ellipsis.
 * When the library overlay clamps the panel to the space under the trigger, the list shrinks
 * instead of the whole panel scrolling, so the filter field stays in view.
 * ponytail: the slots repeat the library select strings because mergeTheme replaces a slot whole;
 * drop the copies when the override is no longer needed.
 */
export const harnessGitRepositorySelectTheme = {
  dropdown:
    "absolute left-0 z-40 flex w-max min-w-full max-w-[min(20rem,calc(100vw-1rem))] max-h-[min(20rem,calc(100dvh-8rem))] flex-col bg-white rounded-lg shadow-lg border border-gray-200 top-full dark:bg-gray-900 dark:border-gray-700 forced-colors:border-[CanvasText]",
  list: "flex min-h-0 flex-1 flex-col overflow-y-auto py-1",
  option:
    "min-h-(--dcf-control-height) w-full cursor-pointer px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center justify-between [&>span]:min-w-0 [&>span]:truncate",
} as const;

/** Small button in the header of a band: the preset with less side padding and the header text size. */
export const harnessGitHeaderButtonTheme = {
  size: {
    small: "h-[calc(var(--dcf-control-height)-0.5rem)] px-1 text-[length:calc(var(--dcf-font-size)*11/14)]",
  } as NonNullable<NonNullable<ReturnType<DcfButtonComponent["theme"]>>["size"]>,
} satisfies NonNullable<ReturnType<DcfButtonComponent["theme"]>>;
