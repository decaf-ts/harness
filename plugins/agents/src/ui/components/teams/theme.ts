/**
 * @module harness-agents/ui/components/teams/theme
 * @description Theme of the Teams tab: the list, the team pane and its graph.
 */

/**
 * @description Class slots of the Teams tab
 * @interface IHarnessTeamTheme
 * @property {string} root - the pane column.
 * @property {string} header - the name and summary on the left, the actions on the right.
 * @property {string} heading - name over the summary.
 * @property {string} name - the name of the team.
 * @property {string} summary - how many agents and levels the team has.
 * @property {string} actions - Run and the menu.
 * @property {string} notices - what is under the header: error, refused change, failure of the tree.
 * @property {string} section - one section of the pane.
 * @property {string} sectionHeading - the muted title of a section.
 * @property {string} graphScroll - the box that scrolls the graph sideways, with its dotted canvas.
 * @property {string} graph - the positioned canvas of the graph.
 * @property {string} graphWires - the SVG wires of the graph.
 * @property {string} graphWire - one wire.
 * @property {string} graphNodes - the list of nodes.
 * @property {string} node - one node.
 * @property {string} nodeSelected - the chosen node.
 * @property {string} nodeName - the name of the node.
 * @property {string} nodeMeta - the model or the instructions line.
 * @property {string} addRow - Agent, Called by and Add, aligned at the bottom.
 * @property {string} addField - one field of the add row.
 * @property {string} addButton - the Add button, under the fields when narrow.
 * @property {string} chosenHead - the name and the buttons of the chosen agent.
 * @property {string} chosenTitle - the name of the chosen agent.
 * @property {string} chosenMeta - the level sentence.
 * @property {string} chosenActions - the move and remove buttons.
 * @property {string} iconButton - a square icon-only button.
 * @property {string} facts - provider, model and tools of the chosen agent.
 * @property {string} factList - one row of one fact.
 * @property {string} factTerm - the name of a fact.
 * @property {string} factValue - the value of a fact.
 * @property {string} field - one field with its label, control, error and help.
 * @property {string} fields - two fields side by side, stacked when narrow.
 * @property {string} control - a control of a field.
 * @property {string} help - the help under a control.
 * @property {string} error - a refusal of a field or an action.
 * @property {string} saveRow - what is not saved and the Save button at the right.
 * @property {string} dirty - the unsaved notice.
 * @property {string} status - the message for screen readers.
 * @property {string} issues - the list of refused issues.
 * @property {string} view - the view Team of the orchestration page: the tree and the lines under it.
 * @property {string} viewTree - the tree of the view.
 * @property {string} viewLines - the lines of who is at work under the tree.
 * @property {string} viewActions - the task and the state of an agent, at the right of its line.
 * @property {string} viewTask - the task button of a line.
 */
export interface IHarnessTeamTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly name: string;
  readonly summary: string;
  readonly actions: string;
  readonly notices: string;
  readonly section: string;
  readonly sectionHeading: string;
  readonly graphScroll: string;
  readonly graph: string;
  readonly graphWires: string;
  readonly graphWire: string;
  readonly graphNodes: string;
  readonly node: string;
  readonly nodeSelected: string;
  readonly nodeName: string;
  readonly nodeMeta: string;
  readonly addRow: string;
  readonly addField: string;
  readonly addButton: string;
  readonly chosenHead: string;
  readonly chosenTitle: string;
  readonly chosenMeta: string;
  readonly chosenActions: string;
  readonly iconButton: string;
  readonly facts: string;
  readonly factList: string;
  readonly factTerm: string;
  readonly factValue: string;
  readonly field: string;
  readonly fields: string;
  readonly control: string;
  readonly help: string;
  readonly error: string;
  readonly saveRow: string;
  readonly dirty: string;
  readonly status: string;
  readonly issues: string;
  readonly view: string;
  readonly viewTree: string;
  readonly viewLines: string;
  readonly viewActions: string;
  readonly viewTask: string;
}

const NODE =
  "absolute box-border flex cursor-pointer flex-col justify-center overflow-hidden rounded-lg border bg-[var(--dcf-harness-color-bg-elevated)] px-3 text-left text-[var(--dcf-harness-fg)] hover:border-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]";

export const harnessTeamTheme = {
  root: "flex min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex min-w-0 flex-wrap items-center gap-2",
  heading: "flex min-w-0 flex-1 flex-col",
  name: "m-0 min-w-0 truncate text-base leading-6 font-semibold",
  summary: "m-0 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-2 max-sm:ml-auto",
  notices: "flex min-w-0 flex-col gap-2",
  section: "flex min-w-0 flex-col",
  sectionHeading: "m-0 mb-3 text-sm leading-5 font-medium text-[var(--dcf-harness-fg-muted)]",
  graphScroll:
    "min-w-0 max-h-[32rem] overflow-auto rounded-lg border border-[var(--dcf-harness-color-border)] [background-image:radial-gradient(circle_at_1px_1px,var(--dcf-harness-color-border)_1px,transparent_0)] [background-size:16px_16px] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  graph: "relative",
  graphWires: "pointer-events-none absolute left-0 top-0",
  graphWire: "fill-none stroke-[var(--dcf-harness-fg-muted)] [stroke-width:1.5]",
  graphNodes: "relative m-0 flex list-none flex-col p-0",
  node: `${NODE} border-[var(--dcf-harness-color-border)]`,
  nodeSelected: `${NODE} border-[var(--dcf-harness-fg)]! ring-1 ring-[var(--dcf-harness-fg)]`,
  nodeName: "min-w-0 truncate text-sm leading-5 font-semibold",
  nodeMeta: "min-w-0 truncate text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  addRow: "mt-4 grid min-w-0 grid-cols-1 items-end gap-4 sm:grid-cols-[1fr_1fr_auto]",
  addField: "flex min-w-0 flex-col gap-1.5",
  addButton: "flex justify-end sm:justify-self-auto",
  chosenHead: "mt-4 flex min-w-0 flex-wrap items-start justify-between gap-2",
  chosenTitle: "m-0 min-w-0 truncate text-base leading-6 font-semibold",
  chosenMeta: "m-0 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  chosenActions: "flex shrink-0 items-center gap-2",
  iconButton: "size-7 px-0!",
  facts: "mt-3 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs",
  factList: "contents",
  factTerm: "m-0 text-[var(--dcf-harness-fg-muted)]",
  factValue: "m-0 min-w-0 break-words",
  field: "flex min-w-0 flex-col gap-1.5",
  fields: "grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2",
  control: "w-full",
  help: "m-0 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  saveRow: "mt-4 flex flex-wrap items-center justify-end gap-3",
  dirty: "text-xs text-[var(--dcf-harness-fg-muted)]",
  status: "sr-only",
  issues: "m-0 flex list-none flex-col gap-0.5 p-0",
  view: "flex min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  viewTree: "min-w-0",
  viewLines: "flex min-w-0 flex-col gap-3",
  viewActions: "flex flex-wrap items-center justify-end gap-2",
  viewTask: "max-w-48 truncate",
} as const satisfies IHarnessTeamTheme;
