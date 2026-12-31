/**
 * @module harness-board/ui/helpers/pull-request
 * @description How a pull request stands on a card and in the drawer: the tone of its badge and which addresses are safe links.
 */
import type { TaskPullRequestBrief } from '@decaf-ts/harness-core/ui/common';

/** Badge colour of a pull request tone. */
export type PullRequestToneColor = 'success' | 'error' | 'warning' | 'primary';

/** Translation key, parameters and badge colour of the state of a pull request. */
export interface PullRequestTone {
  readonly color: PullRequestToneColor;
  readonly key: string;
  readonly params: { n: number };
}

/**
 * @description Tone of the badge of a pull request, for the card and the drawer
 * @summary The first that holds: merged (`success`, `harness.board.pr.merged`),
 * closed (`error`, `closed`), conflict (`error`, `conflict`), checks `fail`
 * (`error`, `failed`), checks `pending` (`warning`, `pending`), decision
 * `changes` (`warning`, `changes`), decision `approved` (`success`, `approved`);
 * any other is `primary`, `open`.
 * @param {number} number - the number of the pull request.
 * @param {TaskPullRequestBrief} [brief] - the last reading, when there is one.
 * @return {PullRequestTone} the badge colour, the text key and its `n` parameter.
 * @function pullRequestTone
 */
export function pullRequestTone(number: number, brief?: TaskPullRequestBrief): PullRequestTone {
  const params = { n: number };
  if (brief?.state === 'merged') return { color: 'success', key: 'harness.board.pr.merged', params };
  if (brief?.state === 'closed') return { color: 'error', key: 'harness.board.pr.closed', params };
  if (brief?.conflict) return { color: 'error', key: 'harness.board.pr.conflict', params };
  if (brief?.checks === 'fail') return { color: 'error', key: 'harness.board.pr.failed', params };
  if (brief?.checks === 'pending') return { color: 'warning', key: 'harness.board.pr.pending', params };
  if (brief?.decision === 'changes') return { color: 'warning', key: 'harness.board.pr.changes', params };
  if (brief?.decision === 'approved') return { color: 'success', key: 'harness.board.pr.approved', params };
  return { color: 'primary', key: 'harness.board.pr.open', params };
}

/**
 * @description The address of a pull request when it is a safe link
 * @summary Only an `https` address on the host of the pull request is a link.
 * @param {string} [url] - the address of the pull request.
 * @param {string} host - the host of the pull request.
 * @return {string | undefined} the address as a link, or `undefined`.
 * @function safePullRequestLink
 */
export function safePullRequestLink(url: string | undefined, host: string): string | undefined {
  if (typeof url !== 'string' || !host) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.host === host ? url : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description The address of a failed check when it is a safe link
 * @summary Any `https` address is a link.
 * @param {string} [url] - the address of the check.
 * @return {string | undefined} the address as a link, or `undefined`.
 * @function safeCheckLink
 */
export function safeCheckLink(url: string | undefined): string | undefined {
  if (typeof url !== 'string') return undefined;
  try {
    return new URL(url).protocol === 'https:' ? url : undefined;
  } catch {
    return undefined;
  }
}
