/**
 * @module harness-terminal
 * @description Terminal front-door surface for the decaf harness
 * @summary Ports the user-facing capabilities of the upstream `dsh-tui` plugin:
 * the model-facing {@link AskUserQuestionTool}, the exclusive question-provider
 * seat in {@link TerminalQuestionsService}, the fail-closed approval handler in
 * {@link TerminalApprovalService}, the persisted {@link TerminalInteraction}
 * rows managed by {@link TerminalInteractionService}, the web surface in
 * {@link TerminalSurfaceService}, and the `/terminal/interactions` routes in
 * {@link TerminalController}. The package is loaded as an allowlist-gated
 * harness plugin through {@link terminalBundle}. Layout is v2: `shared/` holds
 * the persisted and settings models, pure contracts, defaults, and errors;
 * `backend/` holds the services, tools, controller, server config, and bundle
 * registration;
 * `ui/` exposes the decorated models for the client contribution plane.
 */
export * from "./shared/index";
export * from "./backend/index";
