/** Tailwind class slots of the file editor. */
export interface IDcfHarnessFileEditorTheme {
  readonly root: string;
  readonly bar: string;
  readonly toggle: string;
  readonly toggleOn: string;
  readonly spacer: string;
  readonly state: string;
  readonly stateLine: string;
  readonly srOnly: string;
  readonly save: string;
  readonly host: string;
  readonly preview: string;
  readonly frame: string;
  readonly quote: string;
}

export const dcfHarnessFileEditorTheme = {
  root: "relative flex min-h-0 flex-1 flex-col",
  bar: "flex min-w-0 shrink-0 flex-wrap items-center gap-1 border-b border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs",
  toggle:
    "cursor-pointer rounded border-0 bg-transparent px-2 py-1 text-gray-600 hover:bg-[var(--dcf-harness-interactive-hover)] dark:text-gray-300",
  toggleOn:
    "cursor-pointer rounded border-0 bg-[var(--dcf-harness-interactive-active)] px-2 py-1 text-gray-900 dark:text-gray-100",
  spacer: "flex-1",
  state: "shrink-0 text-gray-600 dark:text-gray-300",
  stateLine: "order-last basis-full text-gray-600 dark:text-gray-300",
  srOnly: "sr-only",
  save: "inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gray-900 hover:bg-[var(--dcf-harness-interactive-hover)] disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-100",
  host: "min-h-0 flex-1 overflow-hidden",
  preview: "flex min-h-0 flex-1 flex-col overflow-auto",
  frame: "h-full w-full flex-1 border-0 bg-white",
  quote:
    "absolute left-[min(var(--dcf-quote-x),calc(100%-11rem))] top-[calc(var(--dcf-quote-y)+2rem)] z-10 cursor-pointer whitespace-nowrap rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-1 text-xs text-gray-900 shadow dark:text-gray-100",
} as const satisfies IDcfHarnessFileEditorTheme;
