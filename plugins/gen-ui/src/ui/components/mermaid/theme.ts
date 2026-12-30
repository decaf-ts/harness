/**
 * @module gen-ui/components/mermaid/theme
 * @description Tailwind class slots of the GenUI Mermaid renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiMermaidComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`): the status
 * paragraph reads the AA-safe `text-gray-600 dark:text-gray-400` muted pairing on the `bg-gray-50
 * dark:bg-white/[0.06]` surface. Only the root keeps the non-BEM `dcf-genui-mermaid` hook;
 * structure is exposed through `data-slot` attributes.
 */

/**
 * @description Tailwind class slots rendered by the Mermaid renderer.
 * @summary The slots of the `mermaid` node: the diagram figure and the localized status paragraph
 * shared by the loading and failure states.
 * @property {string} root - Figure root hook and layout, joined with `className`.
 * @property {string} empty - Status paragraph (loading and failure).
 * @property {string} retry - Retry action shown after an engine failure.
 * @interface IGenuiMermaidTheme
 * @memberOf module:gen-ui/components/mermaid/theme
 */
export interface IGenuiMermaidTheme {
  readonly root: string;
  readonly empty: string;
  readonly retry: string;
}

/**
 * @description Theme of the Mermaid renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiMermaidTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-mermaid` hook; the published `genui-mermaid`/`genui-empty` hooks were converted into
 * palette utilities and `data-slot` attributes.
 * @const genuiMermaidTheme
 * @type {IGenuiMermaidTheme}
 * @memberOf module:gen-ui/components/mermaid/theme
 */
export const genuiMermaidTheme = {
  root: "dcf-genui-mermaid m-0 flex justify-center overflow-auto",
  empty:
    "m-0 rounded-md bg-gray-50 px-2 py-[0.4rem] text-xs text-gray-600 dark:bg-white/[0.06] dark:text-gray-400",
  retry:
    "m-0 mt-2 cursor-pointer rounded-lg border border-gray-200 bg-transparent px-2 py-1 text-xs font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:text-white dark:hover:bg-white/10 dark:focus-visible:outline-primary-400",
} as const satisfies IGenuiMermaidTheme;
