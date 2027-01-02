import { GENUI_NATIVE_TYPES } from "../runtime/schema";

/** Every white-listed node `type`. Keep in sync with the repairNode switch —
 * validate_decaf_ui uses it to tell declared GenUI nodes apart from unrelated
 * `"type"` strings (e.g. file-tree's `{type:'file'}` children). */
export const GENUI_NODE_TYPES: ReadonlySet<string> = GENUI_NATIVE_TYPES

/** The validation error of a `progress` without a number from 0 to 100, after its node path. */
export const PROGRESS_VALUE_ERROR = "type 'progress' requires value (number 0..100)"
