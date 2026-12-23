/**
 * @module gen-ui/components/genui-gantt/theme
 * @description Tailwind class slots of the GenUI gantt renderer.
 * @summary Holds the class strings rendered by {@link GenuiGanttComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`,
 * `secondary-light-*`, `success-*`, `warning-*` and `error-*`): muted text uses the AA-safe
 * `text-gray-600 dark:text-gray-400` pairing on tinted/head surfaces and `text-gray-500
 * dark:text-gray-400` on plain surfaces, surfaces use `bg-white dark:bg-white/[0.03]` or
 * `bg-gray-50 dark:bg-white/[0.06]` and borders use `border-gray-200 dark:border-gray-700`.
 * Tone fills and their inks live in full state strings ({@link GanttToneFill},
 * {@link GanttToneBar}) so every bar keeps >= 4.5:1 ink in both palettes; a model-supplied colour
 * overrides the fill through the `--event-color` custom property and the ink through `--bar-ink`,
 * both bound by `[ngStyle]`, and a non-literal model colour keeps the `--dcf-color-contrast-white`
 * ink fallback in `barBodyCustom`. Only the root keeps the non-BEM `dcf-genui-gantt` hook; the cell,
 * bar and label hooks are the container-query and label-fitting hooks (the component stylesheet
 * keeps only the host geometry, those container queries and the dark palette mixin).
 */

/**
 * @description Tone keys a gantt task can carry.
 * @typedef {('accent'|'success'|'warning'|'danger'|'muted')} GanttTone
 * @memberOf module:gen-ui/components/genui-gantt/theme
 */
export type GanttTone = 'accent' | 'success' | 'warning' | 'danger' | 'muted';

