/**
 * @module harness-voice/ui/components/panel/theme
 * @description Classes of the desktop panel: the card, the two rows and their controls.
 */
export interface IVoicePanelTheme {
  readonly root: string;
  readonly header: string;
  readonly brandDot: string;
  readonly title: string;
  readonly rows: string;
  readonly row: string;
  readonly rowHead: string;
  readonly rowHeadOpen: string;
  readonly rowIcon: string;
  readonly rowLabel: string;
  readonly rowDot: string;
  readonly rowDotOn: string;
  readonly rowDotOff: string;
  readonly rowStatus: string;
  readonly rowChevron: string;
  readonly rowChevronOpen: string;
  readonly rowBody: string;
  readonly controls: string;
  readonly control: string;
  readonly controlLabel: string;
  readonly segment: string;
  readonly segmentActive: string;
  readonly selectButton: string;
  readonly list: string;
  readonly option: string;
  readonly optionActive: string;
  readonly hotkeyRow: string;
  readonly hotkeyInput: string;
  readonly backendValue: string;
  readonly error: string;
  readonly keyTaken: string;
  readonly footer: string;
  readonly quitButton: string;
}

/** Theme of the desktop panel; the palette is always the dark harness palette. */
export const voicePanelTheme = {
  root: "dcf-palette-dark fixed left-0 top-0 z-10 flex h-screen w-screen flex-col overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] shadow-lg",
  header: "flex flex-none items-center gap-2 px-3.5 pt-2.5 pb-2",
  brandDot: "size-2.5 shrink-0 rounded-full bg-[var(--dcf-harness-color-brand-primary)]",
  title: "text-[11px] font-semibold tracking-wider text-[var(--dcf-harness-fg-muted)]",
  rows: "min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2.5",
  row: "mb-1",
  rowHead: "flex min-h-[38px] w-full cursor-pointer items-center gap-2.5 rounded-md bg-[var(--dcf-harness-bg-2)] px-2.5 py-1 text-left transition-colors hover:bg-[var(--dcf-harness-bg-1)]",
  rowHeadOpen: "rounded-b-sm",
  rowIcon: "shrink-0 text-[var(--dcf-harness-fg)]",
  rowLabel: "min-w-0 flex-1 truncate text-[13px]",
  rowDot: "size-1.5 shrink-0 rounded-full",
  rowDotOn: "bg-[var(--dcf-harness-color-success)]",
  rowDotOff: "bg-[var(--dcf-harness-fg-muted)]",
  rowStatus: "max-w-24 shrink-0 truncate text-[11px] text-[var(--dcf-harness-fg-muted)]",
  rowChevron: "shrink-0 text-[var(--dcf-harness-fg-muted)] transition-transform",
  rowChevronOpen: "rotate-90",
  rowBody: "rounded-b-md bg-[var(--dcf-harness-bg-1)]",
  controls: "flex flex-col gap-2.5 px-3 pt-2.5 pb-3",
  control: "flex min-h-[26px] items-center gap-2",
  controlLabel: "flex-1 text-xs text-[var(--dcf-harness-fg-muted)]",
  segment: "rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-[11px] text-[var(--dcf-harness-fg-muted)]",
  segmentActive: "rounded-md border border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-color-brand-primary)] px-2 py-1 text-[11px] text-white",
  selectButton: "max-w-[150px] truncate rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2 py-1 text-left text-xs text-[var(--dcf-harness-fg)]",
  list: "max-h-36 w-full overflow-y-auto rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-1",
  option: "block w-full truncate rounded px-2 py-1 text-left text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-bg-2)]",
  optionActive: "bg-[var(--dcf-harness-bg-2)] font-medium",
  hotkeyRow: "flex items-center gap-1.5",
  hotkeyInput: "w-full max-w-[74px] text-center",
  backendValue: "text-[11px] text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs text-[var(--dcf-harness-color-danger)]",
  keyTaken: "m-0 text-xs text-[var(--dcf-harness-color-warning)]",
  footer: "flex flex-none items-center justify-center border-t border-[var(--dcf-harness-color-border)] px-3 pt-1.5 pb-2.5",
  quitButton: "size-7 min-h-0 p-0",
} as const satisfies IVoicePanelTheme;
