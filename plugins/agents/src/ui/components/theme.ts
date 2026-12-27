/**
 * @module harness-ui/studio/theme
 * @description Tailwind class slots of the harness studio hierarchy and team-run pages.
 * @summary Holds the class strings rendered by {@link HarnessAgentHierarchyPage} and
 * {@link HarnessAgenticRunPage}. Every slot is a Tailwind class string; a class that changes
 * between palettes carries its `dark:` counterpart in the same string, and every colour comes
 * from the library palette. State slots (`itemActive`, `buttonPrimary`, `buttonDanger`, the
 * graph node variants and the status/message tone maps) are complete class strings so the
 * template binds one slot per element state.
 */

const BUTTON =
  "inline-flex min-h-6 cursor-pointer items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-900 no-underline hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400";

const BUTTON_PRIMARY =
  "inline-flex min-h-6 cursor-pointer items-center justify-center gap-1 rounded-lg border border-transparent bg-primary-500 px-2.5 py-1.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*13/14)] font-semibold text-white no-underline hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-transparent dark:bg-primary-500 dark:text-white dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400";

const BUTTON_DANGER =
  "inline-flex min-h-6 cursor-pointer items-center justify-center gap-1 rounded-lg border border-error-600 bg-white px-2.5 py-1.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*13/14)] text-error-700 no-underline hover:bg-error-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-error-400 dark:bg-white/[0.04] dark:text-error-400 dark:hover:bg-error-500/10 dark:focus-visible:outline-primary-400";

const BUTTON_SMALL = "min-h-6 px-2 py-1 text-[length:calc(var(--dcf-font-size)*11/14)]";

const INPUT =
  "min-h-8 w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300 dark:focus:ring-primary-300/20";

const ICON_BUTTON =
  "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-gray-200 bg-white font-[inherit] text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400";

const PANEL =
  "flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-white/[0.03]";

const FIELD =
  "flex flex-col gap-1 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-700 dark:text-gray-300";

const GRAPH_HINT = "m-0 text-xs text-gray-500 dark:text-gray-400";

const GRAPH_LAYOUT =
  "grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(13rem,17rem)]";

const GRAPH_SCROLL =
  "overflow-auto max-h-[32rem] min-h-48 rounded-lg border border-gray-200 bg-gray-50 [background-image:radial-gradient(circle_at_1px_1px,var(--color-gray-300)_1px,transparent_0)] [background-size:22px_22px] [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.02] dark:[background-image:radial-gradient(circle_at_1px_1px,var(--color-gray-700)_1px,transparent_0)] dark:focus-visible:outline-primary-400";

const GRAPH_NODE =
  "absolute box-border flex cursor-pointer flex-col gap-0.5 overflow-hidden rounded-[0.625rem] border bg-white p-2.5 text-gray-900 shadow-sm transition-colors hover:border-gray-400 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:bg-white/[0.04] dark:text-white dark:hover:border-gray-500 dark:focus-visible:outline-primary-400";

const GRAPH_NODE_DEFAULT = `${GRAPH_NODE} border-gray-200 dark:border-gray-700`;
const GRAPH_NODE_ROOT = `${GRAPH_NODE} border-primary-500 dark:border-primary-400`;
const GRAPH_NODE_SELECTED = `${GRAPH_NODE} border-primary-500 ring-2 ring-primary-100 dark:border-primary-400 dark:ring-primary-500/20`;

const BADGE =
  "inline-flex items-center rounded-full border border-gray-200 px-1.5 py-px text-[length:calc(var(--dcf-font-size)*10/14)] font-bold tracking-[0.04em] text-gray-600 uppercase dark:border-gray-600 dark:text-gray-300";
const BADGE_ROOT =
  "inline-flex items-center rounded-full border border-primary-500 px-1.5 py-px text-[length:calc(var(--dcf-font-size)*10/14)] font-bold tracking-[0.04em] text-primary-700 uppercase dark:border-primary-400 dark:text-primary-400";

