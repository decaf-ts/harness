/**
 * @module harness-plugin-sdk/shared/sensitive
 * @description Secret masking shared by the harness core and its plugins.
 * @summary Framework-free: no Node, Nest or Angular import. The harness
 * re-exports these functions from `@decaf-ts/harness/shared`; a plugin reaches
 * them through `@decaf-ts/harness-plugin-sdk/shared`, as a plugin backend cannot
 * import the harness by value.
 */

const TOKEN_PATTERNS: Array<[RegExp, string]> = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]"],
  [/\bsk-[A-Za-z0-9._-]{6,}\b/g, "[redacted]"],
];

const SECRET_WORDS = new Set([
  "authorization",
  "cookie",
  "token",
  "secret",
  "password",
  "passwd",
  "credential",
  "credentials",
  "apikey",
]);

const SECRET_ASSIGNMENT_PATTERN =
  /(^|[^A-Za-z0-9_])(["']?)([A-Za-z_][A-Za-z0-9_.-]*)\2(\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;"'}]+)/g;

function identifierTokens(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((token) => token.toLowerCase());
}

/**
 * @description Whether an identifier names a secret-bearing field
 * @summary Splits the identifier on separators and camelCase boundaries and
 * matches secret words as whole tokens (`token`, `secret`, `password`,
 * `passwd`, `credential(s)`, `authorization`, `cookie`, `apikey`) or an
 * adjacent `api` + `key` pair, so prefixed env/camelCase names such as
 * `HARNESS__LLM__API_KEY`, `client_secret`, `access_token`, `refreshToken`,
 * `authToken` and `apiKey` are recognized while plurals like `maxTokens` are
 * not.
 * @param {string} name - the candidate field or assignment name.
 * @return {boolean} true when the name carries a secret token.
 * @function isSecretName
 * @category Llm
 */
export function isSecretName(name: string): boolean {
  if (typeof name !== "string" || !name.length) return false;
  const tokens = identifierTokens(name);
  if (tokens.some((token) => SECRET_WORDS.has(token))) return true;
  for (let index = 0; index < tokens.length - 1; index += 1) {
    if (tokens[index] === "api" && tokens[index + 1] === "key") return true;
  }
  return false;
}

function scrubSecretAssignments(value: string): string {
  return value.replace(
    SECRET_ASSIGNMENT_PATTERN,
    (match, lead, quote, key, separator, rawValue) => {
      if (!isSecretName(key)) return match;
      if (
        key.toLowerCase() === "authorization" &&
        /^Bearer\b/i.test(rawValue)
      ) {
        return match;
      }
      const quoted =
        (rawValue.startsWith('"') && rawValue.endsWith('"')) ||
        (rawValue.startsWith("'") && rawValue.endsWith("'"));
      const replacement = quoted ? `${rawValue[0]}[redacted]${rawValue[0]}` : "[redacted]";
      return `${lead}${quote}${key}${quote}${separator}${replacement}`;
    }
  );
}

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
 * @description Scrub secret patterns from text without collapsing or clamping
 * @summary Removes URL userinfo/query/fragment data, `Bearer`/`sk-...` tokens,
 * and assignments whose identifier resolves to a secret name through
 * {@link isSecretName} (including prefixed env-style and camelCase names such
 * as `HARNESS__LLM__API_KEY=...`, `client_secret`, `access_token`, `authToken`)
 * while preserving all other characters, whitespace and length. Callers bound
 * the result themselves when they need a size limit.
 * @param {string} value - the text to scrub.
 * @return {string} the scrubbed text, unchanged for non-string or empty input.
 * @function scrubSensitivePatterns
 * @category Llm
 */
export function scrubSensitivePatterns(value: string): string {
  if (typeof value !== "string" || !value.length) return value;
  let text = scrubUrl(value);
  for (const [pattern, replacement] of TOKEN_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  return scrubSecretAssignments(text);
}

/**
 * @description Scrub secrets out of free-form error text before persisting it
 * @summary Runs {@link scrubSensitivePatterns} (bearer tokens, common API-key
 * assignments, provider key prefixes, and URL userinfo/query data), collapses
 * whitespace, then caps the length. Durable session events and event-bus frames
 * must never carry raw provider error messages, so fallback records pass detail
 * through this function.
 * @param {unknown} value - the raw error message or arbitrary text.
 * @return {string | undefined} the scrubbed text, or undefined when empty.
 * @function redactSensitiveText
 * @category Llm
 */
export function redactSensitiveText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let text = scrubSensitivePatterns(value);
  text = text.replace(/\s+/g, " ").trim();
  if (!text.length) return undefined;
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}
