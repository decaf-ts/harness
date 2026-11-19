/**
 * @module harness-files
 * @description Codex-style `@path` workspace references for the decaf harness
 * @summary Ports the audit-required capability surface of upstream `dsh-at-file`
 * 0.7.0: the bounded workspace walk in `indexWorkspace`, the settings-backed
 * {@link FileSearchService}, the singleton {@link FilesSettings} row managed by
 * {@link FilesSettingsService}, the `@path` rewrite installed on the
 * `agent/request` hook (`scanMentions` / `rewriteRequestMentions`), the
 * pasted-token marker helpers, and the `/files` routes in
 * {@link FilesController}. The model receives existence-only
 * `<workspace-reference path kind />` markers and never file content. The
 * package is loaded as an allowlist-gated harness plugin through
 * {@link filesBundle}.
 */
export * from "./bundle.js";
export * from "./config.js";
export * from "./contracts.js";
export * from "./defaults.js";
export * from "./errors.js";
export * from "./files.js";
export * from "./mention.js";
export * from "./paste.js";
export * from "./models/files-settings.model.js";
export * from "./services/FileSearchService.js";
export * from "./services/FilesSettingsService.js";
export * from "./http/FilesController.js";