/**
 * @description Tailwind class slots rendered by the agent hierarchy builder page.
 * @summary Colours come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `error-*`); there is no off-palette hex and every colour utility carries its `dark:`
 * counterpart. Only the root keeps a stable non-BEM `dcf-harness-agent-hierarchy` hook.
 * Graph nodes are positioned by the layout coordinates through `[ngStyle]`; their visual
 * classes still live here.
 * @property {string} root - Root page column and its root hook.
 * @property {string} header - Header row holding the title and nav actions.
 * @property {string} heading - Title/subtitle column.
 * @property {string} title - Page title typography.
 * @property {string} subtitle - Page subtitle typography.
 * @property {string} actions - Header nav action row.
 * @property {string} button - Neutral library button surface and focus ring.
 * @property {string} buttonPrimary - Primary library button surface and focus ring.
 * @property {string} buttonDanger - Danger library button surface and focus ring.
 * @property {string} buttonSmall - Compact sizing modifier appended to a button slot.
 * @property {string} link - Router-link action text decoration reset.
 * @property {string} alert - Error alert text.
 * @property {string} status - Success status text.
 * @property {string} issues - Validation issues panel.
 * @property {string} issuesTitle - Validation issues heading.
 * @property {string} issueList - Validation issues list reset.
 * @property {string} issue - One validation issue row.
 * @property {string} issueCode - Validation issue code label.
 * @property {string} body - Two-column body layout.
 * @property {string} aside - Hierarchy list aside column.
 * @property {string} asideHead - Hierarchy list head row.
 * @property {string} subtitleStrong - Aside section title.
 * @property {string} list - Hierarchy list reset.
 * @property {string} item - One hierarchy item button surface.
 * @property {string} itemActive - Selected hierarchy item button; repeats the `item` classes plus the active modifiers.
 * @property {string} itemName - Hierarchy item name typography.
 * @property {string} itemMeta - Hierarchy item metadata line.
 * @property {string} empty - Dashed empty-state card.
 * @property {string} emptyTitle - Empty-state card title.
 * @property {string} emptyText - Empty-state card body text.
 * @property {string} editor - Editor column flow.
 * @property {string} panel - Editor panel surface.
 * @property {string} panelHead - Panel head row.
 * @property {string} panelTitle - Panel title typography.
 * @property {string} panelActions - Panel action row.
 * @property {string} meta - Panel metadata count line.
 * @property {string} dirty - Unsaved draft status badge.
 * @property {string} form - Form column flow.
 * @property {string} row - Responsive field row.
 * @property {string} field - One label/control column.
 * @property {string} input - Library control surface and focus pattern.
 * @property {string} formActions - Form action row.
 * @property {string} confirm - Confirmation panel surface.
 * @property {string} confirmInline - Inline confirmation spacing modifier.
 * @property {string} confirmText - Confirmation prompt text.
 * @property {string} confirmActions - Confirmation action row.
 * @property {string} add - Add-child form grid.
 * @property {string} graphHint - Graph hint line.
 * @property {string} graphLayout - Graph and detail side-by-side layout.
 * @property {string} graphScroll - Scrollable graph region with dotted canvas.
 * @property {string} graph - Relative graph canvas.
 * @property {string} graphWires - Absolute SVG wires layer.
 * @property {string} graphWire - Graph wire stroke.
 * @property {string} graphNodes - Absolute node list layer.
 * @property {string} graphNode - Default graph node card.
 * @property {string} graphNodeRoot - Root graph node card.
 * @property {string} graphNodeSelected - Selected graph node card.
 * @property {string} graphNodeRootSelected - Selected root graph node card.
 * @property {string} graphNodeHead - Graph node header row.
 * @property {string} graphNodeLabel - Graph node label typography.
 * @property {string} graphNodeMeta - Graph node metadata line.
 * @property {string} graphNodeInstructions - Graph node instructions line.
 * @property {string} badge - Default graph node badge.
 * @property {string} badgeRoot - Root graph node badge.
 * @property {string} iconButton - Icon-only reorder button surface.
 * @property {string} detail - Detail side panel surface.
 * @property {string} detailTitle - Detail panel title typography.
 * @property {string} detailList - Detail list grid.
 * @property {string} detailTerm - Detail list term.
 * @property {string} detailValue - Detail list value.
 * @property {string} nodeEditor - Node editor form column flow.
 * @interface IHarnessHierarchyTheme
 * @memberOf module:harness-ui/studio/theme
 */
