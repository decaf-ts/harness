/**
 * @module harness-ui/graph/graph-canvas/theme
 * @description Tailwind class slots of the harness task-graph canvas.
 * @summary Holds the class strings rendered by {@link GraphCanvas}. Every slot
 * is a plain Tailwind class string; a class that changes between palettes
 * carries its `dark:` counterpart in the same string. Colours come only from
 * the library palette (`primary-*`, `success-*`, `warning-*`, `error-*` and
 * `gray-*`), muted text uses the AA-safe `text-gray-500 dark:text-gray-400`
 * pairing and surfaces use `bg-white dark:bg-white/[0.03]`. The two records are
 * keyed by the API unions, so the compiler forces an entry for every
 * `TaskStatus` and `TaskPriority`, and every entry repeats the base classes it
 * composes so one class binding paints the whole node.
 */
import type { TaskPriority, TaskStatus } from '@decaf-ts/harness-core/ui/common';

/**
 * @description Tailwind class slots rendered by the task-graph canvas.
 * @summary Modifier slots (`buttonGhost`, `zoomButton`, `zoomValue`,
 * `nodeFocused`, `nodePicked`) repeat the base classes they compose, so one
 * class binding renders the whole element; a property a modifier overrides is
 * carried only by the modifier, never duplicated from its base. The layout
 * breakpoints are expressed as `max-[900px]:`/`max-[480px]:` utilities.
 * @property {string} root - Root column layout, padding and base text colour.
 * @property {string} header - Header row holding the title and the actions.
 * @property {string} title - Graph heading typography.
 * @property {string} actions - Header action button row.
 * @property {string} button - Action button surface, focus ring and disabled state.
 * @property {string} buttonGhost - Transparent variant of {@link IHarnessGraphCanvasTheme.button}.
 * @property {string} srOnly - Visually hidden paragraph for the live announcement and the help text.
 * @property {string} banner - Error and cycle banner surface.
 * @property {string} toolbar - Legend and zoom row.
 * @property {string} legend - Edge-kind legend list.
 * @property {string} legendItem - One legend entry.
 * @property {string} legendLine - Solid legend line of a `decomposes` edge.
 * @property {string} legendLineDashed - Dashed legend line of a `depends` edge.
 * @property {string} legendLineCritical - Solid brand legend line of the critical path.
 * @property {string} viewBar - Row over the canvas of the graph view: the filter, the order select and the view actions.
 * @property {string} filterSelect - Width of the filter and order selects.
 * @property {string} viewActions - End of the view bar holding the projection badge, Export and Plan again, at the right.
 * @property {string} zoom - Zoom button group.
 * @property {string} zoomButton - Zoom step button, repeating the button surface.
 * @property {string} zoomValue - Zoom reset button showing the current percentage.
 * @property {string} focusTitle - Full-title banner of a focused, truncated node.
 * @property {string} focusLabel - Uppercase label of the full-title banner.
 * @property {string} help - Visible keyboard help paragraph.
 * @property {string} stage - Stage grid holding the viewport and the inspector.
 * @property {string} stageInspector - Stage grid with the inspector column, stacked below 900 px.
 * @property {string} viewport - Focusable scrollable canvas viewport.
 * @property {string} svg - Graph SVG surface.
 * @property {string} edge - Directed edge line.
 * @property {string} edgeCritical - Directed edge of the critical path.
 * @property {string} arrow - Arrowhead path of the edge marker.
 * @property {string} node - Node group interaction cursor.
 * @property {string} nodeAccent - Priority accent bar of a node without a priority.
 * @property {string} nodeFocused - Node box in the focused state.
 * @property {string} nodePicked - Node box in the picked state.
 * @property {string} nodeCritical - Node box of the critical path, neither picked nor focused.
 * @property {string} nodeDrop - Node box of a task that may take the dragged one.
 * @property {string} nodeDragged - Node group that goes with the pointer.
 * @property {string} nodeTitle - Node title text, never below the 13 px floor.
 * @property {string} nodeStatus - Node status text.
 * @property {string} inspector - Inspector panel surface.
 * @property {string} inspectorHead - Inspector title row.
 * @property {string} inspectorTitle - Inspector node title.
 * @property {string} inspectorClose - Inspector close button.
 * @property {string} inspectorMeta - Inspector metadata grid.
 * @property {string} inspectorMetaTerm - Metadata term label.
 * @property {string} inspectorMetaValue - Metadata value.
 * @property {string} inspectorPriorityCritical - Critical priority value colour.
 * @property {string} inspectorGroup - One relation group (parent, dependencies, children).
 * @property {string} inspectorGroupTitle - Relation group heading.
 * @property {string} inspectorList - Relation list reset.
 * @property {string} inspectorListItem - One relation list entry.
 * @property {string} inspectorLink - Relation link button focusing the related node.
 * @property {string} inspectorState - Relation status label.
 * @property {string} inspectorActions - Row of the inspector actions (Open the task, Run now), at the right.
 * @property {string} inspectorId - Trailing node id.
 * @property {string} state - Loading and empty state paragraph.
 * @interface IHarnessGraphCanvasTheme
 * @memberOf module:harness-ui/graph/graph-canvas/theme
 */
export interface IHarnessGraphCanvasTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonGhost: string;
  readonly srOnly: string;
  readonly banner: string;
  readonly toolbar: string;
  readonly legend: string;
  readonly legendItem: string;
  readonly legendLine: string;
  readonly legendLineDashed: string;
  readonly legendLineCritical: string;
  readonly viewBar: string;
  readonly filterSelect: string;
  readonly viewActions: string;
  readonly zoom: string;
  readonly zoomButton: string;
  readonly zoomValue: string;
  readonly focusTitle: string;
  readonly focusLabel: string;
  readonly help: string;
  readonly stage: string;
  readonly stageInspector: string;
  readonly viewport: string;
  readonly svg: string;
  readonly edge: string;
  readonly edgeCritical: string;
  readonly arrow: string;
  readonly node: string;
  readonly nodeAccent: string;
  readonly nodeFocused: string;
  readonly nodePicked: string;
  readonly nodeCritical: string;
  readonly nodeDrop: string;
  readonly nodeDragged: string;
  readonly nodeTitle: string;
  readonly nodeStatus: string;
  readonly inspector: string;
  readonly inspectorHead: string;
  readonly inspectorTitle: string;
  readonly inspectorClose: string;
  readonly inspectorMeta: string;
  readonly inspectorMetaTerm: string;
  readonly inspectorMetaValue: string;
  readonly inspectorPriorityCritical: string;
  readonly inspectorGroup: string;
  readonly inspectorGroupTitle: string;
  readonly inspectorList: string;
  readonly inspectorListItem: string;
  readonly inspectorLink: string;
  readonly inspectorState: string;
  readonly inspectorActions: string;
  readonly inspectorId: string;
  readonly state: string;
  readonly nodeBox: Readonly<Record<TaskStatus, string>>;
  readonly priorityAccent: Readonly<Record<TaskPriority, string>>;
}

/**
 * @description Theme of the task-graph canvas.
 * @summary `as const satisfies` keeps the class strings literal while the
 * compiler enforces that every {@link TaskStatus} is covered by `nodeBox` and
 * every {@link TaskPriority} by `priorityAccent`. The status borders use
 * `success-*` for `done`, `primary-*` for `in_progress`, `warning-*` for
 * `in_review`, `error-*` for `blocked` and the neutral base otherwise; the
 * priority accents use `gray-*`, `primary-*`, `warning-*` and `error-*`.
 * @const harnessGraphCanvasTheme
 * @type {IHarnessGraphCanvasTheme}
 * @memberOf module:harness-ui/graph/graph-canvas/theme
 */
