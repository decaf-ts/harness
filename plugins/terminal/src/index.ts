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
 * harness plugin through {@link terminalBundle}.
 */
export * from "./bundle.js";
export * from "./config.js";
export * from "./contracts.js";
export * from "./errors.js";
export * from "./interactions.js";
export * from "./models/terminal-interaction.model.js";
export * from "./services/TerminalInteractionService.js";
export * from "./services/TerminalQuestionsService.js";
export * from "./services/TerminalApprovalService.js";
export * from "./services/TerminalSurfaceService.js";
export * from "./tools/ask-user-question.tool.js";
export * from "./http/TerminalController.js";
