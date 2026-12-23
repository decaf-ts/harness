/**
 * @module harness-git/ui/components/diff/theme
 * @description Tailwind class map of the diff pane.
 */
import type { TokenType } from "../../helpers/diff-highlight";

/** Class slots of the diff pane. */
export interface IHarnessGitDiffTheme {
  readonly pane: string;
  readonly tab: string;
  readonly head: string;
  readonly badge: string;
  readonly title: string;
  readonly added: string;
  readonly removed: string;
  readonly body: string;
  readonly message: string;
  readonly error: string;
  readonly file: string;
  readonly filePath: string;
  readonly fileTag: string;
  readonly fold: string;
  readonly block: string;
  readonly note: string;
  readonly line: string;
  readonly lineNumber: string;
  readonly frame: string;
  readonly changed: string;
  readonly tokens: Readonly<Record<TokenType, string>>;
}

export const harnessGitDiffTheme = {
  pane: "flex min-h-0 shrink flex-col border-t border-[var(--dcf-harness-color-border)]",
  tab: "flex h-full min-h-0 w-full flex-col",
  head: "flex min-h-9 flex-wrap items-center gap-1 border-b border-[var(--dcf-harness-color-border)] px-2 py-1",
  badge: "shrink-0 rounded border border-[var(--dcf-harness-color-border)] px-1.5 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  title: "min-w-32 flex-1 truncate font-mono text-xs text-[var(--dcf-harness-fg)]",
  added: "shrink-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-emerald-700 dark:text-emerald-400",
  removed: "shrink-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-red-700 dark:text-red-400",
  body: "min-h-0 flex-1 overflow-auto overscroll-contain text-xs",
  message: "p-3 text-[var(--dcf-harness-fg-muted)]",
  error: "p-3 text-[var(--dcf-harness-color-text-danger)]",
  file: "flex w-full cursor-pointer items-center gap-2 bg-transparent px-2 py-1 text-left text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-default",
  filePath: "min-w-0 flex-1 truncate font-mono",
  fileTag: "shrink-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  fold: "mx-1 my-0.5 block w-[calc(100%-0.5rem)] cursor-pointer rounded bg-[var(--dcf-harness-interactive-hover)] px-2 py-0.5 text-left text-[var(--dcf-harness-fg-muted)] disabled:cursor-default",
  block: "block rounded-none! border-0!",
  note: "px-2 text-[length:calc(var(--dcf-font-size)*11/14)] italic text-[var(--dcf-harness-fg-muted)]",
  line: "flex gap-2 px-2 font-mono leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre",
  lineNumber: "w-9 shrink-0 text-right text-[var(--dcf-harness-fg-muted)] select-none",
  frame: "h-full w-full border-0 bg-white",
  changed: "rounded-sm bg-amber-200/70 dark:bg-amber-500/30",
  tokens: {
    plain: "",
    comment: "italic text-[var(--dcf-harness-code-comment)]",
    string: "text-[var(--dcf-harness-code-string)]",
    number: "text-[var(--dcf-harness-code-number)]",
    keyword: "font-semibold text-[var(--dcf-harness-code-keyword)]",
    type: "text-[var(--dcf-harness-code-title)]",
    function: "text-[var(--dcf-harness-code-title)]",
    macro: "text-[var(--dcf-harness-code-keyword)]",
  },
} as const satisfies IHarnessGitDiffTheme;
