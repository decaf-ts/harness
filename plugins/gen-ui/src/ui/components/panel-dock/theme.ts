/**
 * @module harness-genui/ui/components/panel-dock/theme
 * @description Tailwind class slots of the session GenUI panel dock.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiPanelDockComponent}. The frame, the
 * title and the muted text are the terminal look ({@link terminalClasses}). The root keeps the
 * `dcf-genui-panel` hook; structure is exposed through `data-slot` attributes.
 */

import { terminalClasses } from "../../helpers/terminal-classes";

/**
 * @description Tailwind class slots rendered by the session panel dock.
 * @summary The slots of the dock: the panel root, its header, the title heading, the body
 * container and the localized empty paragraph.
 * @property {string} root - Panel root hook, layout and surface, joined with caller classes.
 * @property {string} header - Header row.
 * @property {string} title - Title heading.
 * @property {string} body - Scrollable body container around the block or empty state.
 * @property {string} empty - Localized empty paragraph.
 * @interface IGenuiPanelDockTheme
 * @memberOf module:harness-genui/ui/components/panel-dock/theme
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
 * every slot of {@link IGenuiPanelDockTheme} is covered.
 * @const genuiPanelDockTheme
 * @type {IGenuiPanelDockTheme}
 * @memberOf module:harness-genui/ui/components/panel-dock/theme
 */
export const genuiPanelDockTheme = {
  root: `dcf-genui-panel flex max-h-full min-h-0 flex-col gap-3 ${terminalClasses.root} ${terminalClasses.ink}`,
  header: "flex items-center gap-1.5",
  title: `${terminalClasses.title} flex-1`,
  body: "min-h-0 overflow-auto",
  empty: `m-0 text-sm ${terminalClasses.muted}`,
} as const satisfies IGenuiPanelDockTheme;
