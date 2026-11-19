/**
 * @module harness-genui
 * @description GenUI for the decaf harness
 * @summary Ports the audit-required capability surface of upstream
 * `@changfenhuang/dsh-genui` 0.16.0 (SAA-2026 verdict: CLEAN): the shared guard
 * pipeline and runtime limits in `genui/`, the JSON fence repair/parse helpers
 * in `shared/`, the two model tools ({@link RenderUiTool},
 * {@link ValidateGenuiTool}), the bundled `genui` skill provider, the fence
 * prompt sections, the turn-boundary fence-repair loop, the action relay, and
 * the `/genui` HTTP surface. The package is loaded as an allowlist-gated harness
 * plugin through {@link genuiBundle}.
 */
export * from "./bundle.js";
export * from "./config.js";
export * from "./contracts.js";
export * from "./errors.js";
export * from "./fences/feedback.js";
export * from "./genui/guard.js";
export * from "./genui/parse-partial.js";
export * from "./genui/spec.js";
export * from "./genui/runtime/index.js";
export * from "./genui/runtime/diagnostics.js";
export * from "./genui/runtime/limits.js";
export * from "./genui/runtime/normalize.js";
export {
  COMPONENT_SCHEMAS,
  GENUI_NATIVE_TYPES,
  GENUI_SPEC_SCHEMA,
  getComponentSchema,
} from "./genui/runtime/schema.js";
export type {
  ComponentFieldKind,
  ComponentRecordSchema,
  ComponentSchema,
} from "./genui/runtime/schema.js";
export * from "./genui/runtime/value-utils.js";
export * from "./genui/safe-math.js";
export * from "./genui/computed.js";
export * from "./genui/conditions.js";
export * from "./genui/file-link.js";
export * from "./genui/map-data.js";
export * from "./genui/submission-registry.js";
export * from "./genui/table-details.js";
export * from "./shared/fence-language.js";
export * from "./shared/fence-repair.js";
export * from "./shared/fence-resolve.js";
export * from "./shared/panel-merge.js";
export * from "./prompts.js";
export * from "./skill/GenuiSkillProvider.js";
export * from "./tools/genui.tools.js";
export * from "./tools/genui-diagnostic.js";
export * from "./tools/inline-content-diagnostic.js";
export * from "./services/GenuiActionService.js";
export * from "./services/GenuiAssetService.js";
export * from "./services/GenuiFenceFeedbackService.js";
export * from "./http/GenuiController.js";
