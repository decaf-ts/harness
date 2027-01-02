import type { CheckRunResult, WorkspaceCheck } from "./models";
import type { ChecksSource } from "./types";

/**
 * @description What runs in the folder of a workspace
 * @summary The effective setup and checks of the winning source, and the state
 * of the `.harness/checks.json` file of the folder when one is there: its
 * SHA-256, whether the person approved that content, and why it cannot be read
 * when it is wrong. `checks` holds the checks of the winning source; the flow
 * runs nothing while `file.approved` is false or `file.error` is set.
 * `ownerWorkspaceId` is the workspace whose stored row answers (the workspace
 * itself, or the main copy when a copy of the repository has no row of its
 * own). `updatedAt` is the time of the stored row. `running` is present only
 * while a person runs the checks of this workspace.
 * @interface ChecksView
 * @category Tasks
 */
export interface ChecksView {
  workspaceId: string;
  ownerWorkspaceId: string;
  source: ChecksSource;
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
  /** Time of the stored row that answers, when there is one. */
  updatedAt?: number;
  /** The person's run of the checks that is active, when one is. */
  running?: { names: string[]; current: string };
  /** The file exists and was not approved, or changed since. */
  file?: {
    hash: string;
    approved: boolean;
    error?: string;
    setup?: string;
    checks: WorkspaceCheck[];
  };
}

/**
 * @description What one check left
 * @summary `result` is `pass` when the command exited zero, `timeout` when it
 * passed its limit and `fail` for any other end (a command stopped by the
 * signal is `fail` here, and `stopped` on its kept row). `tail` is the last 20
 * lines, each cut at 500 characters and scrubbed. `seconds` is how long it ran,
 * rounded.
 * @interface CheckResult
 * @category Tasks
 */
export interface CheckResult {
  name: string;
  result: "pass" | "fail" | "timeout";
  seconds: number;
  tail: string;
}

/**
 * @description One kept run of a check, without its log
 * @summary The row of `harness_workspace_check_runs` as the routes answer it:
 * every field but the log and the command's output.
 * @interface CheckRunView
 * @category Tasks
 */
export interface CheckRunView {
  id: string;
  workspaceId: string;
  place: "workspace" | "task";
  taskId?: string;
  name: string;
  command: string;
  result: CheckRunResult;
  startedAt: number;
  seconds?: number;
  cut?: boolean;
}

/** The record of one check command, closed at its end. */
export interface CheckOutcome {
  name: string;
  rowResult: CheckRunResult;
  result: "pass" | "fail" | "timeout";
  seconds: number;
  tail: string;
  log: string;
  cut: boolean;
}

/** One run of a person that is active for a workspace. */
export interface ActiveRun {
  names: string[];
  pending: WorkspaceCheck[];
  current?: string;
  running: boolean;
  stopped: boolean;
  controller: AbortController;
}

export interface ChecksFileRead {
  present: boolean;
  hash?: string;
  error?: string;
  body?: { setup?: string; setupMinutes: number; checks: WorkspaceCheck[] };
}
