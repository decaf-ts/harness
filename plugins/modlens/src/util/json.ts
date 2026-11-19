import { ModlensValidationError } from "../errors.js";

/**
 * @description Collapse whitespace and truncate from the start
 * @param {string} text - input text.
 * @param {number} [max=300] - maximum character count.
 * @returns {string} the flattened text, with an ellipsis when truncated.
 * @function truncate
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function truncate(text: string, max = 300): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized;
}

/**
 * @description Collapse whitespace and truncate from the end
 * @param {string} text - input text.
 * @param {number} [max=300] - maximum character count.
 * @returns {string} the flattened tail, prefixed with an ellipsis when truncated.
 * @function tail
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function tail(text: string, max = 300): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > max ? `…${normalized.slice(-max)}` : normalized;
}

/**
 * @description Parse JSON without throwing
 * @param {string} text - candidate JSON text.
 * @returns {unknown} the parsed value, or `null` when parsing fails.
 * @function tryParseJson
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * @description Parse JSON from possibly noisy stdout
 * @summary Tries the trimmed text first, then the substring from the first `{`
 * to the last `}`.
 * @param {string} stdout - raw stdout.
 * @returns {unknown} the parsed value, or `null` when no JSON can be read.
 * @function parseJsonLoose
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function parseJsonLoose(stdout: string): unknown {
  const direct = tryParseJson(stdout.trim());
  if (direct !== null) return direct;
  const first = stdout.indexOf("{");
  const last = stdout.lastIndexOf("}");
  if (first < 0 || last <= first) return null;
  return tryParseJson(stdout.slice(first, last + 1));
}

/**
 * @description Extract JSON from model text
 * @summary Tries the whole text, then a fenced ```` ```json ```` block, then the
 * substring between the first `{` and last `}`.
 * @param {string} text - model output.
 * @returns {unknown} the parsed value, or `null` when no JSON can be read.
 * @function extractJson
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function extractJson(text: string): unknown {
  const direct = tryParseJson(text.trim());
  if (direct !== null) return direct;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced?.[1]) {
    const parsed = tryParseJson(fenced[1].trim());
    if (parsed !== null) return parsed;
  }

  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first < 0 || last <= first) return null;
  return tryParseJson(text.slice(first, last + 1));
}

/**
 * @description Merge caller `extraBody` without overriding owned fields
 * @summary Copies the base body and applies each extra key. A key (or dotted
 * nested key) listed in `protectedPaths` throws instead of overriding the
 * vision request; nested objects merge one level so only named fields are
 * protected.
 * @param {Record<string, unknown>} base - request body owned by the provider.
 * @param {Record<string, unknown> | undefined} extraBody - caller overrides.
 * @param {string[]} protectedPaths - keys and dotted keys the provider owns.
 * @param {string} provider - provider name used in the error message.
 * @returns {Record<string, unknown>} the merged body.
 * @throws {ModlensValidationError} when an extra key would override a protected field.
 * @function mergeExtraBody
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function mergeExtraBody(
  base: Record<string, unknown>,
  extraBody: Record<string, unknown> | undefined,
  protectedPaths: readonly string[],
  provider: string
): Record<string, unknown> {
  if (!extraBody) return base;
  const merged = { ...base };
  const protectedSet = new Set(protectedPaths);
  for (const [key, value] of Object.entries(extraBody)) {
    if (protectedSet.has(key)) {
      throw new ModlensValidationError(
        `${provider} extraBody cannot override ${key}; it is owned by the vision request.`
      );
    }
    const dotted = protectedPaths.find((path) => path.startsWith(`${key}.`));
    if (
      dotted &&
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      base[key] &&
      typeof base[key] === "object"
    ) {
      const nested = { ...(base[key] as Record<string, unknown>) };
      for (const [nestedKey, nestedValue] of Object.entries(
        value as Record<string, unknown>
      )) {
        if (protectedSet.has(`${key}.${nestedKey}`)) {
          throw new ModlensValidationError(
            `${provider} extraBody cannot override ${key}.${nestedKey}; it is owned by the vision request.`
          );
        }
        nested[nestedKey] = nestedValue;
      }
      merged[key] = nested;
      continue;
    }
    merged[key] = value;
  }
  return merged;
}
