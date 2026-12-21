/**
 * @module components/root-shell/footer/theme
 * @description Theme of the shell footer region.
 */

import { shellResizeBorder } from '../resize-handle/theme';

/**
 * @description Tailwind class slots of the shell footer region.
 * @summary Palette surface with the `dark:` pair in the same string; placement uses explicit
 * `[grid-column]`/`[grid-row]` utilities (the host is `display: contents`). The element is
 * `relative` so the resize handle sits on its inner edge. `hidden` is a separate set.
 * @property {string} visible - Region classes while shown.
 * @property {string} hidden - Region classes while hidden.
 * @interface IShellFooterTheme
 * @memberOf module:components/root-shell/footer/theme
 */
export interface IShellFooterTheme {
  readonly visible: string;
  readonly hidden: string;
}

/**
 * @description Theme of the shell footer region.
 * @const shellFooterTheme
 * @type {IShellFooterTheme}
 * @memberOf module:components/root-shell/footer/theme
 */
export const shellFooterTheme = {
  visible: `relative min-w-0 overflow-auto border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] [grid-column:2] [grid-row:7] max-[769px]:hidden ${shellResizeBorder}`,
  hidden: 'hidden',
} as const satisfies IShellFooterTheme;
