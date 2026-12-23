/**
 * @module gen-ui/components/genui-fence/theme
 * @description Tailwind class slots of the GenUI fence renderer.
 * @summary Holds the class strings rendered by {@link GenuiFenceComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`): muted text uses
 * the AA-safe `text-gray-600 dark:text-gray-400` pairing and the fallback surface uses `bg-gray-50
 * dark:bg-white/[0.06]`. Only the root keeps the non-BEM `dcf-genui-fence` hook; structure is
 * exposed through `data-slot` attributes.
 */

/**
 * @description Tailwind class slots rendered by the fence renderer.
 * @summary The slots of the fence: the additive root wrapper, the panel-routed hint and the
 * unresolved-spec fallback pre.
 * @property {string} root - Root wrapper hook and preserved whitespace, joined with caller classes.
 * @property {string} panel - Panel-routed hint line.
 * @property {string} fallback - Unresolved-spec `<pre>` fallback.
 * @interface IGenuiFenceTheme
 * @memberOf module:gen-ui/components/genui-fence/theme
 */
export interface IGenuiFenceTheme {
  readonly root: string;
  readonly panel: string;
  readonly fallback: string;
}

/**
 * @description Theme of the fence renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiFenceTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-fence` hook; the published `genui-fence*` hooks were converted into palette
 * utilities and `data-slot` attributes.
 * @const genuiFenceTheme
 * @type {IGenuiFenceTheme}
 * @memberOf module:gen-ui/components/genui-fence/theme
 */
export const genuiFenceTheme = {
  root: "dcf-genui-fence whitespace-pre-wrap",
  panel: "my-2 block text-[length:calc(var(--dcf-font-size)*13.6/14)] text-gray-600 dark:text-gray-400",
  fallback:
    "my-2 overflow-auto rounded-md bg-gray-50 p-2 font-mono text-[length:calc(var(--dcf-font-size)*12.8/14)] dark:bg-white/[0.06]",
} as const satisfies IGenuiFenceTheme;
