/**
 * @description Where the checks that run come from
 * @typedef {('file'|'stored'|'none')} ChecksSource
 * @category Harness UI
 */
export type ChecksSource = 'file' | 'stored' | 'none';

/**
 * @description One command that proves the work of a task.
 * @interface WorkspaceCheck
 * @category Harness UI
 */
export interface WorkspaceCheck {
  name: string;
  run: string;
  minutes: number;
}

/**
 * @description How one run of a check ended
 * @summary `running` from its start until the command ends; then `pass` for
 * exit code 0, `fail` for another code or a command that could not start,
 * `timeout` when it passed its minutes and `stopped` when the signal stopped it.
 * @typedef {('running'|'pass'|'fail'|'timeout'|'stopped')} CheckRunResult
 * @category Harness UI
 */
export type CheckRunResult = 'running' | 'pass' | 'fail' | 'timeout' | 'stopped';

/**
 * @description One kept run of a check, without its log
 * @interface CheckRunView
 * @category Harness UI
 */
export interface CheckRunView {
  id: string;
  workspaceId: string;
  place: 'workspace' | 'task';
  taskId?: string;
  name: string;
  command: string;
  result: CheckRunResult;
  startedAt: number;
  seconds?: number;
  cut?: boolean;
}

/**
 * @description What runs in the folder of a workspace, and the checks file state
 * @summary `checks` is the list of the approved file when `.harness/checks.json`
 * rules (empty while it waits for approval or is wrong), the stored row when
 * the file is absent, else none. `updatedAt` is the time of the stored row
 * that answers (`ownerWorkspaceId`, the workspace itself or the main copy of
 * the repository). `running` is present while a person runs the checks here.
 * @interface ChecksView
 * @category Harness UI
 */
export interface ChecksView {
  workspaceId: string;
  /** Workspace whose stored row answers: this one, or the main copy of the repository. */
  ownerWorkspaceId?: string;
  source: ChecksSource;
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
  /** Time of the stored row that answers, when there is one. */
  updatedAt?: number;
  /** The person's run that is active, when one is. */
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
 * @description Body of the save of the stored checks of a workspace
 * @summary `updatedAt` is the stored row the list was read at: when it is not
 * the one stored, the server refuses with `409`.
 * @interface WorkspaceChecksSaveRequest
 * @category Harness UI
 */
export interface WorkspaceChecksSaveRequest {
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
  updatedAt?: number;
}

/**
 * @description The checks a folder suggests from its own files
 * @interface ChecksSuggestion
 * @category Harness UI
 */
export interface ChecksSuggestion {
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
}

/**
 * @description One page of the runs of a workspace, newest first, without the log
 * @interface CheckRunsPage
 * @category Harness UI
 */
export interface CheckRunsPage {
  rows: CheckRunView[];
  total: number;
}

/**
 * @description What one run printed, as it was kept
 * @interface CheckRunLog
 * @category Harness UI
 */
export interface CheckRunLog {
  log: string;
  cut: boolean;
}

/**
 * @description Names of the checks that will run after a run order
 * @interface ChecksRunAnswer
 * @category Harness UI
 */
export interface ChecksRunAnswer {
  names: string[];
}

/**
 * @description How many checks an order stopped
 * @interface ChecksStopAnswer
 * @category Harness UI
 */
export interface ChecksStopAnswer {
  stopped: number;
}
