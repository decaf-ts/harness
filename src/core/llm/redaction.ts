const TOKEN_PATTERNS: Array<[RegExp, string]> = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]"],
  [/\bsk-[A-Za-z0-9._-]{6,}\b/g, "[redacted]"],
  [
    /\b(api[_-]?key|token|secret|password)(\s*[:=]\s*)([^\s,;"']+)/gi,
    "$1$2[redacted]",
  ],
];

function scrubUrl(value: string): string {
  return value.replace(/https?:\/\/[^\s<>"']+/gi, (candidate) => {
    try {
      const url = new URL(candidate);
      url.username = "";
      url.password = "";
      url.search = "";
      url.hash = "";
      return url.toString();
    } catch {
      return candidate.replace(/\/\/[^/@\s]+@/, "//").split("?")[0];
    }
  });
}

/**
 * @description Remove credentials and query data from a URL before logging
 * @summary Strips userinfo, query string, and fragment from an absolute URL.
 * Non-URL input is returned unchanged. Used wherever a provider base URL is
 * logged so a credential embedded in the URL cannot leak into logs.
 * @param {string} value - the candidate URL.
 * @return {string} the redacted value.
 * @function redactUrl
 * @category Llm
 */
export function redactUrl(value: string): string {
  if (typeof value !== "string" || !value.length) return value;
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return scrubUrl(value);
  }
}

/**
 * @description Scrub secrets out of free-form error text before persisting it
 * @summary Removes bearer tokens, common API-key assignments, provider key
 * prefixes, and URL userinfo/query data, then caps the length. Durable session
 * events and event-bus frames must never carry raw provider error messages, so
 * fallback records pass detail through this function.
 * @param {unknown} value - the raw error message or arbitrary text.
 * @return {string | undefined} the scrubbed text, or undefined when empty.
 * @function redactSensitiveText
 * @category Llm
 */
export function redactSensitiveText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let text = scrubUrl(value);
  for (const [pattern, replacement] of TOKEN_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(/\s+/g, " ").trim();
  if (!text.length) return undefined;
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}
