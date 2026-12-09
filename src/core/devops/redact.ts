/**
 * @module harness/core/devops/redact
 * @description Secret-safe helpers for branch coordination error/report text.
 * @summary Git errors and remote URLs can carry embedded credentials. These
 * helpers strip URL userinfo and any supplied secret values before text is put
 * into an error, log, or issue comment. Actual credentials are resolved through
 * the existing `@decaf-ts/integrations/secrets` integration by the caller and
 * handed to git via a credential helper / environment, never appended here.
 */

/** Matches `scheme://userinfo@host` and captures the scheme. */
const URL_USERINFO = /(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi;

/**
 * @description Remove embedded credentials from every URL in `text`.
 * @summary `https://x-access-token:secret@host/repo` becomes
 * `https://***@host/repo`. Safe to call on arbitrary error text.
 * @param {string} text - text that may contain URLs with userinfo.
 * @return {string} text with URL userinfo redacted.
 * @function redactUrlCredentials
 * @memberOf module:harness/core/devops
 */
export function redactUrlCredentials(text: string): string {
  return text.replace(URL_USERINFO, (_match, scheme: string) => {
    return `${scheme}***@`;
  });
}

/**
 * @description Replace every literal secret value from `secrets` in `text`.
 * @summary Only values of four or more characters are replaced, so trivial
 * tokens do not mangle ordinary words. Longest-first replacement avoids a
 * shorter secret leaving a recognizable prefix behind.
 * @param {string} text - text that may contain a secret value.
 * @param {Iterable<string>} secrets - secret values to remove.
 * @return {string} text with secret values replaced by `***`.
 * @function redactSecretValues
 * @memberOf module:harness/core/devops
 */
export function redactSecretValues(
  text: string,
  secrets: Iterable<string>
): string {
  const ordered = [...secrets]
    .filter((value): value is string => typeof value === "string")
    .filter((value) => value.length >= 4)
    .sort((left, right) => right.length - left.length);
  let output = text;
  for (const secret of ordered) {
    output = output.split(secret).join("***");
  }
  return output;
}

/**
 * @description Redact a git/coordination message before it leaves the module.
 * @summary Always strips URL userinfo, then any explicitly supplied secret
 * values (for example a credential passed through the subprocess env).
 * @param {string} text - text to redact.
 * @param {Iterable<string>} [secrets] - additional secret values to strip.
 * @return {string} redacted text.
 * @function redact
 * @memberOf module:harness/core/devops
 */
export function redact(
  text: string,
  secrets?: Iterable<string>
): string {
  const withoutUrls = redactUrlCredentials(text);
  return secrets ? redactSecretValues(withoutUrls, secrets) : withoutUrls;
}

/**
 * @description Whether a URL embeds credentials in its userinfo.
 * @param {string} url - the URL to inspect.
 * @return {boolean} `true` when a `user:pass@` or `token@` userinfo is present.
 * @function hasEmbeddedCredentials
 * @memberOf module:harness/core/devops
 */
export function hasEmbeddedCredentials(url: string): boolean {
  if (typeof url !== "string") return false;
  const match = url.match(/\b[a-z][a-z0-9+.-]*:\/\/([^/\s@]+)@/i);
  return Boolean(match && match[1]);
}
