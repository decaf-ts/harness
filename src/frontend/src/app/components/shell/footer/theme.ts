/**
 * @module components/root-shell/footer/theme
 * @description Theme of the shell footer region.
 */

import { shellResizeBorder } from '@decaf-ts/harness-core/ui/common';

/**
 * @description Tailwind class slots of the shell footer region.
 * @summary Palette surface with the `dark:` pair in the same string; placement uses explicit
 * `[grid-column]`/`[grid-row]` utilities (the host is `display: contents`). The element is
 * `relative` so the resize handle sits on its inner edge. `hidden` is a separate set.
 * @property {string} visible - Region classes while shown.
 * @property {string} hidden - Region classes while hidden.
 * @property {string} close - Close button floating at the top right, below the resize edge and left of a scrollbar.
 * @interface IShellFooterTheme
 * @memberOf module:components/root-shell/footer/theme
 */
export interface IShellFooterTheme {
  readonly visible: string;
  readonly hidden: string;
  readonly close: string;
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
  close:
    'absolute right-6 top-2 z-20 inline-flex size-7 cursor-pointer items-center justify-center rounded-lg bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
} as const satisfies IShellFooterTheme;
