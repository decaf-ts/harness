/**
 * @module harness-core/ui/components/menu/theme
 * @description Types and Tailwind class map of the menu of the harness.
 */

/** A point of the window, in CSS pixels. */
export interface IHarnessMenuPoint {
  readonly x: number;
  readonly y: number;
}

/** Preferred side of the first box of the menu. */
export type HarnessMenuPlacement = "bottom" | "top";

/**
 * @description Second action at the end of a row
 * @interface IHarnessMenuAction
 */
export interface IHarnessMenuAction {
  /** Icon name. */
  readonly icon: string;
  /** Translation key of its name. */
  readonly label: string;
  /** Values of the translation. */
  readonly params?: Readonly<Record<string, string>>;
  /** Given, the action is a switch: `label` then stays the same on and off. */
  readonly pressed?: boolean;
}

/**
 * @description One row of the menu
 * @interface IHarnessMenuItem
 */
export interface IHarnessMenuItem {
  /** Unique in the whole menu; ends the `data-testid` of the row. */
  readonly id: string;
  /** Translation key, or the text itself with `literal`. */
  readonly label: string;
  /** `label` is a name of the user or of the machine: shown as it is. */
  readonly literal?: boolean;
  /** Icon name, or an image address (`data:`, `blob:`, `http(s):` or a path). */
  readonly icon?: string;
  /** Tooltip of the row; by default the literal label. */
  readonly title?: string;
  readonly danger?: boolean;
  readonly separatorBefore?: boolean;
  readonly disabled?: boolean;
  /** Given, the row is a choice of a selector. */
  readonly checked?: boolean;
  /** Rows of the box that opens beside this one. */
  readonly children?: readonly IHarnessMenuItem[];
  readonly action?: IHarnessMenuAction;
  /** One letter that runs this row while the menu is open, without Ctrl, Alt or Meta. */
  readonly key?: string;
  /** Muted text at the end of the row: a shortcut or the current value, shown as it is. */
  readonly hint?: string;
  /** Indentation step of the row (0 or absent for no indent), for a flat list with levels such as document headings. */
  readonly indent?: number;
}

/**
 * @description Class slots of the menu
 * @interface IHarnessMenuTheme
 */
export interface IHarnessMenuTheme {
  readonly mark: string;
  readonly panel: string;
  /** The first box when `placement` is `"top"`: the same box above the trigger. */
  readonly panelTop: string;
  readonly submenu: string;
  /** Added to `submenu` on a first box beside an anchor: the popover defaults off, the text of `panel`. */
  readonly side: string;
  readonly row: string;
  readonly item: string;
  /** Colour of the text of a row; `danger` takes its place. */
  readonly text: string;
  readonly danger: string;
  /** Background of a row; `active` takes its place on the row the search field points at. */
  readonly idle: string;
  readonly active: string;
  readonly icon: string;
  readonly image: string;
  readonly label: string;
  readonly trail: string;
  readonly key: string;
  /** Muted text at the end of the row. */
  readonly hint: string;
  readonly action: string;
  readonly actionSpace: string;
  readonly divider: string;
  /** Wrapper of the search field and its magnifier. */
  readonly searchWrap: string;
  readonly searchGlyph: string;
  readonly search: string;
  readonly list: string;
  readonly empty: string;
}

/**
 * @description Default class map of the menu: tokens only, light and dark.
 * @const harnessMenuTheme
 * @type {IHarnessMenuTheme}
 */
export const harnessMenuTheme = {
  // Where the menu opens from: it takes no click, the box inside it does.
  mark: "pointer-events-none fixed z-50 m-0 border-0 bg-transparent p-0",
  panel:
    "pointer-events-auto absolute top-full z-50 mt-1 flex max-h-[min(20rem,calc(100dvh-1rem))] w-64 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] shadow-lg",
  panelTop:
    "pointer-events-auto absolute bottom-full z-50 mb-1 flex max-h-[min(20rem,calc(100dvh-1rem))] w-64 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] shadow-lg",
  submenu:
    "fixed z-50 flex max-h-[calc(100dvh-0.5rem)] w-64 max-w-[calc(100vw-0.5rem)] flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 shadow-lg",
  side: "inset-auto m-0 text-[length:calc(var(--dcf-font-size)*13/14)]",
  row: "flex w-full min-w-0 shrink-0 items-center gap-0.5",
  item: "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md border-0 px-2 py-1.5 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] aria-expanded:bg-[var(--dcf-harness-interactive-hover)] disabled:cursor-not-allowed disabled:opacity-50",
  text: "text-[var(--dcf-harness-fg)]",
  danger: "text-[var(--dcf-harness-color-text-danger)]",
  idle: "bg-transparent",
  active: "bg-[var(--dcf-harness-interactive-hover)]",
  icon: "inline-flex size-4 shrink-0 items-center justify-center overflow-hidden",
  image: "size-4 object-contain",
  label: "min-w-0 flex-1 truncate whitespace-nowrap",
  trail: "inline-flex shrink-0 text-[var(--dcf-harness-fg-muted)]",
  key: "inline-flex min-w-4 shrink-0 items-center justify-center rounded border border-[var(--dcf-harness-color-border)] px-1 text-[length:calc(var(--dcf-font-size)*10/14)] leading-none text-[var(--dcf-harness-fg-muted)] uppercase",
  hint: "ml-1 inline-flex shrink-0 items-center whitespace-nowrap text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]",
  action:
    "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  actionSpace: "size-6 shrink-0",
  divider: "my-1 h-px shrink-0 bg-[var(--dcf-harness-color-border)]",
  searchWrap: "relative mb-1 flex w-full shrink-0 items-center",
  searchGlyph:
    "pointer-events-none absolute left-2.5 top-1/2 z-10 inline-block size-3.5 -translate-y-1/2 bg-[var(--dcf-harness-fg-muted)] [mask-image:url(/assets/harness/icons/search.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]",
  search:
    "h-9 w-full min-w-0 shrink-0 rounded-lg border-0 bg-[var(--dcf-harness-interactive-hover)] pl-8 pr-3 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] outline-hidden placeholder:text-[var(--dcf-harness-fg-muted)] focus:ring-2 focus:ring-[var(--dcf-harness-alias-border-focus)]",
  list: "flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain",
  empty: "m-0 shrink-0 px-2 py-1.5 text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessMenuTheme;
