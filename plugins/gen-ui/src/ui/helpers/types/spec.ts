import type { WHEN_OPS } from './constants'
import type { GenuiNode } from './node'

/**
 * @description A conditional operator name
 * @typedef {string} GenuiWhenOp
 * @memberOf module:gen-ui
 */
export type GenuiWhenOp = (typeof WHEN_OPS)[number];

/**
 * @description Conditional predicate controlling visibility or enablement
 * @typedef {Object} GenuiWhen
 * @property {string} field Field, answer, or group id to read.
 * @property {GenuiWhenOp} op Comparison operator.
 * @property {string|number|boolean|Array<string|number>} [value] Operand; its
 * meaning depends on `op` (absent for `empty`/`not-empty`/`checked`).
 * @memberOf module:gen-ui
 */
export interface GenuiWhen {
  field: string;
  op: GenuiWhenOp;
  value?: string | number | boolean | (string | number)[];
}

/**
 * @description Layout and conditional hints mixed into every node
 * @typedef {Object} GenuiLayoutHints
 * @property {number} [span] Grid span (columns) for this node.
 * @property {GenuiWhen} [when] Render the node only when this predicate holds.
 * @property {GenuiWhen} [enableWhen] Keep the node visible but disabled until
 * this predicate holds.
 * @property {string} [disabledReason] Localized/plain reason shown while gated.
 * @memberOf module:gen-ui
 */
export interface GenuiLayoutHints {
  span?: number;
  when?: GenuiWhen;
  enableWhen?: GenuiWhen;
  disabledReason?: string;
}

/**
 * @description Number formatting for a computed field
 * @typedef {Object} GenuiComputedFormat
 * @property {string} [locale] BCP 47 locale; defaults to the runtime locale.
 * @property {"decimal"|"currency"|"percent"} [style] Intl number style.
 * @property {string} [currency] ISO currency code for `style: "currency"`.
 * @property {number} [minimumFractionDigits] Minimum fraction digits.
 * @property {number} [maximumFractionDigits] Maximum fraction digits.
 * @memberOf module:gen-ui
 */
export interface GenuiComputedFormat {
  locale?: string;
  style?: "decimal" | "currency" | "percent";
  currency?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
}

/**
 * @description A derived numeric field evaluated from other values
 * @typedef {Object} GenuiComputed
 * @property {string} id Identifier referenced by `{ $computed: "id" }`.
 * @property {string} expr Sandboxed math expression.
 * @property {GenuiComputedFormat} [format] Optional display formatting.
 * @memberOf module:gen-ui
 */
export interface GenuiComputed {
  id: string;
  expr: string;
  format?: GenuiComputedFormat;
}

/**
 * @description A reference to a computed field inside table/chart data
 * @typedef {Object} GenuiComputedRef
 * @property {string} $computed The computed field id.
 * @memberOf module:gen-ui
 */
export interface GenuiComputedRef {
  $computed: string;
}

/**
 * @description A pre-resolved computed cell with display text
 * @typedef {Object} GenuiComputedCell
 * @property {number} value The numeric value.
 * @property {string} formatted The display string.
 * @memberOf module:gen-ui
 */
export interface GenuiComputedCell {
  value: number;
  formatted: string;
}

/**
 * @description Top-level envelope for a renderable GenUI specification
 * @typedef {Object} GenuiSpec
 * @property {string} [title] Optional block title.
 * @property {number} [gap] Vertical gap between root items.
 * @property {boolean} [panel] Route this spec to the session panel instead of
 * rendering inline.
 * @property {boolean} [append] Append to the existing panel spec instead of
 * replacing it (panel mode only).
 * @property {GenuiComputed[]} [computed] Derived numeric fields.
 * @property {GenuiNode[]} items Root nodes in render order.
 * @memberOf module:gen-ui
 */
export interface GenuiSpec {
  title?: string;
  gap?: number;
  panel?: boolean;
  append?: boolean;
  computed?: GenuiComputed[];
  items: GenuiNode[];
}