export interface IHarnessHierarchyTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly subtitle: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly buttonDanger: string;
  readonly buttonSmall: string;
  readonly link: string;
  readonly alert: string;
  readonly status: string;
  readonly issues: string;
  readonly issuesTitle: string;
  readonly issueList: string;
  readonly issue: string;
  readonly issueCode: string;
  readonly body: string;
  readonly aside: string;
  readonly asideHead: string;
  readonly subtitleStrong: string;
  readonly list: string;
  readonly item: string;
  readonly itemActive: string;
  readonly itemName: string;
  readonly itemMeta: string;
  readonly empty: string;
  readonly emptyTitle: string;
  readonly emptyText: string;
  readonly editor: string;
  readonly panel: string;
  readonly panelHead: string;
  readonly panelTitle: string;
  readonly panelActions: string;
  readonly meta: string;
  readonly dirty: string;
  readonly form: string;
  readonly row: string;
  readonly field: string;
  readonly input: string;
  readonly formActions: string;
  readonly confirm: string;
  readonly confirmInline: string;
  readonly confirmText: string;
  readonly confirmActions: string;
  readonly add: string;
  readonly graphHint: string;
  readonly graphLayout: string;
  readonly graphScroll: string;
  readonly graph: string;
  readonly graphWires: string;
  readonly graphWire: string;
  readonly graphNodes: string;
  readonly graphNode: string;
  readonly graphNodeRoot: string;
  readonly graphNodeSelected: string;
  readonly graphNodeRootSelected: string;
  readonly graphNodeHead: string;
  readonly graphNodeLabel: string;
  readonly graphNodeMeta: string;
  readonly graphNodeInstructions: string;
  readonly badge: string;
  readonly badgeRoot: string;
  readonly iconButton: string;
  readonly detail: string;
  readonly detailTitle: string;
  readonly detailList: string;
  readonly detailTerm: string;
  readonly detailValue: string;
  readonly nodeEditor: string;
}

