import type { GenuiNode } from './node'

/**
 * @description A cell in a blocks matrix
 * @summary Either a plain string, `null` for an empty cell, or an object with
 * display text plus optional color/tone/subtext.
 * @typedef {string|null|Object} GenuiBlockCell
 * @memberOf module:gen-ui
 */
export type GenuiBlockCell =
  | string
  | null
  | {
      text: string;
      color?: string;
      tone?: "accent" | "success" | "warning" | "danger" | "muted";
      sub?: string;
    };

/**
 * @description One row in a blocks matrix
 * @typedef {Object} GenuiBlocksRow
 * @property {string} [label] Row label.
 * @property {GenuiBlockCell[]} cells Row cells.
 * @property {string} [color] Row color override.
 * @property {"fill"|"outline"|"plain"} [variant] Cell presentation.
 * @memberOf module:gen-ui
 */
export interface GenuiBlocksRow {
  label?: string;
  cells: GenuiBlockCell[];
  color?: string;
  variant?: "fill" | "outline" | "plain";
}

/**
 * @description Two-dimensional matrix of colored label cells
 * @typedef {Object} GenuiBlocks
 * @property {"blocks"} type Discriminator.
 * @property {GenuiBlocksRow[]} rows Matrix rows.
 * @property {number} [columns] Number of columns.
 * @property {string} [caption] Caption text.
 * @property {string} [title] Title text.
 * @memberOf module:gen-ui
 */
export interface GenuiBlocks {
  type: "blocks";
  rows: GenuiBlocksRow[];
  columns?: number;
  caption?: string;
  title?: string;
}

/**
 * @description Horizontal flex row
 * @typedef {Object} GenuiRow
 * @property {"row"} type Discriminator.
 * @property {GenuiNode[]} items Row children.
 * @property {boolean} [wrap] Allow wrapping.
 * @property {boolean} [spacer] Insert flexible space.
 * @property {"start"|"center"|"end"|"between"} [justify] Main-axis alignment.
 * @memberOf module:gen-ui
 */
export interface GenuiRow {
  type: "row";
  items: GenuiNode[];
  wrap?: boolean;
  spacer?: boolean;
  justify?: "start" | "center" | "end" | "between";
}

/**
 * @description Vertical flex column
 * @typedef {Object} GenuiCol
 * @property {"col"} type Discriminator.
 * @property {GenuiNode[]} items Column children.
 * @property {number} [gap] Gap between children.
 * @property {number} [width] Fixed width in pixels.
 * @memberOf module:gen-ui
 */
export interface GenuiCol {
  type: "col";
  items: GenuiNode[];
  gap?: number;
  width?: number;
}

/**
 * @description Fixed-column grid
 * @typedef {Object} GenuiGrid
 * @property {"grid"} type Discriminator.
 * @property {number} cols Column count.
 * @property {GenuiNode[]} items Grid children.
 * @memberOf module:gen-ui
 */
export interface GenuiGrid {
  type: "grid";
  cols: number;
  items: GenuiNode[];
}

/**
 * @description Card container with optional title and tone
 * @typedef {Object} GenuiCard
 * @property {"card"} type Discriminator.
 * @property {string} [title] Card title.
 * @property {string} [eyebrow] Small overline text.
 * @property {"info"|"success"|"warning"|"danger"} [tone] Semantic tone.
 * @property {string} [accent] Accent color.
 * @property {boolean} [flat] Remove elevation.
 * @property {GenuiNode[]} items Card children.
 * @memberOf module:gen-ui
 */
export interface GenuiCard {
  type: "card";
  title?: string;
  eyebrow?: string;
  tone?: "info" | "success" | "warning" | "danger";
  accent?: string;
  flat?: boolean;
  items: GenuiNode[];
}

/**
 * @description Bulleted list of text, title/desc pairs, or nodes
 * @typedef {Object} GenuiList
 * @property {"list"} type Discriminator.
 * @property {string} [filter] Filter text.
 * @property {Array<string|Object>} items List entries.
 * @memberOf module:gen-ui
 */
