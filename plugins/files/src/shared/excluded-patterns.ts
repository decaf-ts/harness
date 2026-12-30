/**
 * @module harness-files/shared/excluded-patterns
 * @description Glob patterns that hide entries from the tree and the search.
 * @summary Pattern semantics (AC 206): a pattern
 * without `/` matches a name at any depth, one with `/` matches the path from the
 * root, a leading `double-star/` matches any suffix, `*` stops at `/`, `**` does
 * not and `?` is one character. The matcher does not backtrack, so a hostile
 * pattern cannot stall a request. Pure: no Node and no Angular type.
 */

/** Patterns a new or older settings row starts with. */
export const DEFAULT_EXCLUDED_PATTERNS: readonly string[] = [".DS_Store", "Thumbs.db"];

/** Most patterns a settings row may hold. */
export const MAX_EXCLUDED_PATTERNS = 64;

/** Longest accepted pattern. */
export const MAX_EXCLUDED_PATTERN_LENGTH = 256;

/** Most `*`, `**` and `?` wildcards in one pattern; a run of `*` counts once. */
export const MAX_EXCLUDED_PATTERN_WILDCARDS = 8;

/** Why a pattern is refused. */
export type ExcludedPatternProblem = "type" | "too-long" | "too-many-wildcards";

/** Tests one entry by its workspace-relative path (`/` separators) and name. */
export type ExcludeTest = (path: string, name: string) => boolean;

/** One literal character, `?`, `*` or `**`. */
type Token = string | { readonly any: "one" | "segment" | "deep" };

interface CompiledPattern {
  readonly kind: "name" | "path" | "suffix";
  readonly tokens: readonly Token[];
}

/**
 * @description Tell why one pattern cannot be used
 * @param {unknown} pattern - candidate value.
 * @returns {ExcludedPatternProblem | undefined} the reason, or `undefined` when usable.
 */
export function excludedPatternProblem(pattern: unknown): ExcludedPatternProblem | undefined {
  if (typeof pattern !== "string") return "type";
  if (pattern.length > MAX_EXCLUDED_PATTERN_LENGTH) return "too-long";
  const wildcards = pattern.match(/\*+|\?/g)?.length ?? 0;
  return wildcards > MAX_EXCLUDED_PATTERN_WILDCARDS ? "too-many-wildcards" : undefined;
}

function tokenize(body: string): Token[] {
  const tokens: Token[] = [];
  for (const [part] of body.matchAll(/\*+|[\s\S]/g)) {
    if (part.startsWith("*")) tokens.push({ any: part.length > 1 ? "deep" : "segment" });
    else tokens.push(part === "?" ? { any: "one" } : part);
  }
  return tokens;
}

function compile(raw: string, insensitive: boolean): CompiledPattern | undefined {
  let body = raw.trim().replace(/\\/g, "/");
  while (body.startsWith("./")) body = body.slice(2);
  body = body.replace(/^\/+|\/+$/g, "");
  let kind: CompiledPattern["kind"] = "name";
  if (body.startsWith("**/")) {
    kind = "suffix";
    body = body.slice(3);
  }
  if (body === "" || body === "**") return undefined;
  if (kind === "name" && body.includes("/")) kind = "path";
  return { kind, tokens: tokenize(insensitive ? body.toLowerCase() : body) };
}

/** Set-of-states simulation: O(text x tokens), no backtracking. */
function matches(tokens: readonly Token[], text: string): boolean {
  let states = new Uint8Array(tokens.length + 1);
  const skipStars = (set: Uint8Array): void => {
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (set[i] && typeof token !== "string" && token.any !== "one") set[i + 1] = 1;
    }
  };
  states[0] = 1;
  skipStars(states);
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    const next = new Uint8Array(tokens.length + 1);
    let alive = false;
    for (let i = 0; i < tokens.length; i++) {
      if (!states[i]) continue;
      const token = tokens[i];
      if (typeof token === "string") {
        if (token === char) alive = !!(next[i + 1] = 1);
      } else if (token.any === "deep") alive = !!(next[i] = 1);
      else if (char !== "/") alive = !!(next[token.any === "one" ? i + 1 : i] = 1);
    }
    if (!alive) return false;
    skipStars(next);
    states = next;
  }
  return states[tokens.length] === 1;
}

/**
 * @description Compile patterns into one test
 * @summary Unusable patterns (see {@link excludedPatternProblem}), empty ones,
 * a lone `**` and everything past the 64th are ignored.
 * @param {readonly unknown[]} patterns - patterns as stored in the settings.
 * @param {boolean} [insensitive=false] - ignore letter case (Windows servers).
 * @returns {ExcludeTest} `true` for an entry that must be left out.
 */
export function compileExcludedPatterns(
  patterns: readonly unknown[],
  insensitive = false
): ExcludeTest {
  const compiled = patterns
    .filter((pattern): pattern is string => excludedPatternProblem(pattern) === undefined)
    .slice(0, MAX_EXCLUDED_PATTERNS)
    .map((pattern) => compile(pattern, insensitive))
    .filter((pattern): pattern is CompiledPattern => pattern !== undefined);
  return (path, name) => {
    const rel = insensitive ? path.toLowerCase() : path;
    const base = insensitive ? name.toLowerCase() : name;
    return compiled.some(({ kind, tokens }) => {
      if (kind === "path") return matches(tokens, rel);
      if (matches(tokens, base)) return true;
      if (kind === "name") return false;
      const segments = rel.split("/");
      return segments
        .slice(0, -1)
        .some((_, start) => matches(tokens, segments.slice(start).join("/")));
    });
  };
}
