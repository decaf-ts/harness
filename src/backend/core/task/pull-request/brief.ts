import type { PullRequestState } from "../delivery";
import type { TaskPullRequestBrief, TaskPullRequestView } from "../types";

/**
 * @description What a card shows of a pull request from one reading of the site
 * @summary Any failed check makes `fail`; else any pending makes `pending`;
 * else any check makes `pass`; none makes `none`. `conflict` is true only when
 * the reading said `yes`; `decision` is kept when the reading has one.
 * @param {PullRequestState} state - the reading of the site.
 * @returns {TaskPullRequestBrief} the brief of the card.
 * @function pullRequestBriefOf
 * @category Tasks
 */
export function pullRequestBriefOf(
  state: PullRequestState
): TaskPullRequestBrief {
  const checks = state.checks ?? [];
  const summary: TaskPullRequestBrief["checks"] = checks.some(
    (check) => check.result === "fail"
  )
    ? "fail"
    : checks.some((check) => check.result === "pending")
      ? "pending"
      : checks.length
        ? "pass"
        : "none";
  return {
    state: state.state,
    checks: summary,
    conflict: state.conflict === "yes",
    ...(state.decision ? { decision: state.decision } : {}),
  };
}

/**
 * @description The failed checks of a reading for the drawer of its task
 * @summary One row per check with result `fail`: its name, the word of the
 * site in lower case and its address when the site gave one.
 * @param {PullRequestState} state - the reading of the site.
 * @returns {TaskPullRequestView["failed"]} the failed checks, in the order of the reading.
 * @function pullRequestFailedOf
 * @category Tasks
 */
export function pullRequestFailedOf(
  state: PullRequestState
): TaskPullRequestView["failed"] {
  return (state.checks ?? [])
    .filter((check) => check.result === "fail")
    .map((check) => ({
      name: check.name,
      conclusion: check.conclusion,
      ...(check.url ? { url: check.url } : {}),
    }));
}
