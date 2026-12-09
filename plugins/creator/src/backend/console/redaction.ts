import type { CreatorSecretScan } from "./types.js";

/**
 * @description Environment-variable name pattern that marks a value as secret.
 * @summary Matches names containing `KEY`, `SECRET`, `TOKEN`, `PASSWORD`,
 * `CREDENTIAL`, `PRIVATE`, `AUTH`, `DSN`, or `CONNECTION`.
 * @type {RegExp}
 * @const SECRET_ENV_NAME
 * @memberOf module:harness-creator
 * @category Plugins
 */
const SECRET_ENV_NAME =
  /(KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL|PRIVATE|AUTH|DSN|CONNECTION|URL)/i;

/**
 * @description Low-entropy values that are never treated as secrets even when
 * their variable name looks secret (booleans, common environment labels).
 * @type {Set<string>}
 * @const NON_SECRET_VALUES
 * @memberOf module:harness-creator
 * @category Plugins
 */
const NON_SECRET_VALUES = new Set([
  "true",
  "false",
  "0",
  "1",
  "null",
  "undefined",
  "production",
  "development",
  "test",
]);

/**
 * @description A named redaction pattern for a well-known token shape.
 * @interface RedactionPattern
 * @memberOf module:harness-creator
 * @category Plugins
 */
interface RedactionPattern {
  /** Stable kind recorded when the pattern matches. */
  kind: string;
  /** Global regular expression that matches the token. */
  pattern: RegExp;
}

/**
 * @description Well-known token patterns (private keys, provider keys, JWTs,
 * bearer tokens) replaced during redaction and reported during scanning.
 * @type {RedactionPattern[]}
 * @const PATTERNS
 * @memberOf module:harness-creator
 * @category Plugins
 */
const PATTERNS: RedactionPattern[] = [
  {
    kind: "private-key",
    pattern:
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  },
  { kind: "openai-key", pattern: /sk-[A-Za-z0-9_-]{20,}/g },
  { kind: "github-token", pattern: /github_pat_[A-Za-z0-9_]{20,}/g },
  { kind: "github-token", pattern: /gh[pousr]_[A-Za-z0-9]{20,}/g },
  { kind: "slack-token", pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/g },
  { kind: "aws-access-key", pattern: /AKIA[0-9A-Z]{16}/g },
  {
    kind: "jwt",
    pattern: /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  },
  {
    kind: "bearer-token",
    pattern: /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/g,
  },
];

/**
 * @description Matches `name: value` / `name=value` assignments whose key looks
 * secret, so the value can be redacted while the key and separator are kept.
 * @type {RegExp}
 * @const ASSIGNMENT
 * @memberOf module:harness-creator
 * @category Plugins
 */
