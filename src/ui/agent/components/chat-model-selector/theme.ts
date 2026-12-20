/** Utility classes used by the two-level model and effort selector. */
export interface IChatModelSelectorTheme {
  readonly root: string;
  readonly trigger: string;
  readonly compactGroup: string;
  readonly compactTrigger: string;
  readonly label: string;
  readonly current: string;
  readonly placeholder: string;
  readonly panel: string;
  readonly header: string;
  readonly back: string;
  readonly backIcon: string;
  readonly paneTitle: string;
  readonly row: string;
  readonly rowCheck: string;
  readonly rowLabel: string;
  readonly rowValue: string;
  readonly optionLabel: string;
  readonly group: string;
  readonly groupTitle: string;
  readonly searchField: string;
  readonly list: string;
  readonly empty: string;
  readonly emptyState: string;
  readonly panelTrigger: string;
  readonly panelTriggerMark: string;
  readonly panelTriggerMarkImage: string;
  readonly panelTriggerName: string;
  readonly panelTriggerEffort: string;
  readonly panelPopover: string;
  readonly panelSearchWrap: string;
  readonly panelSearchField: string;
  readonly panelSearchGlyph: string;
  readonly panelTray: string;
  readonly panelTrayScroll: string;
  readonly trayMark: string;
  readonly trayMarkActive: string;
  readonly trayMarkImage: string;
  readonly trayManage: string;
  readonly trayManageGlyph: string;
  readonly panelDivider: string;
  readonly panelList: string;
  readonly panelRow: string;
  readonly panelRowName: string;
  readonly panelRowTag: string;
  readonly panelStarButton: string;
  readonly panelStarButtonFilled: string;
  readonly panelStarGlyph: string;
  readonly panelStarGlyphFilled: string;
  readonly panelSettingRow: string;
  readonly panelSettingLabel: string;
  readonly panelSettingValue: string;
  readonly panelChevron: string;
  readonly panelToggleSwitch: string;
  readonly panelToggleOn: string;
  readonly panelToggleOff: string;
  readonly panelToggleKnob: string;
  readonly panelAutoCompactRow: string;
  readonly panelAutoCompactLabel: string;
  readonly panelSegments: string;
  readonly panelSegment: string;
  readonly panelSegmentActive: string;
}

