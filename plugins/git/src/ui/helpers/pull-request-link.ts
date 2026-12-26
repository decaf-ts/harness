/**
 * @module harness-git/ui/helpers/pull-request-link
 * @description Address of a pull request link offered by the git screens.
 */

/**
 * @description Tell whether a pull request address may be a link
 * @summary Only an `https://` address on the confirmed host of the view is offered; an address on
 * another host, or one that does not parse, renders as plain text.
 * @param {string | undefined} url - address answered by the server.
 * @param {string | undefined} host - host of the push address, validated by the server.
 * @returns {string | null} the address when it is safe, otherwise `null`.
 * @function pullRequestLink
 */
export function pullRequestLink(url: string | undefined, host: string | undefined): string | null {
  if (!url || !host) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.toLowerCase() === host.toLowerCase() ? url : null;
  } catch {
    return null;
  }
}
