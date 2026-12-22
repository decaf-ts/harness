/**
 * @module harness-hooks/shared/protocol/matcher
 * @description Matcher evaluation and command-group selection shared by both
 * hook dialects.
 * @summary Claude Code treats alphanumeric/underscore/pipe patterns as exact
 * alternatives and any other pattern as an unanchored regex; Codex treats every
 * non-sentinel pattern as an unanchored regex. Missing, empty and `*` match all.
 * Invalid regexes are a non-match with a warning, never a throw.
 */
import type { HookDialect, MatcherGroup } from "../contracts.js";

/** Result of evaluating one matcher pattern against a subject. */
export interface MatcherEvaluation {
  /** Whether the pattern selected the subject. */
  matched: boolean;
  /** Diagnostics for an invalid regex pattern. */
  warning?: string;
}

function isMatchAll(matcher: string | undefined): boolean {
  return matcher === undefined || matcher === "" || matcher === "*";
}

const CLAUDE_LITERAL = /^[A-Za-z0-9_|]+$/;

/**
 * @description Evaluate one matcher pattern against a subject
 * @summary Absent, `""` and `"*"` match everything. In `claude-code` mode a
 * pattern of letters, digits, `_` and `|` matches as exact alternatives and
 * anything else as an unanchored regex; in `codex` mode every non-sentinel
 * pattern is an unanchored regex. An invalid regex is a non-match with a
 * warning.
 * @param {string | undefined} matcher - configured matcher pattern.
 * @param {string} query - candidate subject (tool name, session source, ...).
 * @param {HookDialect} dialect - matcher dialect.
 * @return {MatcherEvaluation} matched flag plus an optional warning.
 * @function evaluateMatcher
 * @category Hooks
 */
export function evaluateMatcher(
  matcher: string | undefined,
  query: string,
  dialect: HookDialect
): MatcherEvaluation {
  if (isMatchAll(matcher)) return { matched: true };
  const pattern = matcher as string;
  if (dialect === "claude-code" && CLAUDE_LITERAL.test(pattern)) {
    return { matched: pattern.split("|").includes(query) };
  }
  try {
    return { matched: new RegExp(pattern).test(query) };
  } catch {
    return {
      matched: false,
      warning: `invalid ${dialect} regex matcher ${JSON.stringify(pattern)}`,
    };
  }
}

/**
 * @description Whether a matcher pattern selects a subject
 * @param {string | undefined} matcher - configured matcher pattern.
 * @param {string} query - candidate subject.
 * @param {HookDialect} dialect - matcher dialect.
 * @return {boolean} true on a match; false on a non-match or invalid regex.
 * @function matchesMatcher
 * @category Hooks
 */
export function matchesMatcher(
  matcher: string | undefined,
  query: string,
  dialect: HookDialect
): boolean {
  return evaluateMatcher(matcher, query, dialect).matched;
}

/**
 * @description Whether a matcher selects any of several subject names
 * @summary Used by door 11: a tool matcher is tested against the harness tool
 * name and its Claude name, so a `Bash` guard from an existing file matches the
 * harness `shell` tool.
 * @param {string | undefined} matcher - configured matcher pattern.
 * @param {ReadonlyArray<string>} queries - candidate subject names.
 * @param {HookDialect} dialect - matcher dialect.
 * @return {MatcherEvaluation} the first matching evaluation or the first warning.
 * @function evaluateMatcherForNames
 * @category Hooks
 */
export function evaluateMatcherForNames(
  matcher: string | undefined,
  queries: ReadonlyArray<string>,
  dialect: HookDialect
): MatcherEvaluation {
  let warning: string | undefined;
  for (const query of queries) {
    const result = evaluateMatcher(matcher, query, dialect);
    if (result.matched) return result;
    if (warning === undefined && result.warning !== undefined) {
      warning = result.warning;
    }
  }
  return warning === undefined ? { matched: false } : { matched: false, warning };
}

/**
 * @description Select configured groups that match a subject
 * @param {ReadonlyArray<MatcherGroup> | undefined} groups - groups for one event.
 * @param {string} query - matcher subject.
 * @param {HookDialect} dialect - matcher dialect.
 * @return {MatcherGroup[]} matching non-empty groups in config order.
 * @function selectHookGroups
 * @category Hooks
 */
export function selectHookGroups(
  groups: ReadonlyArray<MatcherGroup> | undefined,
  query: string,
  dialect: HookDialect
): MatcherGroup[] {
  return (groups ?? []).filter(
    (group) =>
      group.hooks.length > 0 && matchesMatcher(group.matcher, query, dialect)
  );
}

/**
 * @description Collect match warnings for the groups of one event
 * @param {ReadonlyArray<MatcherGroup> | undefined} groups - groups to inspect.
 * @param {ReadonlyArray<string>} queries - candidate subjects.
 * @param {HookDialect} dialect - matcher dialect.
 * @return {string[]} unique warnings for invalid matcher patterns.
 * @function matcherWarnings
 * @category Hooks
 */
export function matcherWarnings(
  groups: ReadonlyArray<MatcherGroup> | undefined,
  queries: ReadonlyArray<string>,
  dialect: HookDialect
): string[] {
  const warnings: string[] = [];
  for (const group of groups ?? []) {
    const evaluation = evaluateMatcherForNames(group.matcher, queries, dialect);
    if (evaluation.warning && !warnings.includes(evaluation.warning)) {
      warnings.push(evaluation.warning);
    }
  }
  return warnings;
}
