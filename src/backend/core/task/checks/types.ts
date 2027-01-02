/**
 * @description Where the checks that run come from
 * @summary `file` when the folder of the repository has `.harness/checks.json`,
 * `stored` when it has none and the workspace row holds checks or a setup, and
 * `none` when there are none.
 * @typedef {('file'|'stored'|'none')} ChecksSource
 * @category Tasks
 */
export type ChecksSource = "file" | "stored" | "none";
