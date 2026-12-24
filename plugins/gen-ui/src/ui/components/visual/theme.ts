/**
 * @module gen-ui/components/visual/theme
 * @description Tailwind class slots of the freeform GenUI visual renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiVisualComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`): titles use
 * `text-gray-900 dark:text-white`, and the alert surfaces take their fill and palette from
 * `ngx-decaf-alert`. Only the root keeps the non-BEM `dcf-genui-visual` hook; structure and state
 * are exposed through `data-slot` attributes.
 */

/**
 * @description Tailwind class slots rendered by the freeform visual renderer.
 * @summary The slots of the `visual` node: the figure root, its heading, the sandboxed frame and
 * the spacing of the child-reported error alert.
 * @property {string} root - Figure root hook and layout, joined with `className`.
 * @property {string} title - Heading of the optional figcaption.
 * @property {string} frame - Sandboxed iframe frame.
 * @property {string} error - Spacing of the child-reported error alert host.
 * @interface IGenuiVisualTheme
 * @memberOf module:gen-ui/components/visual/theme
 */
export interface IGenuiVisualTheme {
  readonly root: string;
  readonly title: string;
  readonly frame: string;
  readonly error: string;
}

/**
 * @description Theme of the freeform visual renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiVisualTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-visual` hook; the published `genui-visual*` hooks were converted into palette
 * utilities and `data-slot` attributes, and the alert surfaces keep their library theme.
 * @const genuiVisualTheme
 * @type {IGenuiVisualTheme}
 * @memberOf module:gen-ui/components/visual/theme
 */
export const genuiVisualTheme = {
  root: "dcf-genui-visual m-0 block",
  title: "m-0 mb-2 font-semibold text-gray-900 dark:text-white",
  frame:
    "block min-h-[120px] w-full border-0 border-gray-200 bg-white text-gray-900 accent-primary-500 decoration-gray-500 [color-scheme:light_dark] dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:accent-primary-400 dark:decoration-gray-400",
  error: "mt-2",
} as const satisfies IGenuiVisualTheme;