/**
 * @description Tailwind class slots rendered by the gantt renderer.
 * @summary The slots of the `gantt` node: the figure root, its header summary and empty state,
 * the scrolling shell, the axis rulers and ticks, the day labels, the collapsible groups, the task
 * rows with their tracks, weekend bands, guides and now markers, the task bars with their body,
 * progress fill and labels, milestones, the collapsed summary bracket and the detail tooltip.
 * View, state and tone variants are full replacement strings so one class binding paints the whole
 * element.
 * @property {string} root - Figure root hook and geometry custom properties.
 * @property {string} header - Header figcaption layout.
 * @property {string} title - Header title typography.
 * @property {string} summary - Task-count/range summary line.
 * @property {string} summaryNow - Now chip inside the summary.
 * @property {string} summaryNowDot - Now chip leading dot.
 * @property {string} empty - Empty-state paragraph.
 * @property {string} shell - Bordered scroll shell (group for the scrolled shadow).
 * @property {string} viewport - Scrollable region (`role="region"`).
 * @property {string} board - Board minimum width from the runtime tick geometry.
 * @property {string} axisRow - Shared axis header row grid.
 * @property {string} axisHeading - Shared axis task-column heading (sticky).
 * @property {string} ruler - Axis ruler row.
 * @property {string} rulerInner - Axis ruler inner positioning track.
 * @property {string} tick - One clock/datetime tick label with its tick mark.
 * @property {string} dayLabel - One inclusive date-axis day column.
 * @property {string} dayLabelWeekend - Weekend day column (full replacement, dimmer ink).
 * @property {string} dayToday - Today's day label chip.
 * @property {string} nowDot - Root now dot on the ruler.
 * @property {string} group - Group container (top rule between rows).
 * @property {string} groupFlush - First group directly under the shared axis (top rule removed).
 * @property {string} groupRow - Group header row with its own axis.
 * @property {string} groupAxisRow - Group row holding a custom axis ruler.
 * @property {string} groupHeading - Sticky group heading cell.
 * @property {string} groupToggle - Group collapse button.
 * @property {string} chevron - Group chevron icon.
 * @property {string} chevronCollapsed - Collapsed group chevron (full replacement, rotated).
 * @property {string} groupName - Group name label.
 * @property {string} groupCount - Group item-count badge.
 * @property {string} groupTrack - Group summary track row.
 * @property {string} summaryBracket - Collapsed-group summary bracket with its end caps.
 * @property {string} taskRow - One task row grid.
 * @property {string} taskCell - Sticky task cell (container-query hook).
 * @property {string} taskCellChild - Task cell of a grouped task (indented, container hook).
 * @property {string} swatch - Task tone swatch dot.
 * @property {string} swatchDiamond - Milestone tone swatch diamond.
 * @property {string} taskMeta - Task label column.
 * @property {string} taskHead - Task label and time row.
 * @property {string} taskLabel - Task label (two-line clamp).
 * @property {string} taskTime - Task time label (hidden in narrow cells).
 * @property {string} taskHint - Task hint line.
 * @property {string} track - Task track row.
 * @property {string} trackInner - Task track inner positioning track.
 * @property {string} weekend - Weekend band.
 * @property {string} guide - Vertical tick guide.
 * @property {string} nowLine - Vertical now marker line.
 * @property {string} bar - Task bar control geometry (container, label and focus hooks).
 * @property {string} barPartial - Hook class appended for a partial-progress bar.
 * @property {string} barLong - Hook class appended for a long tag bar.
 * @property {string} barInside - Hook class appended when progress fits inside.
 * @property {string} barBody - Task bar body layout, hover/focus filter and partial ring.
 * @property {string} barBodyPartial - Hover/focus override appended to a partial-progress bar body
 * (drops the brightening while keeping the partial ring).
 * @property {Readonly<Record<GanttTone, string>>} barBodyTones - Bar body fill and ink per tone.
 * @property {string} barBodyCustom - Bar body overrides for a model-supplied colour (the ink keeps
 * a `--dcf-color-contrast-white` fallback when the model colour is not a hex literal).
 * @property {string} barProgress - Partial progress overlay layout.
 * @property {string} barInsideLabel - Bar label rendered inside the fill.
 * @property {string} barOutsideLabel - Bar label rendered beside narrow bars.
 * @property {string} milestone - Milestone control geometry (focus hooks).
 * @property {string} diamond - Milestone diamond marker.
 * @property {string} milestoneLabel - Milestone side label.
 * @property {string} tooltip - Detail popover (`role="tooltip"`).
 * @property {string} tooltipHead - Tooltip header row.
 * @property {string} tooltipSwatch - Tooltip tone swatch dot.
 * @property {string} tooltipDiamond - Tooltip milestone diamond.
 * @property {string} tooltipTitle - Tooltip task title.
 * @property {string} tooltipGroup - Tooltip group chip.
 * @property {string} tooltipTime - Tooltip time/duration line.
 * @property {string} tooltipProgress - Tooltip progress row.
 * @property {string} tooltipProgressTrack - Tooltip progress track.
 * @property {string} tooltipProgressFill - Tooltip progress fill geometry.
 * @property {string} tooltipHint - Tooltip hint line.
 * @property {string} tooltipAction - Tooltip click-action note.
 * @property {Readonly<Record<GanttTone, string>>} fills - Painted fill utilities per tone.
 * @property {string} customFill - Model-colour fill override.
 * @interface IGenuiGanttTheme
 * @memberOf module:gen-ui/components/genui-gantt/theme
 */
export interface IGenuiGanttTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly summary: string;
  readonly summaryNow: string;
  readonly summaryNowDot: string;
  readonly empty: string;
  readonly shell: string;
  readonly viewport: string;
  readonly board: string;
  readonly axisRow: string;
  readonly axisHeading: string;
  readonly ruler: string;
  readonly rulerInner: string;
  readonly tick: string;
  readonly dayLabel: string;
  readonly dayLabelWeekend: string;
  readonly dayToday: string;
  readonly nowDot: string;
  readonly group: string;
  readonly groupFlush: string;
  readonly groupRow: string;
  readonly groupAxisRow: string;
  readonly groupHeading: string;
  readonly groupToggle: string;
  readonly chevron: string;
  readonly chevronCollapsed: string;
  readonly groupName: string;
  readonly groupCount: string;
  readonly groupTrack: string;
  readonly summaryBracket: string;
  readonly taskRow: string;
  readonly taskCell: string;
  readonly taskCellChild: string;
  readonly swatch: string;
  readonly swatchDiamond: string;
  readonly taskMeta: string;
  readonly taskHead: string;
  readonly taskLabel: string;
  readonly taskTime: string;
  readonly taskHint: string;
  readonly track: string;
  readonly trackInner: string;
  readonly weekend: string;
  readonly guide: string;
  readonly nowLine: string;
  readonly bar: string;
  readonly barPartial: string;
  readonly barLong: string;
  readonly barInside: string;
  readonly barBody: string;
  readonly barBodyPartial: string;
  readonly barBodyTones: Readonly<Record<GanttTone, string>>;
  readonly barBodyCustom: string;
  readonly barProgress: string;
  readonly barInsideLabel: string;
  readonly barOutsideLabel: string;
  readonly milestone: string;
  readonly diamond: string;
  readonly milestoneLabel: string;
  readonly tooltip: string;
  readonly tooltipHead: string;
  readonly tooltipSwatch: string;
  readonly tooltipDiamond: string;
  readonly tooltipTitle: string;
  readonly tooltipGroup: string;
  readonly tooltipTime: string;
  readonly tooltipProgress: string;
  readonly tooltipProgressTrack: string;
  readonly tooltipProgressFill: string;
  readonly tooltipHint: string;
  readonly tooltipAction: string;
  readonly fills: Readonly<Record<GanttTone, string>>;
  readonly customFill: string;
}

