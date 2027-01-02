/**
 * @description Layout used by a {@link GenuiSchedule} node
 * @summary `week` renders one column per row against a shared clock ruler;
 * `timeline` renders each row as a horizontal lane on the same clock axis.
 * Mirrors the server-side guard enum.
 * @typedef {("week"|"timeline")} GenuiScheduleView
 * @memberOf module:gen-ui
 */
export type GenuiScheduleView = "week" | "timeline";

/**
 * @description Semantic tone shared by schedule/gantt events and blocks cells
 * @summary Maps to a host theme colour. A literal `color` on the event always
 * wins over the tone, which is why both fields exist.
 * @typedef {("accent"|"success"|"warning"|"danger"|"muted")} GenuiBlockTone
 * @memberOf module:gen-ui
 */
export type GenuiBlockTone =
  "accent" | "success" | "warning" | "danger" | "muted";

/**
 * @description A start/end span on a schedule or gantt axis
 * @summary Both endpoints use the same time format as the owning axis:
 * `HH:mm` clock time, `YYYY-MM-DD` date, or `YYYY-MM-DD HH:mm` datetime.
 * @typedef {Object} GenuiScheduleRange
 * @property {string} start Inclusive start timestamp.
 * @property {string} end End timestamp; for the date scale it is an inclusive
 * calendar day.
 * @memberOf module:gen-ui
 */
export interface GenuiScheduleRange {
  start: string;
  end: string;
}

/**
 * @description A single event or task on a schedule/gantt row
 * @typedef {Object} GenuiScheduleEvent
 * @property {string} start Inclusive start timestamp.
 * @property {string} end End timestamp.
 * @property {string} label Event label (aria name and visible text).
 * @property {string} [hint] Secondary line shown in tooltips and cards.
 * @property {GenuiBlockTone} [tone] Semantic colour; a `color` wins over it.
 * @property {string} [color] Literal `#hex`, `rgb()`/`hsl()` or host
 * `var(--dcf-…)` colour.
 * @property {string} [action] GenUI action id fired when the event is chosen.
 * @memberOf module:gen-ui
 */
export interface GenuiScheduleEvent extends GenuiScheduleRange {
  label: string;
  hint?: string;
  tone?: GenuiBlockTone;
  color?: string;
  action?: string;
}

/**
 * @description A labelled group of events rendered as one schedule row
 * @typedef {Object} GenuiScheduleGroup
 * @property {string} group Group heading.
 * @property {GenuiScheduleEvent[]} items Events, capped by
 * {@link GENUI_LIMITS.maxScheduleItemsPerGroup}.
 * @memberOf module:gen-ui
 */
export interface GenuiScheduleGroup {
  group: string;
  items: GenuiScheduleEvent[];
}

/**
 * @description A schedule row: either a bare event or a group of events
 * @typedef {GenuiScheduleEvent|GenuiScheduleGroup} GenuiScheduleRow
 * @memberOf module:gen-ui
 */
export type GenuiScheduleRow = GenuiScheduleEvent | GenuiScheduleGroup;

/**
 * @description A `schedule` node rendered as a week board or clock timeline
 * @typedef {Object} GenuiSchedule
 * @property {"schedule"} type Discriminator.
 * @property {string} [title] Optional heading.
 * @property {GenuiScheduleView} [view] `week` (default) or `timeline`.
 * @property {GenuiScheduleRange} axis Shared clock range all events must fit.
 * @property {GenuiScheduleRow[]} rows Rows, capped by
 * {@link GENUI_LIMITS.maxScheduleRows}.
 * @memberOf module:gen-ui
 */
export interface GenuiSchedule {
  type: "schedule";
  title?: string;
  view?: GenuiScheduleView;
  axis: GenuiScheduleRange;
  rows: GenuiScheduleRow[];
}

/**
 * @description A gantt task, an event plus progress and milestone state
 * @typedef {Object} GenuiGanttEvent
 * @property {string} start Inclusive start timestamp.
 * @property {string} end End timestamp; may equal `start` for a milestone.
 * @property {string} label Task label.
 * @property {string} [hint] Secondary line shown in tooltips.
 * @property {GenuiBlockTone} [tone] Semantic colour; a `color` wins over it.
 * @property {string} [color] Literal or host-token colour.
 * @property {string} [action] GenUI action id fired when the task is chosen.
 * @property {number} [progress] Completion percentage from 0 to 100.
 * @property {boolean} [milestone] Render as a milestone marker; `end`
 * defaults to `start` when omitted.
 * @memberOf module:gen-ui
 */
export interface GenuiGanttEvent extends GenuiScheduleEvent {
  progress?: number;
  milestone?: boolean;
}

/**
 * @description A gantt group with an optional independent axis and now marker
 * @typedef {Object} GenuiGanttGroup
 * @property {string} group Group heading.
 * @property {GenuiGanttEvent[]} items Tasks, capped by
 * {@link GENUI_LIMITS.maxScheduleItemsPerGroup}.
 * @property {GenuiScheduleRange} [axis] Per-group axis; falls back to the
 * root axis when omitted. All items in the group must use its scale.
 * @property {string} [now] "Now" timestamp within the effective axis; only
 * valid together with a group `axis`.
 * @property {string} [nowLabel] Localized label for the now marker.
 * @memberOf module:gen-ui
 */
export interface GenuiGanttGroup {
  group: string;
  items: GenuiGanttEvent[];
  axis?: GenuiScheduleRange;
  now?: string;
  nowLabel?: string;
}

/**
 * @description A gantt row: either a bare task or a task group
 * @typedef {GenuiGanttEvent|GenuiGanttGroup} GenuiGanttRow
 * @memberOf module:gen-ui
 */
export type GenuiGanttRow = GenuiGanttEvent | GenuiGanttGroup;

/**
 * @description A `gantt` node with clock/date/datetime axes and milestones
 * @typedef {Object} GenuiGantt
 * @property {"gantt"} type Discriminator.
 * @property {string} [title] Optional heading.
 * @property {GenuiScheduleRange} [axis] Root axis; inferred from the rows when
 * omitted.
 * @property {string} [now] Root "now" timestamp, used when a row has no group
 * axis of its own.
 * @property {string} [nowLabel] Localized label for the root now marker.
 * @property {GenuiGanttRow[]} rows Rows, capped by
 * {@link GENUI_LIMITS.maxScheduleRows}.
 * @memberOf module:gen-ui
 */
export interface GenuiGantt {
  type: "gantt";
  title?: string;
  axis?: GenuiScheduleRange;
  now?: string;
  nowLabel?: string;
  rows: GenuiGanttRow[];
}