/** @description Tailwind classes consumed by the hierarchy builder template. @const harnessHierarchyTheme @type {IHarnessHierarchyTheme} */
export const harnessHierarchyTheme = {
  root: "dcf-harness-agent-hierarchy flex flex-col gap-3 p-4 text-gray-900 dark:text-white",
  header: "flex flex-wrap items-start justify-between gap-2",
  heading: "flex flex-col gap-0.5",
  title: "m-0 text-xl leading-tight font-[650]",
  subtitle: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-500 dark:text-gray-400",
  actions: "flex flex-wrap items-center gap-1.5",
  button: BUTTON,
  buttonPrimary: BUTTON_PRIMARY,
  buttonDanger: BUTTON_DANGER,
  buttonSmall: BUTTON_SMALL,
  link: "no-underline",
  alert: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-error-700 dark:text-error-400",
  status: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-success-700 dark:text-success-400",
  issues:
    "flex flex-col gap-1 rounded-lg border border-error-600 p-2 text-error-700 dark:border-error-400 dark:text-error-400",
  issuesTitle:
    "m-0 text-xs font-bold tracking-[0.04em] uppercase text-error-700 dark:text-error-400",
  issueList: "m-0 flex list-none flex-col gap-1 p-0",
  issue: "flex gap-1.5 text-xs",
  issueCode:
    "font-bold tracking-[0.03em] uppercase text-error-700 dark:text-error-400",
  body: "grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(13rem,17rem)_minmax(0,1fr)]",
  aside: "flex flex-col gap-2",
  asideHead: "flex items-center justify-between gap-1.5",
  subtitleStrong: "m-0 text-sm font-[650]",
  list: "m-0 flex list-none flex-col gap-1.5 p-0",
  item: "flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-left font-[inherit] text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400",
  itemActive:
    "flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-primary-500 bg-primary-50 px-2.5 py-2 text-left font-[inherit] text-gray-900 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-primary-400 dark:bg-primary-500/[0.12] dark:text-white dark:hover:bg-primary-500/[0.12] dark:focus-visible:outline-primary-400",
  itemName: "text-[length:calc(var(--dcf-font-size)*13/14)] font-semibold",
  itemMeta: "text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400",
  empty:
    "flex flex-col gap-1 rounded-lg border border-dashed border-gray-300 p-3 dark:border-gray-600",
  emptyTitle: "m-0 text-sm font-[650]",
  emptyText: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-500 dark:text-gray-400",
  editor: "flex min-w-0 flex-col gap-3",
  panel: PANEL,
  panelHead: "flex flex-wrap items-center justify-between gap-2",
  panelTitle: "m-0 text-[length:calc(var(--dcf-font-size)*15/14)] font-[650]",
  panelActions: "flex flex-wrap gap-1.5",
  meta: "text-xs text-gray-500 dark:text-gray-400",
  dirty:
    "text-[length:calc(var(--dcf-font-size)*11/14)] font-bold tracking-[0.04em] text-warning-700 uppercase dark:text-warning-400",
  form: "flex flex-col gap-2",
  row: "grid grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]",
  field: FIELD,
  input: INPUT,
  formActions: "flex flex-wrap gap-1.5",
  confirm:
    "flex flex-col gap-1.5 rounded-lg border border-warning-500 p-2 text-gray-900 dark:border-warning-400 dark:text-white",
  confirmInline: "mt-1.5",
  confirmText: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)]",
  confirmActions: "flex flex-wrap gap-1.5",
  add: "grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(8rem,1fr)_minmax(8rem,1fr)_auto]",
  graphHint: GRAPH_HINT,
  graphLayout: GRAPH_LAYOUT,
  graphScroll: GRAPH_SCROLL,
  graph: "relative",
  graphWires: "pointer-events-none absolute inset-0",
  graphWire: "fill-none stroke-gray-400 stroke-2 dark:stroke-gray-500",
  graphNodes: "absolute inset-0 m-0 list-none p-0",
  graphNode: GRAPH_NODE_DEFAULT,
  graphNodeRoot: GRAPH_NODE_ROOT,
  graphNodeSelected: GRAPH_NODE_SELECTED,
  graphNodeRootSelected: GRAPH_NODE_SELECTED,
  graphNodeHead: "flex min-w-0 items-center gap-1.5",
  graphNodeLabel:
    "truncate text-[length:calc(var(--dcf-font-size)*13/14)] font-[650] text-gray-900 dark:text-white",
  graphNodeMeta: "truncate text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400",
  graphNodeInstructions:
    "truncate text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 italic dark:text-gray-400",
  badge: BADGE,
  badgeRoot: BADGE_ROOT,
  iconButton: ICON_BUTTON,
  detail:
    "flex min-w-0 flex-col gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-700 dark:bg-white/[0.03]",
  detailTitle: "m-0 text-sm font-[650]",
  detailList:
    "m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 gap-y-1 text-xs",
  detailTerm: "text-gray-500 dark:text-gray-400",
  detailValue: "m-0 [overflow-wrap:anywhere]",
  nodeEditor: "flex flex-col gap-1.5",
} as const satisfies IHarnessHierarchyTheme;

