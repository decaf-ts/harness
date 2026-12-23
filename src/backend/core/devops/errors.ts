import { HarnessError } from "../../../shared/errors";

/**
 * @description Stable failure codes raised by branch coordination.
 * @summary Each code maps to a documented owner/action in the workspace/branch
 * runbook so a failure is actionable instead of a bare git message.
 * @const BRANCH_ERROR_CODES
 */
export const BRANCH_ERROR_CODES = [
  "BRANCH_IDENTITY_MISSING",
  "BRANCH_NAME_INVALID",
  "BRANCH_BASE_MISSING",
  "BRANCH_REPO_INVALID",
  "BRANCH_CREATE_FAILED",
] as const;

/**
 * @description Union of {@link BRANCH_ERROR_CODES}.
 * @typedef {('BRANCH_IDENTITY_MISSING'|'BRANCH_NAME_INVALID'|'BRANCH_BASE_MISSING'|'BRANCH_REPO_INVALID'|'BRANCH_CREATE_FAILED')} BranchErrorCode
 */
export type BranchErrorCode = (typeof BRANCH_ERROR_CODES)[number];

/**
 * @description Owner responsible for resolving a branch coordination failure.
 * @typedef {('task-author'|'project-owner'|'workspace-owner'|'devops')} BranchFailureOwner
 */
export type BranchFailureOwner =
  | "task-author"
  | "project-owner"
  | "workspace-owner"
  | "devops";

const REMEDIATION: Record<
  BranchErrorCode,
  { owner: BranchFailureOwner; action: string }
> = {
  BRANCH_IDENTITY_MISSING: {
    owner: "task-author",
    action:
      "link the task to Jira (set externalId) or pass an explicit specId before moving it to in_progress",
  },
  BRANCH_NAME_INVALID: {
    owner: "project-owner",
    action:
      "fix the project's branchTemplate or the task ids so they yield a valid git branch name",
  },
  BRANCH_BASE_MISSING: {
    owner: "project-owner",
    action:
      "set Project.defaultBranch to an existing local/remote branch (or fetch the remote) before creating task workspaces",
  },
  BRANCH_REPO_INVALID: {
    owner: "workspace-owner",
    action:
      "register a per-task workspace that points at a real git work tree before coordinating its branch",
  },
  BRANCH_CREATE_FAILED: {
    owner: "devops",
    action:
      "inspect the repository state (conflicting ref, locked index, dirty tree) and re-run branch coordination",
  },
};

/**
 * @description Owner/action pair recorded on a branch coordination failure.
 * @interface BranchFailureRemediation
 */
export interface BranchFailureRemediation {
  owner: BranchFailureOwner;
  action: string;
}

/**
 * @description Error raised for branch coordination failures.
 * @summary Extends {@link HarnessError} so it carries an HTTP status and stable
 * name, plus a `branchCode` and a documented `remediation` (owner + action).
 * Messages are pre-redacted by the coordinator before they reach this class.
 * @class BranchCoordinationError
 * @extends HarnessError
 * @example
 * ```typescript
 * throw new BranchCoordinationError(
 *   "BRANCH_BASE_MISSING",
 *   'Base branch "develop" was not found'
 * );
 * ```
 */
export class BranchCoordinationError extends HarnessError {
  /** Stable code for programmatic handling and runbook lookup. */
  readonly branchCode: BranchErrorCode;
  /** Owner responsible for the fix. */
  readonly remediation: BranchFailureRemediation;

  constructor(
    branchCode: BranchErrorCode,
    msg: string | Error | unknown,
    status = 409
  ) {
    const remediation = REMEDIATION[branchCode];
    const detail = msg instanceof Error ? msg.message : String(msg);
    super(
      `${detail} [${branchCode}; owner: ${remediation.owner}; action: ${remediation.action}]`,
      "BranchCoordinationError",
      status
    );
    this.name = "BranchCoordinationError";
    this.branchCode = branchCode;
    this.remediation = remediation;
  }
}

/**
 * @description Remediation for a branch failure code.
 * @param {BranchErrorCode} code - the failure code.
 * @returns {BranchFailureRemediation} the documented owner/action.
 * @function branchRemediation
 * @memberOf module:harness/core/devops
 */
export function branchRemediation(
  code: BranchErrorCode
): BranchFailureRemediation {
  return { ...REMEDIATION[code] };
}
