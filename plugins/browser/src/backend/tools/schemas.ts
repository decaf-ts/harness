/**
 * @module harness-browser/backend/tools/schemas
 * @description Names and argument schemas of the browser tools.
 */

/** Tools that act on the browser, in registration order. */
export const BROWSER_TOOL_IDS = [
  "browser_start",
  "browser_goto",
  "browser_refresh",
  "browser_restore_state",
  "browser_new_tab",
  "browser_switch_tab",
  "browser_close_tab",
  "browser_click",
  "browser_input",
  "browser_reveal_offscreen",
  "browser_scroll_next_screen",
  "browser_scroll_to_page",
  "browser_execute_script",
  "browser_observe",
  "browser_view_elements",
  "browser_wait",
] as const;

/** Tool that reads archived observations. */
export const BROWSER_RECALL_ID = "browser_recall";

/** Name of a tool that acts on the browser. */
export type BrowserToolId = (typeof BROWSER_TOOL_IDS)[number];

/** One argument; `required` marks it as mandatory. */
interface IParameter {
  readonly type: "string" | "integer" | "number" | "boolean" | "array";
  readonly description: string;
  readonly required?: true;
  readonly enum?: readonly string[];
  readonly items?: { readonly type: "string" };
}

/** JSON Schema of the arguments of one tool. */
export interface IBrowserToolParameters {
  [key: string]: unknown;
  type: "object";
  additionalProperties: false;
  properties: Record<string, Omit<IParameter, "required">>;
  required: string[];
}

function schema(parameters: Record<string, IParameter>): IBrowserToolParameters {
  return {
    type: "object",
    additionalProperties: false,
    properties: Object.fromEntries(
      Object.entries(parameters).map(([name, parameter]) => {
        const { type, description, items } = parameter;
        return [
          name,
          { type, description, ...(items ? { items } : {}), ...(parameter.enum ? { enum: parameter.enum } : {}) },
        ];
      })
    ),
    required: Object.keys(parameters).filter((name) => parameters[name]?.required === true),
  };
}

const direction = (description: string): IParameter => ({
  type: "string",
  required: true,
  enum: ["up", "down"],
  description,
});
const container: IParameter = {
  type: "integer",
  required: true,
  description: "Scroll-container index from [container:N].",
};

/** Argument schemas of every tool, the recall included. */
export const PARAMETER_SCHEMAS: Readonly<Record<BrowserToolId | typeof BROWSER_RECALL_ID, IBrowserToolParameters>> = {
  browser_start: schema({
    url: { type: "string", required: true, description: "URL to open in Chromium." },
  }),
  browser_goto: schema({
    url: { type: "string", required: true, description: "URL to navigate the active tab to." },
  }),
  browser_refresh: schema({}),
  browser_restore_state: schema({
    stateId: {
      type: "string",
      required: true,
      description: "Exact checkpoint state ID, including its subversion when present, such as tab0-dom3.2.",
    },
  }),
  browser_new_tab: schema({
    url: { type: "string", description: "Optional URL to open in the new tab." },
  }),
  browser_switch_tab: schema({
    tabId: {
      type: "string",
      required: true,
      description:
        "Tab ID to activate, e.g. tab1 from [tab:tab1]. The displayed tab:tab1 and [tab:tab1] forms are also accepted.",
    },
  }),
  browser_close_tab: schema({
    tabIds: {
      type: "array",
      items: { type: "string" },
      description: "Tab IDs to close, e.g. tab1 (also accepts tab:tab1 or [tab:tab1]); omit for the active tab.",
    },
  }),
  browser_click: schema({
    elementIndex: {
      type: "integer",
      required: true,
      description: "Numeric [N] or <N> element marker from the current DOM snapshot.",
    },
    expectText: {
      type: "string",
      description: "Optional visible text required after the click; checked for up to 5 seconds.",
    },
    expectUrl: {
      type: "string",
      description: "Optional exact final URL required after the click; checked for up to 5 seconds.",
    },
  }),
  browser_input: schema({
    elementIndex: {
      type: "integer",
      required: true,
      description: "Numeric <N> input marker from the current DOM snapshot.",
    },
    text: { type: "string", required: true, description: "Text or value to enter." },
    clear: { type: "boolean", description: "Clear the existing value first; defaults to true." },
    pressEnter: { type: "boolean", description: "Press Enter after input; defaults to false." },
    expectText: {
      type: "string",
      description: "Optional visible text required after input; checked for up to 5 seconds.",
    },
    expectUrl: {
      type: "string",
      description: "Optional exact final URL required after input; checked for up to 5 seconds.",
    },
  }),
  browser_reveal_offscreen: schema({
    direction: direction("Direction of the OFF-SCREEN block."),
    container,
    target: { type: "string", description: "Optional element/text copied from the OFF-SCREEN block." },
  }),
  browser_scroll_next_screen: schema({ direction: direction("Direction to explore."), container }),
  browser_scroll_to_page: schema({
    page: { type: "number", required: true, description: "Target P page position from the scroll map." },
    container,
  }),
  browser_execute_script: schema({
    script: {
      type: "string",
      description: "JavaScript function body executed in the active page; omit to load the guide only.",
    },
    guide: { type: "boolean", description: "Load the extraction guide for structured data and repeating lists." },
  }),
  browser_observe: schema({
    format: {
      type: "string",
      enum: ["html", "markdown"],
      description: "Snapshot representation; defaults to html. Markdown fetches the full accessibility tree.",
    },
  }),
  browser_view_elements: schema({
    viewIds: {
      type: "array",
      required: true,
      items: { type: "string" },
      description: "View IDs from [view:ID] markers.",
    },
  }),
  browser_wait: schema({
    seconds: { type: "number", required: true, description: "Seconds to wait before continuing." },
  }),
  browser_recall: schema({
    mode: {
      type: "string",
      enum: ["bundles", "records"],
      description:
        "bundles (default) lists archived page visits; records lists the structured extractions of the session.",
    },
    bundleId: { type: "string", description: "Read one archived page visit's observation sources." },
    observationId: {
      type: "string",
      description: "Read an archived page observation after navigation, compaction or browser restart.",
    },
    query: { type: "string", description: "With observationId: exact source text to locate in the archived page." },
    recordOffset: { type: "integer", description: "With observationId, zero-based structured source-record index." },
    offset: {
      type: "integer",
      description: "Zero-based list offset, or character offset when reading an observation.",
    },
    limit: {
      type: "integer",
      description:
        "Entries per page, 1-30 (default 20). With observationId: characters to return, 1-12000 (default 12000).",
    },
  }),
};
