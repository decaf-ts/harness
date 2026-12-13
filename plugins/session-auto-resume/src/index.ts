/**
 * @module harness-session-auto-resume
 * @description Session auto-resume plugin for the decaf harness
 * @summary v2 plugin package. On startup it applies a `resume|ask|off` policy
 * (with a separate `unsettledPolicy` for crash loops) to sessions whose latest
 * turn the previous process interrupted, continues each recoverable session
 * exactly once with a logged continuation turn through a bounded worker pool,
 * and serves a recovery view/decision controller and a live view stream for the
 * recovery card. Recovery-card UI lives in a separate `for-angular` child; this
 * package only exposes the controller, events, and descriptor it needs.
 * @category Plugins
 */
export * from "./contracts";
export * from "./config";
export * from "./errors";
export * from "./models/auto-resume.models";
export * from "./services/SessionAutoResumeService";
export * from "./http/SessionAutoResumeController";
export * from "./bundle";
export { sessionAutoResumeBundle as default } from "./bundle";
