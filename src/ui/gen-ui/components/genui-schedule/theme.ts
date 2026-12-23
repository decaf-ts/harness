/**
 * @module gen-ui/components/genui-schedule/theme
 * @description Tailwind class slots of the GenUI schedule renderer.
 * @summary Holds the class strings rendered by {@link GenuiScheduleComponent}. Every slot is a
 * plain Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string. Colours come only from the library palette (`gray-*`, `white`,
 * `secondary-light-*`, `success-*`, `warning-*` and `error-*`): muted text uses the AA-safe
 * `text-gray-500 dark:text-gray-400` pairing on neutral surfaces and `text-gray-600
 * dark:text-gray-300` on tinted event blocks, surfaces use `bg-white dark:bg-white/[0.03]` (shell)
 * or `bg-gray-50 dark:bg-white/[0.06]` (headings) and borders use `border-gray-200
 * dark:border-gray-700` (the lighter grid hairlines use `border-gray-200 dark:border-white/10`).
 * The week and timeline views select complete view slots (`*Timeline`) so no two competing
 * utilities meet on one element. Event tones are full state strings in {@link ScheduleToneClasses};
 * a model-supplied colour overrides them through the `--event-color` custom property bound by
 * `[ngStyle]`. Only the root keeps the non-BEM `dcf-genui-schedule` hook; the event block keeps
 * `dcf-genui-schedule-event` as the container-query hook (the component stylesheet keeps only the
 * host geometry, the container queries the utilities cannot express and the dark palette mixin).
 */

/**
 * @description Tone keys a schedule event can carry.
 * @typedef {('accent'|'success'|'warning'|'danger'|'muted')} ScheduleTone
 * @memberOf module:gen-ui/components/genui-schedule/theme
 */
export type ScheduleTone = 'accent' | 'success' | 'warning' | 'danger' | 'muted';

/**
 * @description Tailwind class slots rendered by the schedule renderer.
 * @summary The slots of the `schedule` node: the figure root, its title and empty state, the
 * scrolling shell, the week/timeline board and axis, the heading, ruler, tick, guide, row and track
 * slots for both views, the event control with its content, label, time and hint, the tone state
 * classes, the model-colour override, and the detail tooltip. Every slot is a utility class string;
 * modifier and view slots repeat their base classes so one class binding paints the whole element.
 * @property {string} root - Figure root hook.
 * @property {string} title - Optional figcaption title.
 * @property {string} empty - Empty-state paragraph.
 * @property {string} shell - Bordered scroll shell.
 * @property {string} viewport - Scrollable region (`role="region"`).
 * @property {string} board - Grid board base holding the axis and rows.
 * @property {string} axis - Week sticky clock-axis column.
 * @property {string} axisTimeline - Timeline axis row (grid, static, bottom rule).
 * @property {string} ruler - Week tick label ruler (body height).
 * @property {string} rulerTimeline - Timeline tick label ruler (head height).
 * @property {string} tick - Week middle clock tick label.
 * @property {string} tickFirst - Week first clock tick label (top pinned).
 * @property {string} tickLast - Week last clock tick label (bottom pinned).
 * @property {string} tickTimeline - Timeline middle clock tick label.
 * @property {string} tickTimelineFirst - Timeline first clock tick label (start pinned).
 * @property {string} tickTimelineLast - Timeline last clock tick label (end pinned).
 * @property {string} guide - Week horizontal position guide.
 * @property {string} guideTimeline - Timeline vertical position guide.
 * @property {string} row - Week schedule row.
 * @property {string} rowTimeline - Timeline schedule row (grid columns).
 * @property {string} rowDivider - Timeline divider between consecutive rows.
 * @property {string} heading - Week row heading cell.
 * @property {string} headingTimeline - Timeline row heading cell (sticky start column).
 * @property {string} axisHeading - Week axis heading cell (muted data typography).
 * @property {string} axisHeadingTimeline - Timeline axis heading cell.
 * @property {string} track - Week event track (body height).
 * @property {string} trackTimeline - Timeline event track (slot height per track).
 * @property {string} event - Week event control geometry, container hook and base ink.
 * @property {string} eventTimeline - Timeline event control geometry, container hook and base ink.
 * @property {string} eventCustom - Model-colour overrides for the event leading rule and tint.
 * @property {Readonly<Record<ScheduleTone, string>>} tones - Event leading-rule and tint per tone.
 * @property {string} eventContent - Event content grid inset inside the block.
 * @property {string} eventLabel - Event label line.
 * @property {string} eventTime - Event time line inside a grouped event.
 * @property {string} eventTimeOnly - Event time line of a standalone event (carries the
 * `dcf-genui-schedule-time-only` hook so the short-block container rule keeps it visible).
 * @property {string} eventHint - Event hint line.
 * @property {string} tooltip - Week event detail popover (`role="tooltip"`).
 * @property {string} tooltipTimeline - Timeline event detail popover.
 * @property {string} tooltipTime - Tooltip time line.
 * @interface IGenuiScheduleTheme
 * @memberOf module:gen-ui/components/genui-schedule/theme
 */
