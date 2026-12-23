/**
 * @module gen-ui/components/genui-svg/theme
 * @description Tailwind class slots of the inline GenUI SVG renderer.
 * @summary Holds the class strings rendered by {@link GenuiSvgComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`): the title reads
 * `text-gray-900 dark:text-white` and the fallback line uses the AA-safe `text-gray-600
 * dark:text-gray-400` pairing on the `bg-gray-50 dark:bg-white/[0.06]` surface. Only the root
 * keeps the non-BEM `dcf-genui-svg` hook; structure is exposed through `data-slot` attributes, and
 * the injected SVG sizing stays in the stylesheet as an R7 exception.
 */

/**
 * @description Tailwind class slots rendered by the inline SVG renderer.
 * @summary The slots of the `svg` node: the figure root, its heading, the sanitized frame and the
 * localized fallback paragraph.
 * @property {string} root - Figure root hook, joined with `className`.
 * @property {string} title - Optional figcaption heading.
 * @property {string} frame - Sanitized SVG frame.
 * @property {string} empty - Localized fallback paragraph.
 * @interface IGenuiSvgTheme
 * @memberOf module:gen-ui/components/genui-svg/theme
 */
export interface IGenuiSvgTheme {
  readonly root: string;
  readonly title: string;
  readonly frame: string;
  readonly empty: string;
}

/**
 * @description Theme of the inline SVG renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiSvgTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-svg` hook; the published `genui-svg*`/`genui-empty` hooks were converted into palette
 * utilities and `data-slot` attributes.
 * @const genuiSvgTheme
 * @type {IGenuiSvgTheme}
 * @memberOf module:gen-ui/components/genui-svg/theme
 */
export const genuiSvgTheme = {
  root: "dcf-genui-svg m-0",
  title: "m-0 mb-2 text-[length:calc(var(--dcf-font-size)*13.6/14)] font-semibold text-gray-900 dark:text-white",
  frame: "flex justify-center",
  empty:
    "m-0 rounded-md bg-gray-50 px-2 py-[0.4rem] text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-600 dark:bg-white/[0.06] dark:text-gray-400",
} as const satisfies IGenuiSvgTheme;