const ASSIGNMENT =
  /(secret|token|password|passwd|api[_-]?key|apikey|access[_-]?key|client[_-]?secret)(\s*[:=]\s*)["']?([^\s"',;]{6,})/gi;

/**
 * @description Matches credentials embedded in a URL userinfo section so the
 * password can be redacted while the scheme, user, and host are preserved.
 * @type {RegExp}
 * @const URL_USERINFO
 * @memberOf module:harness-creator
 * @category Plugins
 */
const URL_USERINFO = /\b([a-z][a-z0-9+.-]*:\/\/)([^\s:@/]+):([^\s@/]+)@/gi;

/**
 * @description Matches kept `env:`/`secret:` references so they survive
 * redaction as non-secret metadata.
 * @type {RegExp}
 * @const SECRET_REFERENCE
 * @memberOf module:harness-creator
 * @category Plugins
 */
const SECRET_REFERENCE =
  /(?:\$\{\s*env:([A-Za-z_][A-Za-z0-9_]*)\s*\}|secret:\/\/([A-Za-z0-9._/-]+))/g;

/**
 * @description Placeholder written in place of a redacted secret.
 * @type {string}
 * @const REDACTED
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const REDACTED = "[REDACTED]";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * @description Collects the values of environment variables whose names look
 * secret.
 * @summary Skips non-strings, values shorter than eight characters, and
 * low-entropy values such as `true`/`production`. Results are sorted longest
 * first so a longer secret is replaced before a shorter substring of it.
 * @param {NodeJS.ProcessEnv} [environment] Environment source, defaults to `process.env`.
 * @return {string[]} the secret-looking values, longest first.
 * @function collectSecretEnvironmentValues
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function collectSecretEnvironmentValues(
  environment: NodeJS.ProcessEnv = process.env
): string[] {
  const values = new Set<string>();
  for (const [name, raw] of Object.entries(environment)) {
    if (!SECRET_ENV_NAME.test(name)) continue;
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (value.length < 8) continue;
    if (NON_SECRET_VALUES.has(value.toLowerCase())) continue;
    values.add(value);
  }
  return [...values].sort((left, right) => right.length - left.length);
}

function environmentValuesToPatterns(values: readonly string[]): RegExp[] {
  return values.map((value) => new RegExp(escapeRegExp(value), "g"));
}

/**
 * @description Redacts secret-looking content from a string.
 * @summary Replaces environment secret values, well-known token shapes, and
 * assigned secret values with {@link REDACTED}, preserving the key and
 * separator of assignments. `env:`/`secret:` references are left intact.
 * @param {string} value The text to redact.
 * @param {NodeJS.ProcessEnv} [environment] Environment source, defaults to `process.env`.
 * @return {string} the redacted text; non-strings are returned unchanged.
 * @function redactSecrets
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function redactSecrets(
  value: string,
  environment: NodeJS.ProcessEnv = process.env
): string {
  if (typeof value !== "string" || value.length === 0) return value;
  let output = value;
  for (const pattern of environmentValuesToPatterns(
    collectSecretEnvironmentValues(environment)
  )) {
    output = output.replace(pattern, REDACTED);
  }
  for (const { pattern } of PATTERNS) {
    output = output.replace(pattern, REDACTED);
  }
  output = output.replace(
    ASSIGNMENT,
    (_match, name: string, separator: string) =>
      `${name}${separator}${REDACTED}`
  );
  output = output.replace(
    URL_USERINFO,
    (_match, scheme: string, user: string) =>
      `${scheme}${user}:${REDACTED}@`
  );
  return output;
}

/**
 * @description Recursively redacts every string in a value.
 * @summary Walks arrays and plain objects, redacting both object keys and
 * string values; non-string primitives are returned unchanged.
 * @template T The type of the value being redacted.
 * @param {T} value The value to walk.
 * @param {NodeJS.ProcessEnv} [environment] Environment source, defaults to `process.env`.
 * @return {T} a redacted copy of the value.
 * @function redactDeep
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function redactDeep<T>(
  value: T,
  environment: NodeJS.ProcessEnv = process.env
): T {
  if (typeof value === "string") {
    return redactSecrets(value, environment) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redactDeep(entry, environment)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[redactSecrets(key, environment)] = redactDeep(entry, environment);
    }
    return output as unknown as T;
  }
  return value;
}

/**
 * @description Extracts kept `env:`/`secret:` references from a string.
 * @summary Recognizes `${env:NAME}` and `secret://path` forms and returns them
 * as normalized `env:NAME` / `secret:path` tokens, never the referenced values.
 * @param {string} value The text to scan.
 * @return {string[]} sorted, de-duplicated references.
 * @function secretReferences
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function secretReferences(value: string): string[] {
  if (typeof value !== "string") return [];
  const references = new Set<string>();
  for (const match of value.matchAll(SECRET_REFERENCE)) {
    if (match[1]) references.add(`env:${match[1]}`);
    else if (match[2]) references.add(`secret:${match[2]}`);
  }
  return [...references].sort();
}

/**
 * @description Scans text for secrets without returning the secret values.
 * @summary Reports the kinds of well-known tokens, assigned secrets, and
 * environment secret values found, plus any `env:`/`secret:` references.
 * @param {string} value The text to scan.
 * @param {NodeJS.ProcessEnv} [environment] Environment source, defaults to `process.env`.
 * @return {CreatorSecretScan} the scan result (kinds and references only).
 * @function scanSecrets
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function scanSecrets(
  value: string,
  environment: NodeJS.ProcessEnv = process.env
): CreatorSecretScan {
  const kinds = new Set<string>();
  if (typeof value !== "string") {
    return { found: false, kinds: [], secretReferences: [] };
  }
  for (const { kind, pattern } of PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(value)) kinds.add(kind);
  }
  ASSIGNMENT.lastIndex = 0;
  if (ASSIGNMENT.test(value)) kinds.add("assigned-secret");
  URL_USERINFO.lastIndex = 0;
  if (URL_USERINFO.test(value)) kinds.add("connection-string");
  for (const secret of collectSecretEnvironmentValues(environment)) {
    if (value.includes(secret)) kinds.add("environment-secret");
  }
  return {
    found: kinds.size > 0,
    kinds: [...kinds].sort(),
    secretReferences: secretReferences(value),
  };
}

/**
 * @description Coerces an optional string value to text.
 * @param {unknown} value The candidate value.
 * @param {string} [fallback] Text returned when `value` is not a string, defaults to `""`.
 * @return {string} the value when it is a string, otherwise `fallback`.
 * @function maskText
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function maskText(
  value: unknown,
  fallback = ""
): string {
  if (typeof value !== "string") return fallback;
  return value;
}