export const chatModelSelectorTheme = {
  root: 'dcf-chat-model-selector relative inline-flex flex-col',
  trigger:
    'inline-flex h-10 items-center gap-2 rounded-lg bg-gray-100 px-3 text-sm font-semibold text-gray-700 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-gray-200 focus-visible:ring-3 focus-visible:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:ring-primary-400/30 forced-colors:forced-color-adjust-auto',
  compactGroup: 'inline-flex items-center gap-1',
  compactTrigger:
    'inline-flex size-9 items-center justify-center rounded-lg text-gray-500 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-3 focus-visible:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white',
  label: 'sr-only',
  current: 'max-w-40 truncate whitespace-nowrap text-gray-700 dark:text-gray-100',
  placeholder: 'max-w-40 truncate whitespace-nowrap text-gray-600 dark:text-gray-400',
  panel:
    'absolute bottom-full left-0 z-40 mb-1 flex max-h-80 w-72 flex-col gap-2 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:shadow-none',
  header: 'flex items-center border-b border-gray-200 pb-1 dark:border-gray-700',
  back: 'inline-flex min-h-8 items-center gap-2 rounded-md px-2 text-xs font-semibold text-gray-700 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-gray-100 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:ring-primary-400/30 forced-colors:forced-color-adjust-auto',
  backIcon: 'inline-flex h-4 w-5 shrink-0 items-center justify-center',
  paneTitle: 'text-left text-xs font-semibold text-gray-700 dark:text-gray-100',
  row: 'inline-flex min-h-9 w-full items-center gap-2 rounded-md bg-transparent px-2 text-left text-sm text-gray-800 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-gray-100 focus-visible:ring-3 focus-visible:ring-primary-500/20 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:ring-primary-400/30 forced-colors:forced-color-adjust-auto',
  rowCheck: 'inline-flex h-4 w-5 shrink-0 items-center justify-center',
  rowLabel: 'text-xs font-medium text-gray-700 dark:text-gray-300',
  rowValue:
    'ml-auto truncate text-right text-xs font-semibold text-gray-800 dark:text-gray-100',
  optionLabel:
    'min-w-0 flex-1 truncate text-left text-xs font-semibold text-gray-800 dark:text-gray-100',
  group: 'flex flex-col gap-1',
  groupTitle:
    'pl-9 pr-2 pt-1 text-left text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400',
  searchField: 'w-full',
  list: 'flex max-h-52 flex-col gap-1 overflow-y-auto',
  empty: 'p-2 text-center text-xs text-gray-600 dark:text-gray-400',
  emptyState: 'border-0 bg-transparent p-0 shadow-none',
  panelTrigger:
    'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-lg bg-transparent px-2 text-[13px] leading-none text-[var(--dcf-harness-fg)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/20 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  panelTriggerMark: 'inline-flex size-4 shrink-0 items-center justify-center',
  panelTriggerMarkImage: 'size-4 object-contain',
  panelTriggerName: 'min-w-0 max-w-[28ch] truncate whitespace-nowrap text-[var(--dcf-harness-fg)]',
  panelTriggerEffort: 'shrink-0 whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  panelPopover:
    'absolute bottom-full left-0 z-40 mb-1 flex w-64 flex-col gap-1 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[13px] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  panelSearchWrap: 'relative flex w-full items-center',
  panelSearchField:
    'h-9! w-full! rounded-lg! border-0! bg-[var(--dcf-harness-interactive-hover)]! pl-8! pr-3! text-[13px]! text-[var(--dcf-harness-fg)]! placeholder:text-[var(--dcf-harness-fg-muted)]! shadow-none! focus:ring-2! focus:ring-[var(--dcf-harness-color-brand-logo)]/20! focus:border-0! focus:outline-hidden! dark:bg-[var(--dcf-harness-interactive-hover)]! dark:text-[var(--dcf-harness-fg)]! dark:placeholder:text-[var(--dcf-harness-fg-muted)]! dark:border-0! dark:focus:ring-[var(--dcf-harness-color-brand-logo)]/20!',
  panelSearchGlyph:
    'pointer-events-none absolute left-2.5 top-1/2 z-10 inline-block size-3.5 -translate-y-1/2 bg-[var(--dcf-harness-fg-muted)] [mask-image:url(/assets/harness/icons/search.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  panelTray: 'flex items-center gap-1 px-0.5 py-0.5',
  panelTrayScroll: 'flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto',
  trayMark:
    'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md bg-transparent outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30',
  trayMarkActive:
    'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md bg-[var(--dcf-harness-interactive-active)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30',
  trayMarkImage: 'size-4 object-contain',
  trayManage:
    'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30',
  trayManageGlyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/sliders-horizontal.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  panelDivider: 'my-1 h-px w-full shrink-0 bg-[var(--dcf-harness-color-border-overlay)]',
  panelList: 'flex max-h-64 flex-col overflow-y-auto',
  panelRow:
    'group/row relative flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 text-left text-[13px] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)]',
  panelRowName: 'min-w-0 truncate',
  panelRowTag: 'ml-1 shrink-0 text-[10px] text-[var(--dcf-harness-fg-muted)]',
  panelStarButton:
    'ml-auto inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded bg-transparent text-[var(--dcf-harness-fg-muted)] opacity-0 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-[var(--dcf-harness-interactive-active)] focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30 group-hover/row:opacity-100 group-focus-within/row:opacity-100',
  panelStarButtonFilled:
    'ml-auto inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded bg-transparent text-[var(--dcf-harness-color-status-in-review)] opacity-100 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:bg-[var(--dcf-harness-interactive-active)] focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30',
  panelStarGlyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/star.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  panelStarGlyphFilled:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/star-filled.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  panelSettingRow:
    'flex h-9 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 text-[13px] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] disabled:cursor-not-allowed disabled:opacity-50',
  panelSettingLabel: 'text-[13px] text-[var(--dcf-harness-fg)]',
  panelSettingValue: 'ml-auto shrink-0 text-[13px] text-[var(--dcf-harness-fg-muted)]',
  panelChevron:
    'inline-block size-3.5 shrink-0 bg-[var(--dcf-harness-fg-muted)] [mask-image:url(/assets/harness/icons/chevron-right.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  panelToggleSwitch:
    'ml-auto inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30',
  panelToggleOn: 'justify-end bg-[var(--dcf-harness-color-primary)]',
  panelToggleOff: 'justify-start bg-[var(--dcf-harness-interactive-active)]',
  panelToggleKnob:
    'inline-block size-4 shrink-0 rounded-full bg-[var(--dcf-harness-color-bg-elevated)] [box-shadow:var(--dcf-harness-shadow-theme-xs)]',
  panelAutoCompactRow: 'flex h-9 shrink-0 items-center gap-2 px-2 text-[13px]',
  panelAutoCompactLabel: 'shrink-0 whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  panelSegments: 'ml-auto flex shrink-0 rounded-md bg-[var(--dcf-harness-interactive-active)] p-0.5',
  panelSegment:
    'inline-flex h-6 cursor-pointer items-center rounded bg-transparent px-2 text-xs text-[var(--dcf-harness-fg-muted)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] hover:text-[var(--dcf-harness-fg)] focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30 disabled:cursor-default',
  panelSegmentActive:
    'inline-flex h-6 cursor-default items-center rounded bg-[var(--dcf-harness-color-bg-settings-menu)] px-2 text-xs text-[var(--dcf-harness-fg)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] focus-visible:ring-2 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/30 disabled:cursor-default',
} as const satisfies IChatModelSelectorTheme;
