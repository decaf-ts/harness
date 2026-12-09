/**
 * @module harness/core/devops
 * @description Workspace/branch coordination for M2 projects and tasks.
 * @summary Exposes the deterministic branch-naming rules, the error/remediation
 * vocabulary, the secret-redaction helpers, and the {@link BranchCoordinator}
 * that creates per-task branches in a workspace repository through
 * `@decaf-ts/integrations/devops/git`.
 */
export * from "./types";
export * from "./errors";
export * from "./redact";
export * from "./branchStrategy";
export * from "./BranchCoordinator";
