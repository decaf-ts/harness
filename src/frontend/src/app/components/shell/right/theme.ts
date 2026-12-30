/**
 * @module components/root-shell/right/theme
 * @description Theme of the shell right sidebar (movable panel).
 */
import { shellResizeBorder } from '@decaf-ts/harness-core/ui/common';
import type { ShellDockPosition } from '../types';

/**
 * @description Tailwind class slots of the shell right sidebar.
 * @summary Every placement is a complete, separate class set (skin + placement), so states
 * never stack display resets. Docked placements use explicit `[grid-column]`/`[grid-row]`
 * utilities on the shell grid (the host is `display: contents`): `right` column 3, `left`
 * column 1, `top` row 1 and `bottom` row 6 of the center column. `expanded` spans the whole grid. `floating` and `drawer` are fixed
 * overlays. Colors come from the palette with the `dark:` pair in the same string.
 * @property {Record<ShellDockPosition, string>} dock - Docked placements.
 * @property {string} expanded - Expanded over the center column.
 * @property {string} floating - Detached window (position and size bound in the template).
 * @property {string} drawer - Narrow-viewport drawer.
 * @property {string} hidden - Hidden.
 * @property {string} bar - Top bar with the grip, the region menu and the expand button.
 * @property {string} barFloating - Top bar while floating (drag cursor).
 * @property {string} grip - Keyboard-movable grip shown while floating.
 * @property {string} spacer - Pushes the bar actions to the end.
 * @property {string} expand - Expand/collapse button.
 * @property {string} body - Projected content area.
 * @interface IShellRightTheme
 * @memberOf module:components/root-shell/right/theme
 */
export interface IShellRightTheme {
  readonly dock: Readonly<Record<ShellDockPosition, string>>;
  readonly expanded: string;
  readonly floating: string;
  readonly drawer: string;
  readonly hidden: string;
  readonly bar: string;
  readonly barFloating: string;
  readonly grip: string;
  readonly spacer: string;
  readonly expand: string;
  readonly body: string;
}

const skin = `flex min-h-0 min-w-0 flex-col overflow-hidden border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] ${shellResizeBorder}`;
const focus =
  'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]';
const iconButton = `inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] ${focus}`;

/**
 * @description Theme of the shell right sidebar.
 * @const shellRightTheme
 * @type {IShellRightTheme}
 * @memberOf module:components/root-shell/right/theme
 */
export const shellRightTheme = {
  dock: {
    right: `relative ${skin} border-l [grid-column:3] [grid-row:1/-1]`,
    left: `relative ${skin} border-r [grid-column:1] [grid-row:1/-1]`,
    top: `relative ${skin} border-b [grid-column:2] [grid-row:1]`,
    bottom: `relative ${skin} border-t [grid-column:2] [grid-row:6]`,
  },
  expanded: `relative ${skin} border-l [grid-column:1/-1] [grid-row:1/-1]`,
  floating: `${skin} fixed z-[1000] rounded-xl border shadow-2xl`,
  drawer: `${skin} fixed inset-y-0 end-0 z-[1000] w-[min(320px,92vw)] border-l shadow-2xl`,
  hidden: 'hidden! transition-[display] transition-discrete duration-300',
  bar: 'flex h-[var(--dcf-harness-size-session-topbar)] shrink-0 items-center gap-1 border-b border-[var(--dcf-harness-color-border)] px-2 py-1',
  barFloating:
    'flex h-[var(--dcf-harness-size-session-topbar)] shrink-0 cursor-move touch-none select-none items-center gap-1 border-b border-[var(--dcf-harness-color-border)] px-2 py-1',
  grip: `${iconButton} cursor-move`,
  spacer: 'flex-1',
  expand: iconButton,
  body: 'min-h-0 flex-1 overflow-auto',
} as const satisfies IShellRightTheme;