const GRID_ROW = 'grid grid-cols-[var(--gantt-left-col)_minmax(0,1fr)]';
const STICKY_CELL =
  'sticky start-0 z-[2] border-e border-e-gray-200 transition-shadow duration-[120ms] ease-out group-data-[scrolled]:shadow-[6px_0_12px_-6px_color-mix(in_srgb,var(--dcf-color-contrast-black)_14%,transparent)] dark:border-e-gray-700';
const DAY_LABEL =
  'absolute inset-y-0 start-[var(--pos)] flex w-[var(--width)] -translate-x-1/2 items-center justify-center text-xs tabular-nums whitespace-nowrap';
const BAR_BODY_BASE =
  'relative box-border flex h-full w-full items-center overflow-hidden rounded-[0.4rem] px-2 shadow-[inset_0_1px_0_color-mix(in_srgb,var(--dcf-color-contrast-white)_20%,transparent),0_1px_2px_color-mix(in_srgb,var(--dcf-color-contrast-black)_8%,transparent)] transition-[filter,box-shadow] duration-[120ms] ease-out group-hover:brightness-110 group-focus-visible:brightness-110 group-data-[partial-progress]:ring-1 group-data-[partial-progress]:ring-inset';

/**
 * @description Tailwind classes consumed by the GenUI gantt renderer template.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces that
 * all slots of {@link IGenuiGanttTheme} are covered. The published `genui-gantt*` hooks were
 * converted into palette utilities; the stylesheet keeps the host geometry, the cell/bar
 * container-query rules and the dark palette mixin.
 * @const genuiGanttTheme
 * @type {IGenuiGanttTheme}
 * @memberOf module:gen-ui/components/genui-gantt/theme
 */