export interface GenuiList {
  type: "list";
  filter?: string;
  items: (string | { title: string; desc?: string } | GenuiNode)[];
}

/**
 * @description One tab and its child nodes
 * @typedef {Object} GenuiTab
 * @property {string} label Tab label.
 * @property {GenuiNode[]} items Tab content.
 * @memberOf module:gen-ui
 */
export interface GenuiTab {
  label: string;
  items: GenuiNode[];
}

/**
 * @description Tabbed container
 * @typedef {Object} GenuiTabs
 * @property {"tabs"} type Discriminator.
 * @property {GenuiTab[]} tabs The tabs.
 * @memberOf module:gen-ui
 */
export interface GenuiTabs {
  type: "tabs";
  tabs: GenuiTab[];
}

/**
 * @description One step in a steps node
 * @typedef {Object} GenuiStep
 * @property {string} title Step title.
 * @property {string} [desc] Step description.
 * @memberOf module:gen-ui
 */
export interface GenuiStep {
  title: string;
  desc?: string;
}

/**
 * @description Ordered progress steps
 * @typedef {Object} GenuiSteps
 * @property {"steps"} type Discriminator.
 * @property {number} [current] Current step index.
 * @property {GenuiStep[]} steps The steps.
 * @memberOf module:gen-ui
 */
export interface GenuiSteps {
  type: "steps";
  current?: number;
  steps: GenuiStep[];
}

/**
 * @description One accordion section
 * @typedef {Object} GenuiAccordionItem
 * @property {string} title Section title.
 * @property {GenuiNode[]} items Section content.
 * @memberOf module:gen-ui
 */
export interface GenuiAccordionItem {
  title: string;
  items: GenuiNode[];
}

/**
 * @description Collapsible sections
 * @typedef {Object} GenuiAccordion
 * @property {"accordion"} type Discriminator.
 * @property {GenuiAccordionItem[]} items The sections.
 * @memberOf module:gen-ui
 */
export interface GenuiAccordion {
  type: "accordion";
  items: GenuiAccordionItem[];
}

/**
 * @description Horizontally scrolling set of nodes
 * @typedef {Object} GenuiCarousel
 * @property {"carousel"} type Discriminator.
 * @property {GenuiNode[]} items Slide nodes.
 * @property {string} [title] Carousel title.
 * @property {number} [itemWidth] Slide width in pixels.
 * @property {number} [gap] Gap between slides.
 * @memberOf module:gen-ui
 */
export interface GenuiCarousel {
  type: "carousel";
  items: GenuiNode[];
  title?: string;
  itemWidth?: number;
  gap?: number;
}

/**
 * @description One panel of a before/after comparison
 * @typedef {Object} GenuiComparePanel
 * @property {string} src Image source.
 * @property {string} [label] Panel label.
 * @property {string} [alt] Alt text.
 * @property {string} [caption] Caption text.
 * @memberOf module:gen-ui
 */
export interface GenuiComparePanel {
  src: string;
  label?: string;
  alt?: string;
  caption?: string;
}

/**
 * @description Before/after image comparison
 * @typedef {Object} GenuiCompare
 * @property {"compare"} type Discriminator.
 * @property {string} [title] Comparison title.
 * @property {GenuiComparePanel} before The "before" panel.
 * @property {GenuiComparePanel} after The "after" panel.
 * @property {"side"|"stack"|"slider"} [mode] Layout mode.
 * @property {number} [height] Render height in pixels.
 * @memberOf module:gen-ui
 */
export interface GenuiCompare {
  type: "compare";
  title?: string;
  before: GenuiComparePanel;
  after: GenuiComparePanel;
  mode?: "side" | "stack" | "slider";
  height?: number;
}

/**
 * @description Breadcrumb trail
 * @typedef {Object} GenuiBreadcrumb
 * @property {"breadcrumb"} type Discriminator.
 * @property {string[]} items Trail labels.
 * @memberOf module:gen-ui
 */
export interface GenuiBreadcrumb {
  type: "breadcrumb";
  items: string[];
}
