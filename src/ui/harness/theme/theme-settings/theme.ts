/**
 * @module ui/harness/theme/theme-settings/theme
 * @description Tailwind class map of the theme settings row.
 */
export interface IThemeSettingsTheme {
  readonly row: string;
  readonly label: string;
  readonly controls: string;
  readonly menu: string;
  readonly trigger: string;
  readonly panel: string;
  readonly item: string;
  readonly itemCurrent: string;
  readonly name: string;
  readonly swatch: string;
  readonly accent: string;
  readonly green: string;
  readonly red: string;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]";
const item = `flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-start hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]`;
const dot = "size-2 rounded-full";

export const themeSettingsTheme = {
  row: "flex flex-wrap items-center justify-between gap-3",
  label: "m-0 font-medium text-[var(--dcf-harness-fg)]",
  controls: "flex flex-wrap items-center gap-2",
  menu: "relative",
  trigger: `dropdown-toggle inline-flex h-9 min-w-36 cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-transparent px-3 text-sm text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] ${focus}`,
  panel:
    "absolute end-0 top-full z-[1100] mt-1 max-h-72 w-60 overflow-y-auto rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1 text-sm text-[var(--dcf-harness-fg)] shadow-lg",
  item,
  itemCurrent: `${item} bg-[var(--dcf-harness-bg-2)] font-medium`,
  name: "min-w-0 flex-1 truncate",
  swatch:
    "inline-flex h-5 shrink-0 items-center gap-1 rounded px-1 ring-1 ring-[var(--dcf-harness-color-border)] bg-(--dcf-swatch-bg)",
  accent: `${dot} bg-(--dcf-swatch-accent)`,
  green: `${dot} bg-(--dcf-swatch-green)`,
  red: `${dot} bg-(--dcf-swatch-red)`,
} as const satisfies IThemeSettingsTheme;
