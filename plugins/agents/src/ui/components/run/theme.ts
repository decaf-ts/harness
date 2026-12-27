/**
 * @module harness-agents/ui/components/run/theme
 * @description Tailwind class slots of the Agents team-run screen.
 * @summary Every slot is a Tailwind class string; a class that changes between palettes
 * carries its `dark:` counterpart in the same string, and every colour comes from the
 * library palette. State slots are complete class strings so the template binds one slot
 * per element state.
 */

const BUTTON =
  "inline-flex min-h-6 cursor-pointer items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-900 no-underline hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400";

const BUTTON_PRIMARY =
  "inline-flex min-h-6 cursor-pointer items-center justify-center gap-1 rounded-lg border border-transparent bg-primary-500 px-2.5 py-1.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*13/14)] font-semibold text-white no-underline hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-transparent dark:bg-primary-500 dark:text-white dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400";



const INPUT =
  "min-h-8 w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 font-[inherit] text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300 dark:focus:ring-primary-300/20";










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
 * @interface IHarnessRunTheme
 * @memberOf module:harness-agents/ui/components/run/theme
 */
export interface IHarnessRunTheme {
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

/** @description Tailwind classes consumed by the agentic team-run template. @const harnessRunTheme @type {IHarnessRunTheme} */
export const harnessRunTheme = {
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
} as const satisfies IHarnessRunTheme;
