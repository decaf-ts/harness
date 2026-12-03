const TOKEN_SHAPES: RegExp[] = [
  /\b(?:sk|rk|pk|xox[a-z])-[A-Za-z0-9_-]{12,}\b/g,
  /\bAIza[A-Za-z0-9_-]{20,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g,
  /\b(?:bearer|authorization)\b[=:\s]+"?[A-Za-z0-9._~+/-]{12,}"?/gi,
  /\b(?:token|api[-_]?key)\b\s*[=:]\s*"?[A-Za-z0-9._~+/-]{12,}"?/gi,
];

const URL_CANDIDATE = /\b[a-z][a-z0-9+.-]*:[^ ]*@[^ ]*/gi;

const RAW_USERINFO = /^([a-z][a-z0-9+.-]*:[\\/]{2,4})[^\s/?#]*@/i;

function parseUrl(candidate: string): URL | null {
  try {
    return new URL(candidate);
  } catch {
    return null;
  }
}

function rebuildMasked(url: URL, replacement: string): string {
  return `${url.protocol}//${replacement}@${url.host}${url.pathname}${url.search}${url.hash}`;
}

/**
 * @description Mask credentials embedded in a URL
 * @summary Replaces `user:password@` with `***@`, using the URL parser when
 * possible and a raw userinfo pattern otherwise.
 * @param {string} url - URL that may carry credentials.
 * @returns {string} the URL with any userinfo masked.
 * @function maskUrlCredentials
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function maskUrlCredentials(url: string): string {
  const parsed = parseUrl(url);
  if (parsed) {
    return parsed.username !== "" || parsed.password !== ""
      ? rebuildMasked(parsed, "***")
      : url;
  }
  return url.replace(RAW_USERINFO, "$1***@");
}

/**
 * @description Redact known secrets and recognizable token shapes from text
 * @summary Replaces every known secret (six characters or longer) and the
 * recognized key/JWT/authorization shapes with `[redacted]`, then masks
 * userinfo embedded in URLs. Used on provider output and error text before it
 * reaches a tool result, log or model context.
 * @param {string} text - text that may contain secrets.
 * @param {string[]} [knownSecrets=[]] - exact secret values to remove.
 * @returns {string} the redacted text.
 * @function redactSecrets
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { redactSecrets } from "@decaf-ts/harness-modlens";
 *
 * const safe = redactSecrets("failed with sk-abcdef1234567890", []);
 * // "failed with [redacted]"
 * ```
 */
export function redactSecrets(
  text: string,
  knownSecrets: ReadonlyArray<string | undefined | null> = []
): string {
  let out = text;
  for (const secret of knownSecrets) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join("[redacted]");
    }
  }
  for (const shape of TOKEN_SHAPES) {
    out = out.replace(shape, "[redacted]");
  }
  out = out.replace(URL_CANDIDATE, (token) => {
    const pieces = token.split(
      /(?<=[^a-z0-9+.-])(?=[a-z][a-z0-9+.-]*:[\\/]{1,4})/i
    );
    if (pieces.length === 1) {
      const parsed = parseUrl(token);
      if (parsed) {
        return parsed.username !== "" || parsed.password !== ""
          ? rebuildMasked(parsed, "[redacted]")
          : token;
      }
      return token.replace(RAW_USERINFO, "$1[redacted]@");
    }
    return pieces
      .map((piece) => {
        const parsed = parseUrl(piece);
        if (parsed) {
          return parsed.password !== ""
            ? rebuildMasked(parsed, "[redacted]")
            : piece;
        }
        return piece.replace(RAW_USERINFO, "$1[redacted]@");
      })
      .join("");
  });
  return out;
}
