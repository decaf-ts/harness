/**
 * @module harness-browser/ui/components/panel/theme
 * @description Tailwind class map of the browser panel.
 * @summary Colours use the harness palette with `dark:` pairs, or the harness tokens.
 */

/**
 * @description Tailwind class slots rendered by the browser panel.
 * @interface IBrowserPanelTheme
 * @memberOf module:harness-browser/ui/theme
 */
import type { BrowserZoomChoice } from "../../../shared/constants.js";

export interface IBrowserPanelTheme {
  readonly root: string;
  readonly tabs: string;
  readonly tabsList: string;
  readonly tab: string;
  readonly tabPill: string;
  readonly tabPillActive: string;
  readonly tabIcon: string;
  readonly tabLabel: string;
  readonly tabClose: string;
  readonly toolbar: string;
  readonly toolButton: string;
  readonly toolButtonActive: string;
  readonly toolButtonWithDot: string;
  readonly addressWrap: string;
  readonly addressInput: string;
  readonly agent: string;
  readonly viewport: string;
  readonly field: string;
  readonly select: string;
  readonly deviceInput: string;
  readonly toolLabel: string;
  readonly message: string;
  readonly blocked: string;
  readonly blockedTitle: string;
  readonly blockedDesc: string;
  readonly blockedActions: string;
  readonly blockedButton: string;
  readonly stage: string;
  readonly stageDevice: string;
  readonly canvas: string;
  readonly canvasDevice: string;
  readonly canvasDeviceFit: string;
  readonly canvasZoom: Readonly<Record<BrowserZoomChoice, string>>;
  readonly cursor: Readonly<Record<string, string>>;
  readonly startHint: string;
  readonly selectList: string;
  readonly selectOption: string;
  readonly selectOptionSelected: string;
  readonly overlay: string;
  readonly overlayCard: string;
  readonly overlayActions: string;
  readonly dialogInput: string;
  readonly cardButton: string;
  readonly cardButtonPrimary: string;
  readonly menu: string;
  readonly menuEnd: string;
  readonly menuLabel: string;
  readonly menuItem: string;
  readonly menuCheck: string;
  readonly modalOverlay: string;
  readonly modalPanel: string;
  readonly modalHeader: string;
  readonly modalTitle: string;
  readonly modalBody: string;
  readonly modalClose: string;
  readonly permHead: string;
  readonly permSection: string;
  readonly permNote: string;
  readonly permRow: string;
  readonly permCellLabel: string;
  readonly permCellControl: string;
  readonly permIcon: string;
  readonly permLabel: string;
  readonly permFail: string;
  readonly permDesc: string;
  readonly permLoading: string;
  readonly permSelect: string;
}

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const toolButtonBase =
  "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent p-0 text-gray-700 hover:bg-gray-100 disabled:cursor-default disabled:opacity-40 dark:text-gray-200 dark:hover:bg-white/[0.06]";

/**
 * @description Theme class map of the browser panel.
 * @const browserPanelTheme
 * @type {IBrowserPanelTheme}
 * @memberOf module:harness-browser/ui/theme
 */
