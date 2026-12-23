/** Class slots of the providers screen: only what the library components do not give. */
export interface IHarnessProvidersListTheme {
  readonly root: string;
  readonly heading: string;
  readonly title: string;
  readonly muted: string;
  readonly actions: string;
  readonly card: string;
  readonly side: string;
  readonly tabs: string;
  readonly tab: string;
  readonly tabName: string;
  readonly dot: Readonly<Record<"ready" | "missing" | "off", string>>;
  readonly panel: string;
  readonly header: string;
  readonly name: string;
  readonly menuAnchor: string;
  readonly menu: string;
  readonly item: string;
  readonly itemDanger: string;
  readonly divider: string;
  readonly success: string;
  readonly error: string;
  readonly footer: string;
  readonly pinned: string;
}

const ITEM =
  "flex w-full cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 py-1.5 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-logo)]";

/** Tailwind classes of the providers screen. */
export const harnessProvidersListTheme = {
  root: "flex w-full flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  heading: "flex flex-wrap items-end justify-between gap-3",
  title: "m-0 text-2xl font-semibold",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  actions: "flex flex-wrap items-center gap-2",
  card: "flex min-h-96 flex-col overflow-visible! md:flex-row",
  side: "border-b border-[var(--dcf-harness-color-border)] p-3 md:w-56 md:shrink-0 md:border-r md:border-b-0",
  tabs: "flex flex-col gap-1",
  tab: `${ITEM} justify-between border border-transparent aria-selected:border-[var(--dcf-harness-color-border)] aria-selected:bg-[var(--dcf-harness-interactive-hover)]`,
  tabName: "min-w-0 truncate",
  dot: {
    ready: "size-2 shrink-0 rounded-full bg-success-600",
    missing: "size-2 shrink-0 rounded-full bg-warning-500",
    off: "size-2 shrink-0 rounded-full bg-gray-400 dark:bg-gray-500",
  },
  panel: "flex min-w-0 flex-1 flex-col gap-4 p-4 md:p-6",
  header: "flex flex-wrap items-center gap-2",
  name: "m-0 min-w-0 flex-1 truncate text-base font-semibold",
  menuAnchor: "relative",
  menu: "absolute top-full right-0 z-40 mt-1 flex w-44 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 [box-shadow:var(--dcf-harness-shadow-popover)]",
  item: `${ITEM} text-[var(--dcf-harness-fg)]`,
  itemDanger: `${ITEM} text-[var(--dcf-harness-color-text-danger)]`,
  divider: "my-1 h-px bg-[var(--dcf-harness-color-border)]",
  success: "m-0 text-xs text-[var(--dcf-harness-color-text-success)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  footer: "flex w-full flex-wrap items-center justify-end gap-2",
  pinned: "mt-3 mb-0 flex max-h-48 list-disc flex-col gap-1 overflow-y-auto pl-5 text-sm",
} as const satisfies IHarnessProvidersListTheme;
