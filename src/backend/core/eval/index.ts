/**
 * @description Eval plane for the Phase-2 harness: suites, frozen datasets,
 * runs, per-case results, and prompt-variant comparisons.
 * @summary Aggregates the eval models, the eval error hierarchy, and the
 * {@link EvalService} that scores frozen datasets with deterministic graders
 * and optional LLM-seam invocations, applies the regression gate, and redacts
 * persisted error text.
 */
export * from "./models";
export * from "./errors";
export * from "./judge";
export * from "./judge-score";
export * from "./EvalService";