/**
 * @description Tailwind class slots rendered by the agentic team-run page.
 * @summary Colours come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*`); there is no off-palette hex and every colour utility carries
 * its `dark:` counterpart. Only the root keeps a stable non-BEM
 * `dcf-harness-agentic-run` hook. The status/message maps are complete class strings.
 * @property {string} root - Root page column and its root hook.
 * @property {string} header - Page header row.
 * @property {string} heading - Title/subtitle column.
 * @property {string} title - Page title.
 * @property {string} subtitle - Page subtitle line.
 * @property {string} link - Back-to-agents link.
 * @property {string} controls - Orchestrator/request/actions control grid.
 * @property {string} field - One control column.
 * @property {string} label - Control label typography.
 * @property {string} input - Library field control surface.
 * @property {string} textarea - Request textarea minimum height and resize.
 * @property {string} actions - Run/stop action row.
 * @property {string} button - Neutral library button surface.
 * @property {string} buttonPrimary - Primary library button surface.
 * @property {string} hint - Empty/no-agent hint line.
 * @property {string} alert - Error alert surface.
 * @property {string} warning - Warning line.
 * @property {string} warningInline - Inline budget-exceeded warning.
 * @property {string} statusbar - Status/stream/usage row.
 * @property {string} chip - Status chip base.
 * @property {Readonly<Record<string, string>>} statusTone - Status chip text tone per status value.
 * @property {string} stream - Stream state text.
 * @property {string} usage - Token usage summary text.
 * @property {string} body - Tree and conversation layout grid.
 * @property {string} panel - Surface panel shared by tree and conversation.
 * @property {string} treePanel - Tree panel column.
 * @property {string} panelTitle - Panel title typography.
 * @property {string} tree - Delegation tree list reset.
 * @property {string} treeItem - One delegation tree item.
 * @property {string} node - Delegation tree node button; reaches full width with default surface.
 * @property {string} nodeActive - Selected delegation tree node button.
 * @property {string} nodeGlyph - Tree glyph text.
 * @property {string} nodeLabel - Delegation node label.
 * @property {string} nodeMeta - Delegation node metadata.
 * @property {string} nodeState - Delegation node state base.
 * @property {Readonly<Record<string, string>>} nodeStateTone - Delegation node state tone per status value.
 * @property {string} empty - Empty/loading status line.
 * @property {string} conversation - Conversation panel column.
 * @property {string} conversationHead - Conversation header row.
 * @property {string} conversationMeta - Conversation metadata line.
 * @property {string} transcript - Scrollable transcript log.
 * @property {string} message - Message bubble base.
 * @property {Readonly<Record<string, string>>} messageRoleTone - Message bubble tone per role.
 * @property {string} role - Speaker role label.
 * @property {string} text - Message body text.
 * @property {string} tool - Tool call block.
 * @property {string} toolResult - Tool result block modifier.
 * @property {string} pre - Tool output preformatted block.
 * @property {string} marker - Transcript marker line.
 * @property {string} markerStatus - Status marker emphasis.
 * @interface IHarnessAgenticTheme
 * @memberOf module:harness-ui/studio/theme
 */
export interface IHarnessAgenticTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly subtitle: string;
  readonly link: string;
  readonly controls: string;
  readonly field: string;
  readonly label: string;
  readonly input: string;
  readonly textarea: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly hint: string;
  readonly alert: string;
  readonly warning: string;
  readonly warningInline: string;
  readonly statusbar: string;
  readonly chip: string;
  readonly statusTone: Readonly<Record<string, string>>;
  readonly stream: string;
  readonly usage: string;
  readonly body: string;
  readonly panel: string;
  readonly treePanel: string;
  readonly panelTitle: string;
  readonly tree: string;
  readonly treeItem: string;
  readonly node: string;
  readonly nodeActive: string;
  readonly nodeGlyph: string;
  readonly nodeLabel: string;
  readonly nodeMeta: string;
  readonly nodeState: string;
  readonly nodeStateTone: Readonly<Record<string, string>>;
  readonly empty: string;
  readonly conversation: string;
  readonly conversationHead: string;
  readonly conversationMeta: string;
  readonly transcript: string;
  readonly message: string;
  readonly messageRoleTone: Readonly<Record<string, string>>;
  readonly role: string;
  readonly text: string;
  readonly tool: string;
  readonly toolResult: string;
  readonly pre: string;
  readonly marker: string;
  readonly markerStatus: string;
}

const NODE_BUTTON =
  "flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-left font-[inherit] text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400";

const MESSAGE_BASE = "rounded-lg px-2 py-1.5 text-gray-900 dark:text-white";

