/**
 * @module gen-ui/components/genui-echart/theme
 * @description Tailwind class slots of the GenUI ECharts renderer.
 * @summary Holds the class strings rendered by {@link GenuiEchartComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`): the chart reads
 * its series colours at runtime through the library host tokens → `--decaf-*` →
 * `--dcf-color-*` token chain. Only the root keeps the non-BEM `dcf-genui-echart` hook; structure
 * is exposed through `data-slot` attributes.
 */

/**
 * @description Tailwind class slots rendered by the chart renderer.
 * @summary The slots of the `echart` node: the chart host, its optional title and the localized
 * failure paragraph.
 * @property {string} root - Chart host hook, minimum height and full width, joined with `className`.
 * @property {string} title - Optional figcaption title.
 * @property {string} empty - Localized failure paragraph.
 * @interface IGenuiEchartTheme
 * @memberOf module:gen-ui/components/genui-echart/theme
 */
export interface IGenuiEchartTheme {
  readonly root: string;
  readonly title: string;
  readonly empty: string;
}

/**
 * @description Theme of the ECharts renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiEchartTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-echart` hook; the published `genui-echart*`/`genui-empty` hooks were converted into
 * palette utilities and `data-slot` attributes.
 * @const genuiEchartTheme
 * @type {IGenuiEchartTheme}
 * @memberOf module:gen-ui/components/genui-echart/theme
 */
export const genuiEchartTheme = {
  root: "dcf-genui-echart min-h-[180px] w-full",
  title: "mb-[0.35rem] text-[length:calc(var(--dcf-font-size)*13.6/14)] font-semibold text-gray-900 dark:text-white",
  empty: "m-0 text-[length:calc(var(--dcf-font-size)*13.6/14)] text-gray-600 dark:text-gray-400",
} as const satisfies IGenuiEchartTheme;
