/**
 * @module gen-ui/components/genui-block/theme
 * @description Tailwind class slots of the GenUI block renderer.
 * @summary Holds the class strings rendered by {@link GenuiBlockComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white` and
 * `secondary-light-*`): muted text uses the AA-safe `text-gray-600 dark:text-gray-400` pairing,
 * surfaces use `bg-white dark:bg-white/[0.03]` and borders use `border-gray-200
 * dark:border-gray-700`. Only the root keeps the non-BEM `dcf-genui-block` hook; structure is
 * exposed through `data-slot` attributes, and the badge look comes from `ngx-decaf-badge`.
 */

/**
 * @description Tailwind class slots rendered by the block renderer.
 * @summary The slots of the block surface: the section root, its optional title header, the
 * heading, the items container and the panel fallback line. Structure is exposed through
 * `data-slot` attributes.
 * @property {string} root - Section root hook and surface/layout utilities, joined with caller classes.
 * @property {string} header - Optional title header with its accent rail.
 * @property {string} title - Spec title heading.
 * @property {string} items - Items container holding the node tree.
 * @property {string} panelHint - Panel fallback paragraph.
 * @interface IGenuiBlockTheme
 * @memberOf module:gen-ui/components/genui-block/theme
 */
export interface IGenuiBlockTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly items: string;
  readonly panelHint: string;
}

/**
 * @description Theme of the GenUI block renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiBlockTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-block` hook; the published `genui-block*` hooks were converted into palette utilities
 * and `data-slot` attributes.
 * @const genuiBlockTheme
 * @type {IGenuiBlockTheme}
 * @memberOf module:gen-ui/components/genui-block/theme
 */
export const genuiBlockTheme = {
  root: "dcf-genui-block flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-[0.85rem] text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white",
  header: "flex items-center gap-2 border-s-2 border-s-secondary-light-500/45 ps-2 dark:border-s-secondary-light-400/45",
  title: "m-0 text-[length:calc(var(--dcf-font-size)*15.2/14)] font-semibold",
  items: "flex flex-col",
  panelHint: "m-0 text-[length:calc(var(--dcf-font-size)*13.6/14)] text-gray-600 dark:text-gray-400",
} as const satisfies IGenuiBlockTheme;
