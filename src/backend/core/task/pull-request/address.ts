import type { TaskPullRequest } from "../delivery";

/**
 * @description Parse the address of the pull request that delivers a task
 * @summary Accepts only `https://<host>/<owner>/<name>/pull/<number>`, with the
 * number given; any other form answers `undefined`.
 * @param {string} url - the address of the pull request.
 * @param {number} number - the number of the pull request.
 * @returns {TaskPullRequest | undefined} the reference kept on the task, or nothing.
 * @function pullRequestOf
 * @category Tasks
 */
export function pullRequestOf(
  url: string,
  number: number
): TaskPullRequest | undefined {
  if (typeof url !== "string" || !Number.isInteger(number) || number < 1) {
    return undefined;
  }
  const match = /^https:\/\/([^/]+)\/([^/]+)\/([^/]+)\/pull\/(\d+)$/.exec(url);
  if (!match) return undefined;
  const [, host, owner, name, raw] = match;
  if (Number(raw) !== number) return undefined;
  return {
    host,
    repository: `${owner}/${name}`,
    number,
    url,
  };
}
