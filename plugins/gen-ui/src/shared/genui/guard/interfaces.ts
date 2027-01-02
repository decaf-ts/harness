import type { GenuiSpec } from "../spec";
import type { GenuiDiagnostic } from "../runtime/diagnostics";

/** Result of `validateGenuiSpec`. */
export interface GenuiValidation {
  ok: boolean
  /** Human-readable problems, empty when `ok`. */
  errors: string[]
}

/* ---------------- repair ---------------- */

export interface RepairCtx {
  /** Nodes left in the budget; 0 stops the walk. */
  remaining: number
  /** Rows, list entries, and tree nodes omitted by their per-component caps. */
  truncatedTableRows: number
  truncatedListItems: number
  truncatedFileTreeItems: number
}

/** 延后围栏中的追加项引用检查，由面板按顺序合并后执行。 */
export interface GenuiValidationOptions {
  deferPanelReferences?: boolean
  /** The store already knows the operation mode independently of fence routing. */
  panelOperation?: 'replace' | 'append'
}

export interface GenuiProcessResult {
  /** Preserve the panel-delta validation mode when retrying partial repair. */
  deferPanelReferences?: boolean
  /** Canonical alias-normalized input value. */
  value: unknown
  /** Alias-normalized value, provided as an explicit descriptive alias. */
  normalized: unknown
  /** Canonical repaired value consumed by the renderer. */
  repaired: GenuiSpec | null
  /** Renderer-facing alias for `repaired`. */
  spec: GenuiSpec | null
  /** Structural and semantic validation errors. */
  errors: string[]
  /** Alias and native unknown-field warnings. */
  warnings: GenuiDiagnostic[]
  /** Native nodes declared in the canonical input, before repair drops. */
  declaredCount: number
  /** Nodes present in the repaired tree. */
  renderedCount: number
  /** Native nodes declared before repair, excluding custom payloads. */
  declaredNativeCount: number
  /** Native nodes present after repair, excluding custom and file-tree data. */
  renderedNativeCount: number
  /** All supported component nodes present after repair. */
  renderedTotalCount: number
}