export interface IGenuiScheduleTheme {
  readonly root: string;
  readonly title: string;
  readonly empty: string;
  readonly shell: string;
  readonly viewport: string;
  readonly board: string;
  readonly axis: string;
  readonly axisTimeline: string;
  readonly ruler: string;
  readonly rulerTimeline: string;
  readonly tick: string;
  readonly tickFirst: string;
  readonly tickLast: string;
  readonly tickTimeline: string;
  readonly tickTimelineFirst: string;
  readonly tickTimelineLast: string;
  readonly guide: string;
  readonly guideTimeline: string;
  readonly row: string;
  readonly rowTimeline: string;
  readonly rowDivider: string;
  readonly heading: string;
  readonly headingTimeline: string;
  readonly axisHeading: string;
  readonly axisHeadingTimeline: string;
  readonly track: string;
  readonly trackTimeline: string;
  readonly event: string;
  readonly eventTimeline: string;
  readonly eventCustom: string;
  readonly tones: Readonly<Record<ScheduleTone, string>>;
  readonly eventContent: string;
  readonly eventLabel: string;
  readonly eventTime: string;
  readonly eventTimeOnly: string;
  readonly eventHint: string;
  readonly tooltip: string;
  readonly tooltipTimeline: string;
  readonly tooltipTime: string;
}

const TICK_TYPE =
  'absolute px-1 text-xs leading-[calc(var(--dcf-font-size)*20/14)] tabular-nums whitespace-nowrap text-gray-500 dark:text-gray-400';
const HEADING_BASE =
  'box-border flex items-center overflow-hidden bg-gray-50 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[1.25] font-medium text-gray-900 [overflow-wrap:anywhere] dark:bg-white/[0.06] dark:text-white';
const HEADING_TIMELINE =
  'box-border sticky start-0 z-[1] flex h-auto min-h-9 items-center justify-start overflow-hidden border-e border-e-gray-200 bg-gray-50 px-2 py-1 text-start text-[length:calc(var(--dcf-font-size)*13/14)] leading-[1.25] font-medium text-gray-900 [overflow-wrap:anywhere] dark:border-e-white/10 dark:bg-white/[0.06] dark:text-white';
const AXIS_HEADING_WEEK =
  'box-border flex h-9 items-center justify-center overflow-hidden border-b border-b-gray-200 bg-gray-50 px-2 text-center text-xs leading-[1.25] font-normal text-gray-500 [overflow-wrap:anywhere] dark:border-b-white/10 dark:bg-white/[0.06] dark:text-gray-400';
const AXIS_HEADING_TIMELINE =
  'box-border sticky start-0 z-[1] flex h-auto min-h-9 items-center justify-start overflow-hidden border-e border-e-gray-200 bg-gray-50 px-2 py-1 text-start text-xs leading-[1.25] font-normal text-gray-500 [overflow-wrap:anywhere] dark:border-e-white/10 dark:bg-white/[0.06] dark:text-gray-400';
const EVENT_BASE =
  'absolute box-border cursor-pointer overflow-hidden rounded-md border-0 border-s-2 p-0 text-start text-gray-900 transition-colors duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500 dark:text-white dark:focus-visible:outline-primary-400';
const TOOLTIP_BASE =
  'pointer-events-none absolute z-[5] grid max-w-[min(18rem,calc(100vw-16px))] gap-1 rounded-[10px] border border-gray-200 bg-white px-3 py-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[1.35] text-gray-900 shadow-lg [overflow-wrap:anywhere] dark:border-gray-700 dark:bg-gray-800 dark:text-white';

/**
 * @description Tailwind classes consumed by the GenUI schedule renderer template.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces that
 * all slots of {@link IGenuiScheduleTheme} are covered. The published `genui-schedule*` hooks were
 * converted into palette utilities; the stylesheet keeps the host geometry, the event
 * container-query rules and the dark palette mixin.
 * @const genuiScheduleTheme
 * @type {IGenuiScheduleTheme}
 * @memberOf module:gen-ui/components/genui-schedule/theme
 */