export const browserPanelTheme = {
  root: "dcf-browser flex h-full min-h-0 w-full min-w-0 flex-1 flex-col text-gray-900 dark:text-gray-100",
  tabs: "flex min-w-0 flex-none items-center gap-1 border-y border-gray-200 px-2 py-[7px] dark:border-gray-700",
  tabsList:
    "flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] hover:[scrollbar-width:thin]",
  tab: "flex min-w-0 max-w-60 flex-[1_1_auto] items-center gap-[2px]",
  tabPill: `flex h-[30px] min-w-0 flex-[1_1_auto] items-center gap-[7px] rounded-full border-0 bg-transparent px-1 pl-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] font-medium text-gray-900 hover:bg-gray-100 ${focusRing} dark:text-gray-100 dark:hover:bg-white/[0.06]`,
  tabPillActive:
    "flex h-[30px] min-w-0 flex-[1_1_auto] items-center gap-[7px] rounded-full border-0 bg-transparent px-1 pl-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] font-medium text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-100 dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400",
  tabIcon: "flex-none",
  tabLabel: "min-w-0 flex-[0_1_auto] overflow-hidden text-ellipsis whitespace-nowrap",
  tabClose: `inline-flex size-[22px] flex-none cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent p-0 text-gray-500 hover:text-gray-900 ${focusRing} dark:text-gray-400 dark:hover:text-gray-100`,
  toolbar: "flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-2 dark:border-gray-700",
  toolButton: `${toolButtonBase} ${focusRing}`,
  toolButtonActive: `${toolButtonBase} ${focusRing} bg-primary-50 text-primary-600 dark:bg-primary-500/[0.12] dark:text-primary-400`,
  toolButtonWithDot: `${toolButtonBase} ${focusRing} relative overflow-visible after:absolute after:right-[3px] after:top-[3px] after:size-[7px] after:rounded-full after:bg-primary-500 dark:after:bg-primary-400`,
  addressWrap:
    "relative flex h-8 min-w-0 flex-[1_1_10rem] items-center rounded-full border border-gray-300 bg-gray-50 focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-primary-500/20 dark:border-gray-600 dark:bg-white/[0.06] dark:focus-within:outline-primary-400/30",
  addressInput:
    "h-full min-w-0 flex-1 border-0 bg-transparent px-4 text-center text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] text-gray-900 outline-none placeholder:text-gray-500 focus:outline-hidden dark:text-gray-100 dark:placeholder:text-gray-400",
  agent:
    "min-w-0 flex-[0_1_auto] overflow-hidden text-ellipsis whitespace-nowrap rounded-[10px] bg-amber-100 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*14/14)] text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  viewport:
    "flex h-[30px] flex-none flex-nowrap items-center justify-center gap-4 border-b border-gray-200 px-4 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] dark:border-gray-700",
  field:
    "relative inline-flex min-w-0 flex-[0_1_auto] items-center after:pointer-events-none after:absolute after:right-[6px] after:size-[6px] after:border-r-[1.5px] after:border-b-[1.5px] after:border-gray-500 after:content-[''] after:[transform:rotate(45deg)_translate(-1px,-1px)] dark:after:border-gray-400",
  select:
    "h-6 min-w-0 max-w-full cursor-pointer appearance-none rounded-lg border-0 bg-transparent py-0 pl-1 pr-[22px] text-ellipsis text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] text-gray-900 outline-none hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-primary-500 dark:text-gray-100 dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400",
  deviceInput:
    "h-6 w-12 flex-none appearance-none rounded-lg border-0 bg-transparent px-1 text-center text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] text-gray-900 outline-none hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-primary-500 [appearance:textfield] dark:text-gray-100 dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
  toolLabel: "text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] text-gray-500 dark:text-gray-400",
  message:
    "flex-none bg-amber-100 px-3 py-1 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*14/14)] text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  blocked: "flex min-h-0 flex-1 flex-col items-center justify-center gap-[6px] p-6 text-center text-amber-600 dark:text-amber-400",
  blockedTitle: "text-xs leading-[calc(var(--dcf-font-size)*18/14)] font-medium text-gray-900 dark:text-white",
  blockedDesc: "max-w-[280px] text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*14/14)] text-gray-600 dark:text-gray-300",
  blockedActions: "mt-[6px] flex flex-wrap justify-center gap-2",
  blockedButton:
    "cursor-pointer whitespace-nowrap rounded-md border border-gray-300 bg-gray-50 px-3 py-1 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*14/14)] text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-primary-500 dark:border-gray-600 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400",
  stage: "relative flex min-h-0 flex-1 overflow-auto",
  stageDevice: "relative flex min-h-0 flex-1 items-start justify-center overflow-auto",
  canvas:
    "block min-h-0 w-full flex-1 bg-white object-contain outline-none [caret-color:transparent] dark:bg-gray-950",
  canvasDevice: "my-auto block min-h-0 h-auto w-auto flex-none bg-white object-contain outline-none [caret-color:transparent] dark:bg-gray-950",
  canvasDeviceFit:
    "my-auto block min-h-0 h-auto w-auto max-h-full max-w-full flex-none bg-white object-contain outline-none [caret-color:transparent] dark:bg-gray-950",
  canvasZoom: {
    fit: "",
    "50": "[zoom:0.5]",
    "75": "[zoom:0.75]",
    "100": "[zoom:1]",
    "125": "[zoom:1.25]",
    "150": "[zoom:1.5]",
  },
  cursor: {
    default: "cursor-default",
    pointer: "cursor-pointer",
    text: "cursor-text",
    move: "cursor-move",
    grab: "cursor-grab",
    grabbing: "cursor-grabbing",
    crosshair: "cursor-crosshair",
    "not-allowed": "cursor-not-allowed",
    wait: "cursor-wait",
    progress: "cursor-progress",
    help: "cursor-help",
    "zoom-in": "cursor-zoom-in",
    "zoom-out": "cursor-zoom-out",
    "col-resize": "cursor-col-resize",
    "row-resize": "cursor-row-resize",
    "ew-resize": "cursor-ew-resize",
    "ns-resize": "cursor-ns-resize",
    "nesw-resize": "cursor-nesw-resize",
    "nwse-resize": "cursor-nwse-resize",
    "context-menu": "cursor-context-menu",
    cell: "cursor-cell",
    copy: "cursor-copy",
    alias: "cursor-alias",
    "all-scroll": "cursor-all-scroll",
    "no-drop": "cursor-no-drop",
    "vertical-text": "cursor-vertical-text",
    none: "cursor-none",
  },
  startHint:
    "pointer-events-none absolute inset-0 flex items-center justify-center p-5 text-center text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-500 dark:text-gray-400",
  selectList:
    "absolute left-1/2 top-1/2 z-[3] m-0 max-h-60 w-[min(320px,90%)] -translate-x-1/2 -translate-y-1/2 list-none overflow-y-auto rounded-md border border-gray-200 bg-white p-1 text-xs leading-[calc(var(--dcf-font-size)*18/14)] shadow-lg dark:border-gray-700 dark:bg-gray-800",
  selectOption:
    "block w-full cursor-pointer rounded border-0 bg-transparent px-2 py-1 text-left text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-900 hover:bg-gray-100 disabled:cursor-default disabled:text-gray-400 focus-visible:outline-2 focus-visible:outline-primary-500 dark:text-gray-100 dark:hover:bg-white/[0.06] dark:disabled:text-gray-500 dark:focus-visible:outline-primary-400",
  selectOptionSelected:
    "block w-full cursor-pointer rounded border-0 bg-gray-100 px-2 py-1 text-left text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-900 hover:bg-gray-100 disabled:cursor-default disabled:text-gray-400 focus-visible:outline-2 focus-visible:outline-primary-500 dark:bg-white/[0.06] dark:text-gray-100 dark:hover:bg-white/[0.06] dark:disabled:text-gray-500 dark:focus-visible:outline-primary-400",
  overlay: "absolute inset-0 z-[2] flex items-center justify-center bg-white/[0.98] dark:bg-gray-950/[0.98]",
  overlayCard:
    "flex w-[min(360px,90%)] flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3.5 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-900 shadow-xl dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100",
  overlayActions: "flex justify-end gap-2",
  dialogInput:
    "h-7 w-full rounded-md border border-gray-200 bg-gray-50 px-2.5 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-900 outline-none focus:border-gray-300 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900/60 dark:text-gray-100",
  cardButton:
    "inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-gray-300 bg-transparent px-3 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-primary-500 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400",
  cardButtonPrimary:
    "inline-flex h-7 cursor-pointer items-center justify-center rounded-md border-0 bg-[var(--dcf-harness-color-primary)] px-3 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-color-primary-contrast)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400",
  // The menu classes of the Open with split button.
  menu: "absolute top-full left-0 w-64 z-40 mt-1 flex max-h-80 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] [box-shadow:var(--dcf-harness-shadow-popover)]",
  menuEnd: "absolute top-full right-0 w-64 z-40 mt-1 flex max-h-80 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] [box-shadow:var(--dcf-harness-shadow-popover)]",
  menuLabel: "truncate px-2 py-1 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  menuItem: "flex w-full cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50",
  menuCheck: "ml-auto inline-flex shrink-0 text-primary-600 dark:text-primary-400",
  modalOverlay: "fixed inset-0 z-[1200] flex items-center justify-center bg-black/40 p-4 dark:bg-black/60",
  modalPanel:
    "flex max-h-[85vh] w-[min(560px,100%)] flex-col rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800",
  modalHeader: "flex items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-700",
  modalTitle: "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-base leading-[calc(var(--dcf-font-size)*20/14)] font-semibold text-gray-900 dark:text-white",
  modalBody: "overflow-y-auto p-4",
  modalClose: `inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent p-0 text-gray-500 hover:bg-gray-100 hover:text-gray-900 ${focusRing} dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-gray-100`,
  permHead: "mb-3 flex items-center gap-3",
  permSection: "text-base leading-[calc(var(--dcf-font-size)*20/14)] font-semibold text-gray-900 dark:text-white",
  permNote: "mb-2 mt-1 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] text-gray-500 dark:text-gray-400",
  permRow: "flex items-center gap-3 py-0.5",
  permCellLabel: "min-w-0 flex-1",
  permCellControl: "flex-none",
  permIcon: "mr-2 inline-flex text-gray-500 dark:text-gray-400",
  permLabel: "align-middle text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-gray-900 dark:text-white",
  permFail: "mt-0.5 text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-error-600 dark:text-error-400",
  permDesc: "sr-only",
  permLoading: "py-6 text-center text-gray-500 dark:text-gray-400",
  permSelect:
    "h-7 min-w-[175px] rounded-md border border-gray-400 bg-white px-2 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-gray-900 dark:border-gray-500 dark:bg-gray-700 dark:text-gray-100",
} as const satisfies IBrowserPanelTheme;
