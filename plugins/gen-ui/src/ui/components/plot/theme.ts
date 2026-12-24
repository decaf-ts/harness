/**
 * @module gen-ui/components/plot/theme
 * @description Tailwind class slots of the GenUI plot renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiPlotComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`): muted text uses
 * the AA-safe `text-gray-600 dark:text-gray-400` pairing, surfaces use `bg-gray-50
 * dark:bg-white/[0.06]`. Series colours stay in the component's palette token chains because they
 * are runtime model values; only the root keeps the non-BEM `dcf-genui-plot` hook, and structure
 * is exposed through `data-slot` attributes.
 */

/**
 * @description Tailwind class slots rendered by the plot renderer.
 * @summary The slots of the `plot` node: the figure root, the localized empty fallback, the
 * figcaption title, the chart svg sizing, the legend list and its color swatch.
 * @property {string} root - Figure root hook, joined with `className`.
 * @property {string} chart - Chart SVG sizing and overflow.
 * @property {string} title - Optional figcaption title.
 * @property {string} empty - Localized empty fallback paragraph.
 * @property {string} legend - Legend list layout.
 * @property {string} legendItem - One legend row.
 * @property {string} swatch - Legend color swatch.
 * @property {readonly string[]} tones - Kit text colour of each default series, in order.
 * @interface IGenuiPlotTheme
 * @memberOf module:gen-ui/components/plot/theme
 */
export interface IGenuiPlotTheme {
  readonly root: string;
  readonly chart: string;
  readonly title: string;
  readonly empty: string;
  readonly legend: string;
  readonly legendItem: string;
  readonly swatch: string;
  readonly tones: readonly string[];
}

/**
 * @description Theme of the plot renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiPlotTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-plot` hook; the published `genui-plot*`/`genui-empty`/`genui-legend*` hooks were
 * converted into palette utilities and `data-slot` attributes.
 * @const genuiPlotTheme
 * @type {IGenuiPlotTheme}
 * @memberOf module:gen-ui/components/plot/theme
 */
export const genuiPlotTheme = {
  root: "dcf-genui-plot m-0 block",
  chart: "h-[220px] w-full overflow-visible",
  title: "m-0 mb-2 text-sm font-semibold text-gray-900 dark:text-white",
  empty:
    "m-0 rounded-md bg-gray-50 px-2 py-[0.4rem] text-xs text-gray-600 dark:bg-white/[0.06] dark:text-gray-400",
  legend:
    "m-0 mt-2 flex list-none flex-wrap gap-x-3 gap-y-2 p-0 text-xs text-gray-600 dark:text-gray-400",
  legendItem: "inline-flex items-center gap-1",
  swatch: "h-[0.6rem] w-[0.6rem] shrink-0 rounded-[2px] bg-current",
  tones: [
    "text-secondary-light-500 dark:text-secondary-light-400",
    "text-success-700 dark:text-success-500",
    "text-warning-700 dark:text-warning-500",
    "text-primary-500 dark:text-primary-400",
    "text-gray-500 dark:text-gray-400",
    "text-error-500 dark:text-error-400",
  ],
} as const satisfies IGenuiPlotTheme;