/** @description Tailwind classes consumed by the agentic team-run template. @const harnessAgenticTheme @type {IHarnessAgenticTheme} */
export const harnessAgenticTheme = {
  root: "dcf-harness-agentic-run flex flex-col gap-3 p-4 text-gray-900 dark:text-white",
  header: "flex flex-wrap items-start justify-between gap-3",
  heading: "flex flex-col gap-0.5",
  title: "m-0 text-xl leading-tight font-[650]",
  subtitle: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-500 dark:text-gray-400",
  link: "text-[length:calc(var(--dcf-font-size)*13/14)] text-primary-700 underline hover:text-primary-800 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-primary-400 dark:hover:text-primary-300 dark:focus-visible:outline-primary-400",
  controls:
    "grid grid-cols-1 items-end gap-2 lg:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)_auto]",
  field: "flex min-w-0 flex-col gap-1",
  label: "text-xs font-semibold text-gray-600 dark:text-gray-300",
  input: INPUT,
  textarea: "min-h-10 resize-y",
  actions: "flex gap-1.5",
  button: BUTTON,
  buttonPrimary: BUTTON_PRIMARY,
  hint: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-500 dark:text-gray-400",
  alert:
    "m-0 rounded-lg bg-error-50 px-2.5 py-2 text-[length:calc(var(--dcf-font-size)*13/14)] text-error-700 dark:bg-error-500/10 dark:text-error-400",
  warning: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-warning-700 dark:text-warning-400",
  warningInline: "font-semibold text-warning-700 dark:text-warning-400",
  statusbar: "flex flex-wrap items-center gap-2.5 text-xs",
  chip: "rounded-full bg-gray-100 px-2 py-0.5 font-semibold dark:bg-white/10",
  statusTone: {
    idle: "text-gray-600 dark:text-gray-300",
    running: "text-primary-700 dark:text-primary-400",
    done: "text-success-700 dark:text-success-400",
    error: "text-error-700 dark:text-error-400",
    cancelled: "text-warning-700 dark:text-warning-400",
    interrupted: "text-warning-700 dark:text-warning-400",
  },
  stream: "text-gray-500 dark:text-gray-400",
  usage: "text-gray-500 dark:text-gray-400",
  body: "grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(14rem,18rem)_minmax(0,1fr)]",
  panel:
    "min-w-0 rounded-xl border border-gray-200 bg-white p-2.5 dark:border-gray-700 dark:bg-white/[0.03]",
  treePanel: "flex flex-col",
  panelTitle: "m-0 mb-1.5 text-[length:calc(var(--dcf-font-size)*15/14)] font-[650]",
  tree: "m-0 flex list-none flex-col gap-1 p-0",
  treeItem: "m-0",
  node: NODE_BUTTON,
  nodeActive: `${NODE_BUTTON} border-primary-500 bg-primary-50 hover:bg-primary-50 dark:border-primary-400 dark:bg-primary-500/[0.12] dark:hover:bg-primary-500/[0.12]`,
  nodeGlyph: "me-1 text-gray-400 dark:text-gray-500",
  nodeLabel: "text-[length:calc(var(--dcf-font-size)*13/14)] font-semibold",
  nodeMeta: "text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400",
  nodeState: "text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold",
  nodeStateTone: {
    running: "text-primary-700 dark:text-primary-400",
    done: "text-success-700 dark:text-success-400",
    error: "text-error-700 dark:text-error-400",
    default: "text-gray-600 dark:text-gray-300",
  },
  empty: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-500 dark:text-gray-400",
  conversation: "flex flex-col",
  conversationHead: "flex flex-wrap items-baseline justify-between gap-2",
  conversationMeta: "text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400",
  transcript: "mt-1.5 flex max-h-[32rem] flex-col gap-2 overflow-y-auto",
  message: MESSAGE_BASE,
  messageRoleTone: {
    user: `${MESSAGE_BASE} border-s-[3px] border-primary-500 bg-gray-50 dark:border-primary-400 dark:bg-white/[0.04]`,
    assistant: `${MESSAGE_BASE} border-s-[3px] border-success-500 bg-gray-50 dark:border-success-400 dark:bg-white/[0.04]`,
    system: `${MESSAGE_BASE} border-s-[3px] border-gray-400 bg-gray-50 dark:border-gray-500 dark:bg-white/[0.04]`,
  },
  role: "text-[length:calc(var(--dcf-font-size)*11/14)] font-bold tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400",
  text: "mt-0.5 text-[length:calc(var(--dcf-font-size)*13/14)] whitespace-pre-wrap break-words",
  tool: "rounded-lg border border-dashed border-gray-300 px-2 py-1.5 dark:border-gray-600",
  toolResult:
    "rounded-lg border border-gray-300 px-2 py-1.5 dark:border-gray-700",
  pre: "mt-1 max-h-48 overflow-y-auto rounded-md bg-gray-100 p-1.5 text-xs whitespace-pre-wrap break-words text-gray-900 dark:bg-white/[0.06] dark:text-white",
  marker: "m-0 text-xs text-gray-500 italic dark:text-gray-400",
  markerStatus: "m-0 text-xs text-gray-500 italic dark:text-gray-400",
} as const satisfies IHarnessAgenticTheme;