export const harnessGraphCanvasTheme = {
  root: 'dcf-harness-graph-canvas flex flex-col gap-3 p-3 text-gray-900 max-[480px]:p-2 dark:text-white',
  header: 'flex flex-wrap items-center justify-between gap-2',
  title: 'm-0 text-xl font-semibold',
  actions: 'flex flex-wrap gap-2',
  button:
    'inline-flex min-h-9 cursor-pointer items-center justify-center rounded-[10px] border border-gray-200 bg-white px-3 text-gray-900 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  buttonGhost:
    'inline-flex min-h-9 cursor-pointer items-center justify-center rounded-[10px] border border-gray-200 bg-transparent px-3 text-gray-900 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  srOnly: 'sr-only',
  banner:
    'flex flex-wrap items-center gap-2 rounded-[10px] border border-error-500 bg-error-50 px-3 py-2 text-gray-900 dark:border-error-400 dark:bg-error-500/10 dark:text-white',
  toolbar: 'flex flex-wrap items-center justify-between gap-2',
  legend: 'flex flex-wrap gap-3 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-gray-500 dark:text-gray-400',
  legendItem: 'inline-flex items-center gap-1',
  legendLine:
    'inline-block h-0 w-7 border-t-2 border-solid border-gray-400 dark:border-gray-500',
  legendLineDashed:
    'inline-block h-0 w-7 border-t-2 border-dashed border-gray-400 dark:border-gray-500',
  legendLineCritical:
    'inline-block h-0 w-7 border-t-2 border-solid border-primary-500 dark:border-primary-400',
  viewBar: 'flex flex-wrap items-center gap-2',
  filterSelect: 'w-40',
  viewActions: 'ms-auto flex flex-wrap justify-end gap-2',
  zoom: 'inline-flex items-center gap-1',
  zoomButton:
    'inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-[10px] border border-gray-200 bg-white px-2 text-gray-900 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  zoomValue:
    'inline-flex min-h-9 min-w-14 cursor-pointer items-center justify-center rounded-[10px] border border-gray-200 bg-white px-2 text-gray-900 tabular-nums transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  focusTitle:
    'm-0 flex flex-wrap items-baseline gap-2 rounded-[10px] border border-gray-200 border-l-[3px] border-l-primary-500 bg-white px-3 py-2 text-[length:calc(var(--dcf-font-size)*13.6/14)] dark:border-gray-700 dark:border-l-primary-400 dark:bg-white/[0.03]',
  focusLabel:
    'text-[length:calc(var(--dcf-font-size)*11.2/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  help: 'm-0 rounded-[10px] bg-gray-50 px-3 py-2 text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400',
  stage: 'grid grid-cols-[minmax(0,1fr)] items-stretch gap-3',
  stageInspector:
    'grid grid-cols-[minmax(0,1fr)_minmax(240px,320px)] items-stretch gap-3 max-[900px]:grid-cols-[minmax(0,1fr)]',
  viewport:
    'flex overflow-auto rounded-[10px] border border-gray-200 bg-white scroll-p-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.03] dark:focus-visible:outline-primary-400',
  svg: 'm-auto block flex-none',
  edge: 'fill-none stroke-2 stroke-gray-400 dark:stroke-gray-500',
  edgeCritical: 'fill-none stroke-[2.5] stroke-primary-500 dark:stroke-primary-400',
  arrow: 'stroke-none fill-gray-500 dark:fill-gray-400',
  node: 'cursor-pointer outline-none',
  nodeAccent: 'fill-transparent',
  nodeFocused:
    'fill-white stroke-[2.5] stroke-primary-500 transition-colors dark:fill-white/[0.03] dark:stroke-primary-400',
  nodePicked:
    'fill-primary-50 stroke-[1.5] stroke-primary-500 transition-colors dark:fill-primary-500/10 dark:stroke-primary-400',
  nodeCritical:
    'fill-white stroke-[2.5] stroke-primary-500 dark:fill-white/[0.03] dark:stroke-primary-400',
  nodeDrop: 'fill-primary-50 stroke-2 stroke-primary-500 dark:fill-primary-500/15 dark:stroke-primary-400',
  nodeDragged: 'cursor-grabbing opacity-60',
  nodeTitle: 'fill-gray-900 text-[length:calc(var(--dcf-font-size)*13/14)] font-semibold dark:fill-white',
  nodeStatus: 'fill-gray-500 text-[length:calc(var(--dcf-font-size)*11/14)] dark:fill-gray-400',
  inspector:
    'flex max-h-full flex-col gap-3 overflow-auto rounded-[10px] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-white/[0.03]',
  inspectorHead: 'flex items-start justify-between gap-2',
  inspectorTitle: 'm-0 text-base leading-[1.3] font-semibold',
  inspectorClose:
    'h-8 w-8 flex-none cursor-pointer rounded-[10px] border border-gray-200 bg-transparent text-[length:calc(var(--dcf-font-size)*17.6/14)] text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  inspectorMeta: 'm-0 grid grid-cols-2 gap-2',
  inspectorMetaTerm:
    'm-0 text-[length:calc(var(--dcf-font-size)*10.88/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  inspectorMetaValue: 'm-0 text-[length:calc(var(--dcf-font-size)*13.6/14)] font-semibold',
  inspectorPriorityCritical:
    'text-error-600 dark:text-error-400',
  inspectorGroup: 'flex flex-col gap-1',
  inspectorGroupTitle:
    'm-0 text-[length:calc(var(--dcf-font-size)*11.2/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  inspectorList: 'm-0 flex list-none flex-col gap-1 p-0',
  inspectorListItem: 'flex items-baseline justify-between gap-2',
  inspectorLink:
    'cursor-pointer border-0 bg-transparent p-0 text-left text-[length:calc(var(--dcf-font-size)*13.12/14)] text-primary-600 hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-primary-400 dark:focus-visible:outline-primary-400',
  inspectorState: 'flex-none text-[length:calc(var(--dcf-font-size)*11.2/14)] text-gray-500 dark:text-gray-400',
  inspectorActions: 'flex flex-wrap justify-end gap-2',
  inspectorId:
    'mt-auto font-mono text-[length:calc(var(--dcf-font-size)*10.88/14)] break-all text-gray-500 dark:text-gray-400',
  state: 'm-0 p-4 text-center opacity-90',
  nodeBox: {
    backlog:
      'fill-white stroke-[1.5] stroke-gray-300 transition-colors dark:fill-white/[0.03] dark:stroke-gray-600',
    todo: 'fill-white stroke-[1.5] stroke-gray-400 transition-colors dark:fill-white/[0.03] dark:stroke-gray-500',
    in_progress:
      'fill-white stroke-[1.5] stroke-primary-500 transition-colors dark:fill-white/[0.03] dark:stroke-primary-400',
    in_review:
      'fill-white stroke-[1.5] stroke-warning-500 transition-colors dark:fill-white/[0.03] dark:stroke-warning-400',
    done: 'fill-white stroke-[1.5] stroke-success-500 transition-colors dark:fill-white/[0.03] dark:stroke-success-400',
    blocked:
      'fill-white stroke-[1.5] stroke-error-500 transition-colors dark:fill-white/[0.03] dark:stroke-error-400',
    cancelled:
      'fill-white stroke-[1.5] stroke-gray-300 transition-colors dark:fill-white/[0.03] dark:stroke-gray-600',
  },
  priorityAccent: {
    low: 'fill-gray-500 dark:fill-gray-400',
    medium: 'fill-primary-500 dark:fill-primary-400',
    high: 'fill-warning-500 dark:fill-warning-400',
    critical: 'fill-error-500 dark:fill-error-400',
  },
} as const satisfies IHarnessGraphCanvasTheme;
