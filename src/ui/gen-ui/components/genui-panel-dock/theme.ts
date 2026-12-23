/**
 * @module gen-ui/components/genui-panel-dock/theme
 * @description Tailwind class slots of the session GenUI panel dock.
 * @summary Holds the class strings rendered by {@link GenuiPanelDockComponent}. Every slot is a
 * plain Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string. Colours come only from the library palette (`gray-*`, `white`):
 * muted text uses the AA-safe `text-gray-600 dark:text-gray-400` pairing, surfaces use
 * `bg-white dark:bg-white/[0.03]` and borders use `border-gray-200 dark:border-gray-700`. Only
 * the root keeps the non-BEM `dcf-genui-panel` hook; structure is exposed through `data-slot`
 * attributes, and the badge and close button looks come from their library themes.
 */

/**
 * @description Tailwind class slots rendered by the session panel dock.
 * @summary The slots of the dock: the panel root, its header, the title heading, the body
 * container and the localized empty paragraph.
 * @property {string} root - Panel root hook, layout and surface, joined with caller classes.
 * @property {string} header - Header row with its bottom rule.
 * @property {string} title - Title heading.
 * @property {string} body - Scrollable body container around the block or empty state.
 * @property {string} empty - Localized empty paragraph.
 * @interface IGenuiPanelDockTheme
 * @memberOf module:gen-ui/components/genui-panel-dock/theme
 */
export interface IGenuiPanelDockTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly body: string;
  readonly empty: string;
}

/**
 * @description Theme of the session panel dock.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiPanelDockTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-panel` hook; the published `genui-panel*` hooks were converted into palette
 * utilities and `data-slot` attributes.
 * @const genuiPanelDockTheme
 * @type {IGenuiPanelDockTheme}
 * @memberOf module:gen-ui/components/genui-panel-dock/theme
 */
export const genuiPanelDockTheme = {
  root: "dcf-genui-panel flex max-h-full min-h-0 flex-col rounded-[14px] border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]",
  header:
    "flex items-center gap-1.5 border-b border-gray-200 px-[0.7rem] py-[0.55rem] dark:border-gray-700",
  title: "m-0 flex-1 text-[length:calc(var(--dcf-font-size)*14.4/14)]",
  body: "min-h-0 overflow-auto p-[0.6rem]",
  empty: "m-0 text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-600 dark:text-gray-400",
} as const satisfies IGenuiPanelDockTheme;
