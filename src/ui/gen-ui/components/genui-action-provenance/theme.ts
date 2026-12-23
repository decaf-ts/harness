/**
 * @module gen-ui/components/genui-action-provenance/theme
 * @description Tailwind class slots of the GenUI action provenance renderer.
 * @summary Holds the class strings rendered by {@link GenuiActionProvenanceComponent}. Every slot
 * is a plain Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string. Colours come only from the library palette (`gray-*`, `white`,
 * `secondary-light-*`): muted text uses the AA-safe `text-gray-600 dark:text-gray-400` pairing,
 * surfaces use `bg-gray-50 dark:bg-white/[0.06]` and `bg-white dark:bg-white/[0.03]`. Only the
 * root keeps the non-BEM `dcf-genui-action-provenance` hook; structure and state are exposed
 * through `data-slot` and `data-status` attributes, and the status fill (and its dark counterpart)
 * comes from `ngx-decaf-badge`.
 */

/**
 * @description Tailwind class slots rendered by the provenance renderer.
 * @summary The slots of the provenance surface: the status root, the action name code, the payload
 * details block, its JSON pre and the truncated payload summary. Structure is exposed through
 * `data-slot` attributes, so no other class hook is needed.
 * @property {string} root - Status root hook and layout utilities, joined with caller classes.
 * @property {string} name - Action name code emphasis.
 * @property {string} details - Payload `<details>` block (full row).
 * @property {string} json - Pretty-printed payload `<pre>` surface.
 * @property {string} summary - Truncated payload summary code.
 * @interface IGenuiActionProvenanceTheme
 * @memberOf module:gen-ui/components/genui-action-provenance/theme
 */
export interface IGenuiActionProvenanceTheme {
  readonly root: string;
  readonly name: string;
  readonly details: string;
  readonly json: string;
  readonly summary: string;
}

/**
 * @description Theme of the GenUI action provenance renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiActionProvenanceTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-action-provenance` hook; the published `genui-provenance*` hooks were converted into
 * palette utilities and `data-slot` attributes.
 * @const genuiActionProvenanceTheme
 * @type {IGenuiActionProvenanceTheme}
 * @memberOf module:gen-ui/components/genui-action-provenance/theme
 */
export const genuiActionProvenanceTheme = {
  root: "dcf-genui-action-provenance mt-2 flex flex-wrap items-center gap-2 rounded-md bg-gray-50 px-2 py-1 text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-600 dark:bg-white/[0.06] dark:text-gray-400",
  name: "font-semibold",
  details: "basis-full",
  json: "m-0 mt-1 max-h-40 overflow-auto rounded-md bg-white p-2 text-xs dark:bg-white/[0.03]",
  summary: "min-w-0 basis-full truncate text-gray-600 dark:text-gray-400",
} as const satisfies IGenuiActionProvenanceTheme;
