const SENSITIVE_KEY =
  /(api[-_]?key|token|secret|password|credential|authorization|bearer|withai|(?:^|[_-])key$)/i;

const REDACTED = "***redacted***";

const SENSITIVE_VALUE_PATTERNS: Array<[RegExp, string]> = [
  [/(bearer\s+)([A-Za-z0-9._~+/=-]+)/gi, `$1${REDACTED}`],
  [
    /([a-z][a-z0-9+.-]*:\/\/)([^\s/@:]+):([^\s/@]+)@/gi,
    `$1${REDACTED}@`,
  ],
  [
    /([?&](?:token|access_token|api[-_]?key|apikey|secret|password)=)([^&\s#]+)/gi,
    `$1${REDACTED}`,
  ],
  [/((?:^|\s)_auth(?:Token)?\s*=\s*)(\S+)/gi, `$1${REDACTED}`],
  [
    /\b(?:sk|ghp|gho|ghs|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{16,}\b/g,
    REDACTED,
  ],
  [/\bAKIA[0-9A-Z]{16}\b/g, REDACTED],
  [
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    REDACTED,
  ],
];

/**
 * @description Redacts credential-shaped substrings from a single string
 * @param {string} value - text to sanitize.
 * @return {string} text with bearer tokens, URLs credentials, secrets, and
 * token-shaped literals replaced by redaction markers.
 * @function redactHarnessValue
 */
export function redactHarnessValue(value: string): string {
  let output = value;
  for (const [pattern, replacement] of SENSITIVE_VALUE_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

/**
 * @description Recursively redacts configuration values and secret-named keys
 * @param {unknown} value - configuration value to sanitize.
 * @param {ReadonlySet<string>} [exemptKeys] - plugin-declared keys whose identifier values are not secrets.
 * @return {unknown} a copy with sensitive keys and credential-shaped strings redacted.
 * @function redactHarnessConfig
 */
export function redactHarnessConfig(
  value: unknown,
  exemptKeys: ReadonlySet<string> = new Set()
): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => redactHarnessConfig(entry, exemptKeys));
  }
  if (typeof value === "string") return redactHarnessValue(value);
  if (!value || typeof value !== "object") return value;
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    output[key] =
      !exemptKeys.has(key) && SENSITIVE_KEY.test(key)
        ? REDACTED
        : redactHarnessConfig(entry, exemptKeys);
  }
  return output;
}

/**
 * @description Recursively redacts credential-shaped strings in any value
 * @summary Keeps object keys intact while sanitizing every string value.
 * @param {unknown} value - value to sanitize.
 * @return {unknown} a copy with sensitive string content redacted.
 * @function redactHarnessStrings
 */
export function redactHarnessStrings(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => redactHarnessStrings(entry));
  }
  if (typeof value === "string") return redactHarnessValue(value);
  if (!value || typeof value !== "object") return value;
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    output[key] = redactHarnessStrings(entry);
  }
  return output;
}