export const genuiScheduleTheme = {
  root: 'dcf-genui-schedule m-0 min-w-0',
  title:
    'mb-2 block text-[length:calc(var(--dcf-font-size)*15/14)] leading-[1.3] font-medium text-gray-900 dark:text-white',
  empty: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[1.4] text-gray-500 dark:text-gray-400',
  shell:
    'overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]',
  viewport:
    'overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  board: 'grid',
  axis: 'sticky start-0 z-[1] bg-gray-50 dark:bg-white/[0.06]',
  axisTimeline:
    'static z-[1] grid grid-cols-[clamp(5.5rem,14%,9rem)_minmax(0,1fr)] border-b border-b-gray-200 bg-gray-50 dark:border-b-white/10 dark:bg-white/[0.06]',
  ruler: 'relative h-[clamp(9rem,calc(var(--minutes)*0.0666667rem),44rem)]',
  rulerTimeline: 'relative h-9',
  tick: `${TICK_TYPE} top-[var(--position)] w-full -translate-y-1/2 text-end`,
  tickFirst: `${TICK_TYPE} top-1 w-full text-end`,
  tickLast: `${TICK_TYPE} bottom-1 w-full text-end`,
  tickTimeline: `${TICK_TYPE} top-1/2 start-[var(--position)] w-auto -translate-x-1/2 -translate-y-1/2 text-center`,
  tickTimelineFirst: `${TICK_TYPE} top-1/2 start-1 w-auto -translate-y-1/2 text-center`,
  tickTimelineLast: `${TICK_TYPE} top-1/2 end-1 w-auto -translate-y-1/2 text-center`,
  guide:
    'pointer-events-none absolute inset-x-0 top-[var(--position)] border-t border-t-gray-200 dark:border-t-white/10',
  guideTimeline:
    'pointer-events-none absolute inset-y-0 start-[var(--position)] border-s border-s-gray-200 dark:border-s-white/10',
  row: 'min-w-0 border-s border-s-gray-200 dark:border-s-white/10',
  rowTimeline: 'grid min-w-0 grid-cols-[clamp(5.5rem,14%,9rem)_minmax(0,1fr)]',
  rowDivider: 'border-t border-t-gray-200 dark:border-t-white/10',
  heading: `${HEADING_BASE} h-9 justify-center border-b border-b-gray-200 px-2 text-center dark:border-b-white/10`,
  headingTimeline: HEADING_TIMELINE,
  axisHeading: AXIS_HEADING_WEEK,
  axisHeadingTimeline: AXIS_HEADING_TIMELINE,
  track:
    'relative h-[clamp(9rem,calc(var(--minutes)*0.0666667rem),44rem)]',
  trackTimeline: 'relative h-[calc(3.25rem*var(--tracks))]',
  event: `${EVENT_BASE} top-[var(--start)] start-[calc(var(--track-start)+2px)] h-[var(--length)] w-[calc(var(--track-width)-4px)] dcf-genui-schedule-event`,
  eventTimeline: `${EVENT_BASE} start-[var(--start)] top-[calc(3.25rem*var(--track)+3px)] h-[calc(3.25rem-6px)] w-[var(--length)] dcf-genui-schedule-event`,
  eventCustom:
    '[border-inline-start-color:var(--event-color)] [background:color-mix(in_srgb,var(--event-color)_10%,transparent)] hover:[background:color-mix(in_srgb,var(--event-color)_16%,transparent)]',
  tones: {
    accent:
      'border-s-secondary-light-500 bg-secondary-light-500/10 hover:bg-secondary-light-500/15 dark:border-s-secondary-light-400 dark:bg-secondary-light-400/10 dark:hover:bg-secondary-light-400/15',
    success:
      'border-s-success-700 bg-success-700/10 hover:bg-success-700/15 dark:border-s-success-500 dark:bg-success-500/10 dark:hover:bg-success-500/15',
    warning:
      'border-s-warning-700 bg-warning-700/10 hover:bg-warning-700/15 dark:border-s-warning-500 dark:bg-warning-500/10 dark:hover:bg-warning-500/15',
    danger:
      'border-s-error-500 bg-error-500/10 hover:bg-error-500/15 dark:border-s-error-400 dark:bg-error-400/10 dark:hover:bg-error-400/15',
    muted:
      'border-s-gray-500 bg-gray-500/10 hover:bg-gray-500/15 dark:border-s-gray-400 dark:bg-gray-400/10 dark:hover:bg-gray-400/15',
  },
  eventContent:
    'dcf-genui-schedule-content absolute inset-x-1.5 inset-y-1 grid content-start gap-0.5 overflow-hidden leading-[1.25]',
  eventLabel:
    'dcf-genui-schedule-label truncate text-[length:calc(var(--dcf-font-size)*13/14)] font-medium text-gray-900 dark:text-white',
  eventTime:
    'dcf-genui-schedule-time truncate text-xs tabular-nums text-gray-600 dark:text-gray-300',
  eventTimeOnly:
    'dcf-genui-schedule-time dcf-genui-schedule-time-only truncate text-xs tabular-nums text-gray-600 dark:text-gray-300',
  eventHint:
    'dcf-genui-schedule-hint truncate text-xs text-gray-600 dark:text-gray-300',
  tooltip: `${TOOLTIP_BASE} top-[var(--start)] start-[calc(0.5rem+4px)]`,
  tooltipTimeline: `${TOOLTIP_BASE} top-1 start-[var(--start)]`,
  tooltipTime: 'tabular-nums text-gray-500 dark:text-gray-400',
} as const satisfies IGenuiScheduleTheme;