export const genuiGanttTheme = {
  root: 'dcf-genui-gantt m-0 min-w-0 [--gantt-left-col:clamp(9.5rem,30.5%,16.5rem)] [--gantt-head-height:2.25rem] [--gantt-row-height:2.375rem]',
  header: 'mb-2 flex flex-wrap items-baseline justify-between gap-x-2.5 gap-y-1',
  title: 'text-base leading-[1.35] font-semibold text-gray-900 dark:text-white',
  summary:
    'inline-flex flex-wrap items-center gap-1.5 text-[length:calc(var(--dcf-font-size)*12.48/14)] tabular-nums text-gray-500 dark:text-gray-400',
  summaryNow:
    'inline-flex items-center gap-1 rounded-full bg-secondary-light-500/15 px-1.5 py-px text-[length:calc(var(--dcf-font-size)*12.48/14)] font-semibold text-secondary-light-700 dark:bg-secondary-light-400/15 dark:text-secondary-light-300',
  summaryNowDot: 'inline-block h-[5px] w-[5px] rounded-full bg-current',
  empty: 'm-0 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-gray-500 dark:text-gray-400',
  shell:
    'group overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]',
  viewport:
    'overflow-x-auto overscroll-x-contain [scroll-padding-inline-start:var(--gantt-left-col)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  board:
    'min-w-[calc(var(--gantt-left-col)+var(--gantt-ticks,6)*var(--gantt-tick-step,4.5em)+2*var(--gantt-track-pad))]',
  axisRow: `${GRID_ROW} border-b border-b-gray-200 bg-gray-50 dark:border-b-gray-700 dark:bg-white/[0.06]`,
  axisHeading: `${STICKY_CELL} flex min-h-9 items-center bg-gray-50 px-1.5 py-1 text-[length:calc(var(--dcf-font-size)*12.48/14)] font-semibold text-gray-600 dark:bg-white/[0.06] dark:text-gray-400`,
  ruler: 'flex min-h-9 items-stretch px-[var(--gantt-track-pad)]',
  rulerInner: 'relative h-full min-w-0 flex-1',
  tick: 'absolute start-[var(--pos)] top-[calc(50%-1px)] -translate-x-1/2 -translate-y-1/2 text-xs leading-none tabular-nums whitespace-nowrap text-gray-600 after:absolute after:start-1/2 after:top-[calc(100%+5px)] after:h-1 after:border-s after:border-s-gray-400 after:content-[\'\'] dark:text-gray-400 dark:after:border-s-gray-500',
  dayLabel: `${DAY_LABEL} text-gray-600 dark:text-gray-300`,
  dayLabelWeekend: `${DAY_LABEL} text-gray-500 dark:text-gray-400`,
  dayToday:
    'rounded-full bg-secondary-light-500 px-1.5 py-0.5 text-xs leading-[1.3] font-semibold text-white dark:bg-secondary-light-400 dark:text-gray-950',
  nowDot:
    'absolute start-[var(--pos)] -bottom-[3px] z-[2] h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-secondary-light-500 ring-2 ring-white dark:bg-secondary-light-400 dark:ring-gray-800',
  group: 'border-t border-t-gray-200 dark:border-t-gray-700',
  groupFlush: 'border-t-0!',
  groupRow: `${GRID_ROW} border-b border-b-gray-200 bg-white dark:border-b-gray-700 dark:bg-white/[0.03]`,
  groupAxisRow: `${GRID_ROW} border-b border-b-gray-200 bg-gray-50 dark:border-b-gray-700 dark:bg-white/[0.06]`,
  groupHeading: `${STICKY_CELL} flex min-h-8 items-center bg-inherit`,
  groupToggle:
    'flex min-h-8 w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1.5 py-1 text-start [font:inherit] text-[length:calc(var(--dcf-font-size)*12.48/14)] font-semibold text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500 dark:text-white dark:hover:bg-white/10 dark:focus-visible:outline-primary-400',
  chevron:
    'flex-none text-gray-500 transition-transform duration-[120ms] ease-out dark:text-gray-400',
  chevronCollapsed:
    'flex-none -rotate-90 text-gray-500 transition-transform duration-[120ms] ease-out dark:text-gray-400',
  groupName: 'min-w-0 truncate',
  groupCount:
    'ms-auto flex-none rounded-full bg-gray-100 px-1.5 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[1.5] font-semibold tabular-nums text-gray-600 dark:bg-white/10 dark:text-gray-300',
  groupTrack: 'flex min-h-8 items-stretch px-[var(--gantt-track-pad)]',
  summaryBracket:
    "absolute start-[var(--start)] top-1/2 h-[3px] min-w-1.5 w-[var(--length)] -translate-y-1/2 rounded-t-[2px] bg-gray-500/30 before:absolute before:start-0 before:top-full before:h-[3px] before:w-0.5 before:bg-inherit before:content-[''] after:absolute after:end-0 after:top-full after:h-[3px] after:w-0.5 after:bg-inherit after:content-[''] dark:bg-gray-400/30",
  taskRow:
    `${GRID_ROW} bg-white transition-colors duration-[120ms] ease-out [&+&]:border-t [&+&]:border-t-gray-200 hover:bg-gray-50 focus-within:bg-gray-50 dark:bg-white/[0.03] dark:[&+&]:border-t-gray-700 dark:hover:bg-white/[0.06] dark:focus-within:bg-white/[0.06]`,
  taskCell: `dcf-genui-gantt-cell ${STICKY_CELL} flex min-w-0 items-center gap-2 bg-inherit px-[0.6rem] py-1.5`,
  taskCellChild: `dcf-genui-gantt-cell ${STICKY_CELL} flex min-w-0 items-center gap-2 bg-inherit py-1.5 ps-[calc(0.6rem+18px)] pr-[0.6rem]`,
  swatch: 'inline-block h-[7px] w-[7px] flex-none rounded-full',
  swatchDiamond: 'inline-block h-[7px] w-[7px] flex-none rotate-45 rounded-[1.5px]',
  taskMeta: 'flex min-w-0 flex-auto flex-col gap-px',
  taskHead: 'flex min-w-0 items-baseline justify-between gap-1.5',
  taskLabel:
    'line-clamp-2 text-[length:calc(var(--dcf-font-size)*14.4/14)] leading-[1.3] font-medium text-gray-900 [overflow-wrap:anywhere] dark:text-white',
  taskTime:
    'dcf-genui-gantt-time flex-none text-[length:calc(var(--dcf-font-size)*11/14)] leading-[1.3] tabular-nums whitespace-nowrap text-gray-500 dark:text-gray-400',
  taskHint: 'truncate text-xs leading-[1.25] text-gray-500 dark:text-gray-400',
  track: 'flex min-h-[var(--gantt-row-height)] items-stretch px-[var(--gantt-track-pad)]',
  trackInner: 'relative h-full min-w-0 flex-1',
  weekend:
    'pointer-events-none absolute inset-y-0 start-[var(--pos)] w-[var(--width)] bg-gray-900/[0.03] dark:bg-white/5',
  guide:
    'pointer-events-none absolute inset-y-0 start-[var(--pos)] border-s border-s-gray-200 dark:border-s-white/10',
  nowLine:
    'pointer-events-none absolute inset-y-0 start-[var(--pos)] z-[1] border-s-[1.5px] border-s-secondary-light-500 opacity-70 dark:border-s-secondary-light-400',
  bar: 'dcf-genui-gantt-bar group absolute start-[var(--start)] top-1/2 z-[1] h-6 min-w-1.5 w-[var(--length)] -translate-y-1/2 cursor-pointer overflow-visible border-0 bg-transparent p-0 focus-visible:rounded-[0.4rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  barPartial: 'dcf-genui-gantt-partial',
  barLong: 'dcf-genui-gantt-long',
  barInside: 'dcf-genui-gantt-progress-inside',
  barBody: BAR_BODY_BASE,
  barBodyPartial: 'group-hover:brightness-100! group-focus-visible:brightness-100!',
  barBodyTones: {
    accent:
      'bg-secondary-light-500 text-white group-data-[partial-progress]:bg-secondary-light-500/20 group-data-[partial-progress]:text-gray-900 group-data-[partial-progress]:ring-secondary-light-500/40 dark:bg-secondary-light-400 dark:text-gray-950 dark:group-data-[partial-progress]:bg-secondary-light-400/20 dark:group-data-[partial-progress]:text-white dark:group-data-[partial-progress]:ring-secondary-light-400/40',
    success:
      'bg-success-700 text-white group-data-[partial-progress]:bg-success-700/20 group-data-[partial-progress]:text-gray-900 group-data-[partial-progress]:ring-success-700/40 dark:bg-success-500 dark:text-gray-950 dark:group-data-[partial-progress]:bg-success-500/20 dark:group-data-[partial-progress]:text-white dark:group-data-[partial-progress]:ring-success-500/40',
    warning:
      'bg-warning-700 text-white group-data-[partial-progress]:bg-warning-700/20 group-data-[partial-progress]:text-gray-900 group-data-[partial-progress]:ring-warning-700/40 dark:bg-warning-500 dark:text-gray-950 dark:group-data-[partial-progress]:bg-warning-500/20 dark:group-data-[partial-progress]:text-white dark:group-data-[partial-progress]:ring-warning-500/40',
    danger:
      'bg-error-500 text-white group-data-[partial-progress]:bg-error-500/20 group-data-[partial-progress]:text-gray-900 group-data-[partial-progress]:ring-error-500/40 dark:text-gray-950 dark:group-data-[partial-progress]:bg-error-500/20 dark:group-data-[partial-progress]:text-white dark:group-data-[partial-progress]:ring-error-500/40',
    muted:
      'bg-gray-600 text-white group-data-[partial-progress]:bg-gray-600/20 group-data-[partial-progress]:text-gray-900 group-data-[partial-progress]:ring-gray-600/40 dark:bg-gray-400 dark:text-gray-950 dark:group-data-[partial-progress]:bg-gray-400/20 dark:group-data-[partial-progress]:text-white dark:group-data-[partial-progress]:ring-gray-400/40',
  },
  barBodyCustom:
    '[background:var(--event-color)] text-[color:var(--bar-ink,var(--dcf-color-contrast-white))] group-data-[partial-progress]:[background:color-mix(in_srgb,var(--event-color)_20%,transparent)] group-data-[partial-progress]:text-gray-900 group-data-[partial-progress]:shadow-[inset_0_0_0_1px_var(--event-color)] dark:group-data-[partial-progress]:text-white',
  barProgress:
    'pointer-events-none absolute inset-y-0 start-0 w-[var(--progress)] shadow-[inset_-1px_0_0_color-mix(in_srgb,var(--dcf-color-contrast-white)_22%,transparent)]',
  barInsideLabel:
    'dcf-genui-gantt-inside relative z-[1] truncate text-xs font-semibold tabular-nums whitespace-nowrap group-data-[progress-inside]:max-w-[max(0px,calc(var(--progress)-8px))]',
  barOutsideLabel:
    'dcf-genui-gantt-outside pointer-events-none absolute top-1/2 -translate-y-1/2 text-xs font-medium tabular-nums whitespace-nowrap text-gray-600 data-[side=end]:start-[calc(100%+7px)] data-[side=start]:end-[calc(100%+7px)] dark:text-gray-400',
  milestone:
    'group absolute start-[var(--start)] top-1/2 z-[1] flex h-[1.375rem] w-[1.375rem] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center overflow-visible border-0 bg-transparent p-0 focus-visible:rounded-[0.4rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  diamond:
    'inline-block h-[11px] w-[11px] rotate-45 rounded-[2px] shadow-[0_0_0_2px_var(--dcf-color-contrast-white)] transition-transform duration-[120ms] ease-out group-hover:scale-[1.15] group-focus-visible:scale-[1.15] dark:shadow-[0_0_0_2px_var(--dcf-color-contrast-black)]',
  milestoneLabel:
    'pointer-events-none absolute top-1/2 -translate-y-1/2 text-xs font-medium whitespace-nowrap text-gray-600 data-[side=end]:start-[calc(100%+4px)] data-[side=start]:end-[calc(100%+4px)] dark:text-gray-400',
  tooltip:
    'pointer-events-none absolute start-[calc(var(--start)+10px)] top-1/2 z-[100] grid max-w-[min(20rem,calc(100vw-16px))] -translate-y-1/2 gap-[5px] rounded-lg border border-gray-200 bg-white px-3 py-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[1.4] text-gray-900 shadow-lg [overflow-wrap:anywhere] dark:border-gray-700 dark:bg-gray-800 dark:text-white',
  tooltipHead: 'flex items-center gap-1.5',
  tooltipSwatch: 'inline-block h-2 w-2 flex-none rounded-full',
  tooltipDiamond: 'inline-block h-2 w-2 flex-none rotate-45 rounded-[1.5px]',
  tooltipTitle: 'font-semibold',
  tooltipGroup:
    'ms-auto rounded-full bg-gray-100 px-1.5 py-px text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-600 dark:bg-white/10 dark:text-gray-300',
  tooltipTime: 'tabular-nums text-gray-600 dark:text-gray-300',
  tooltipProgress: 'flex items-center gap-2 tabular-nums text-gray-600 dark:text-gray-300',
  tooltipProgressTrack:
    'relative h-[5px] w-18 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10',
  tooltipProgressFill: 'absolute inset-y-0 start-0 w-[var(--progress)]',
  tooltipHint: 'text-gray-600 dark:text-gray-300',
  tooltipAction:
    'mt-0.5 border-t border-t-gray-200 pt-[5px] text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-secondary-light-700 dark:border-t-gray-700 dark:text-secondary-light-400',
  fills: {
    accent: 'bg-secondary-light-500 dark:bg-secondary-light-400',
    success: 'bg-success-700 dark:bg-success-500',
    warning: 'bg-warning-700 dark:bg-warning-500',
    danger: 'bg-error-500',
    muted: 'bg-gray-600 dark:bg-gray-400',
  },
  customFill: '[background:var(--event-color)]',
} as const satisfies IGenuiGanttTheme;
