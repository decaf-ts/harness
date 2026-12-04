/**
 * @description Host-token override policy for plugin themes.
 * @summary A plugin theme stylesheet is trusted global content: the host
 * attaches it as a `<link>` after the core token layer, so an unscoped
 * `:root` rule could restyle the whole application. This module defines the
 * documented allowlist, the activation selector, and a small static validator
 * scaffold/template authors can run against their CSS before shipping it.
 *
 * A compliant theme overrides only the allowlisted host token families
 * (`--dsw-alias-*`, `--dsh-*`) under
 * `:root[data-harness-plugin-theme="<themeId>"]`. Plugin-private tokens keep
 * the `--ds-plugin-<id>-*` namespace and may be declared on plugin-owned DOM
 * (`[data-plugin-id="<id>"]`). Every other custom property is rejected.
 * @module app/plugins/theme-token-policy
 * @category Client
 */

/**
 * @description Attribute the host sets on `documentElement` for the single active theme.
 * @summary The active theme id is mirrored onto this attribute so only that
 * theme's `:root[data-harness-plugin-theme="<id>"]` rules can override host
 * tokens.
 * @type {string}
 * @const ACTIVE_THEME_ATTRIBUTE
 * @category Client
 */
export const ACTIVE_THEME_ATTRIBUTE = "data-harness-plugin-theme";

/**
 * @description Plugin-private token prefix.
 * @summary Plugin owners append their own id to this prefix, for example
 * `--ds-plugin-notes-accent`; private tokens may be declared on plugin-owned
 * DOM and are exempt from the host-token allowlist.
 * @type {string}
 * @const PLUGIN_PRIVATE_TOKEN_PREFIX
 * @category Client
 */
export const PLUGIN_PRIVATE_TOKEN_PREFIX = "--ds-plugin-";

/**
 * @description Documented allowlist of host token families a theme may override.
 * @summary A theme may override these families only while it is the active
 * theme. Order is cosmetic; membership is a prefix test.
 * @type {string[]}
 * @const HOST_THEME_TOKEN_FAMILIES
 * @category Client
 */
export const HOST_THEME_TOKEN_FAMILIES = [
  "--dsw-alias-",
  "--dsh-",
] as const;

/**
 * @description Host token families as a mutable list for callers that iterate.
 * @type {string[]}
 * @const HOST_THEME_TOKEN_ALLOWLIST
 * @category Client
 */
export const HOST_THEME_TOKEN_ALLOWLIST: readonly string[] =
  HOST_THEME_TOKEN_FAMILIES;

/**
 * @description Why a theme stylesheet failed or earned a warning.
 * @summary `unscoped-root` marks a global `:root` override,
 * `non-allowlisted-token` marks a host custom property outside the allowlist,
 * `host-token-outside-active-selector` warns about an allowlisted host token
 * declared outside the active-theme selector, and `untrusted-import` marks a
 * stylesheet-loading `@import` at-rule.
 * @typedef {("unscoped-root"|"non-allowlisted-token"|"host-token-outside-active-selector"|"untrusted-import")} ThemeCssIssueCode
 * @category Client
 */
export type ThemeCssIssueCode =
  | "unscoped-root"
  | "non-allowlisted-token"
  | "host-token-outside-active-selector"
  | "untrusted-import";

/**
 * @description One deterministic finding produced by {@link validateThemeCss}.
 * @summary Carries a stable machine code, a severity, a human-readable message,
 * and the offending selector and custom property when they apply.
 * @interface ThemeCssIssue
 * @category Client
 */
export interface ThemeCssIssue {
  /** Stable machine code for the finding. */
  code: ThemeCssIssueCode;
  /** `error` fails validation; `warning` is advisory only. */
  severity: "error" | "warning";
  /** Human-readable, deterministic explanation. */
  message: string;
  /** Selector the finding belongs to, when applicable. */
  selector?: string;
  /** Custom property the finding belongs to, when applicable. */
  token?: string;
}

/**
 * @description Result of validating one theme stylesheet.
 * @summary `valid` is true when there are no `error` findings; `warnings` never
 * fail validation. `issues` preserves source order, and `errors`/`warnings`
 * are the same findings split by severity.
 * @interface ThemeCssValidation
 * @category Client
 */
export interface ThemeCssValidation {
  /** True when the stylesheet produced no errors (warnings do not fail). */
  valid: boolean;
  /** Every finding, in source order. */
  issues: ThemeCssIssue[];
  /** Findings with `severity: "error"`. */
  errors: ThemeCssIssue[];
  /** Findings with `severity: "warning"`. */
  warnings: ThemeCssIssue[];
}

/**
 * @description Options accepted by {@link validateThemeCss}.
 * @interface ThemeCssValidationOptions
 * @category Client
 */
export interface ThemeCssValidationOptions {
  /** Theme id used in the activation selector. */
  themeId: string;
  /** Plugin id, used only to make messages more specific. */
  pluginId?: string;
}

/**
 * @description Tests whether `token` belongs to an allowlisted host token family.
 * @param {string} token - the custom property name, for example `--dsh-accent`.
 * @return {boolean} `true` when the token starts with a
 * {@link HOST_THEME_TOKEN_FAMILIES} prefix.
 * @function isAllowlistedHostToken
 * @category Client
 */
export function isAllowlistedHostToken(token: string): boolean {
  return HOST_THEME_TOKEN_FAMILIES.some((prefix) => token.startsWith(prefix));
}

/**
 * @description Tests whether `token` uses the plugin-private namespace.
 * @param {string} token - the custom property name to test.
 * @return {boolean} `true` when the token starts with
 * {@link PLUGIN_PRIVATE_TOKEN_PREFIX}.
 * @function isPluginPrivateToken
 * @category Client
 */
export function isPluginPrivateToken(token: string): boolean {
  return token.startsWith(PLUGIN_PRIVATE_TOKEN_PREFIX);
}

/**
 * @description Tests whether `token` is host-owned.
 * @summary A token is host-owned when it is not plugin-private, so it is either
 * an allowlisted host family or a foreign custom property that the policy
 * rejects.
 * @param {string} token - the custom property name to test.
 * @return {boolean} `true` when {@link isPluginPrivateToken} is false.
 * @function isHostToken
 * @category Client
 */
export function isHostToken(token: string): boolean {
  return !isPluginPrivateToken(token);
}

/** Escapes a value for use inside a double-quoted attribute selector. */
function escapeAttributeValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * @description Builds the activation selector for one theme.
 * @param {string} themeId - the theme contribution id.
 * @return {string} `:root[data-harness-plugin-theme="<themeId>"]`.
 * @function activeThemeRootSelector
 * @category Client
 */
export function activeThemeRootSelector(themeId: string): string {
  return `:root[${ACTIVE_THEME_ATTRIBUTE}="${escapeAttributeValue(themeId)}"]`;
}

const ACTIVE_ATTRIBUTE_PATTERN = new RegExp(
  `\\[\\s*${ACTIVE_THEME_ATTRIBUTE}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\]\\s]+))\\s*\\]`,
  "i",
);

/** Reads the `data-harness-plugin-theme` value from a selector, if present. */
function activeThemeValue(selector: string): string | undefined {
  const match = ACTIVE_ATTRIBUTE_PATTERN.exec(selector);
  if (!match) return undefined;
  return match[1] ?? match[2] ?? match[3];
}

/**
 * @description Whether a selector is scoped to the given active theme root.
 * @summary True when the selector begins with `:root` and carries a matching
 * `data-harness-plugin-theme` attribute. Descendant selectors under that root
 * (for example `:root[data-harness-plugin-theme="x"] .card`) also qualify.
 * @param {string} selector - one selector from a selector list.
 * @param {string} themeId - the active theme id.
 * @return {boolean} true when the selector is scoped to the active theme.
 * @function isActiveThemeRootSelector
 * @category Client
 */
export function isActiveThemeRootSelector(
  selector: string,
  themeId: string,
): boolean {
  const trimmed = selector.trim();
  if (!/^:root(?![-\w])/i.test(trimmed)) return false;
  return activeThemeValue(trimmed) === themeId;
}

/** True when the selector addresses the document root at all. */
function addressesRoot(selector: string): boolean {
  return /^:root(?![-\w])/i.test(selector.trim());
}

/**
 * @description Validates theme CSS against the host-token override policy.
 * @summary Parses style rules (including rules nested in `@media`,
 * `@supports`, `@layer`, `@container`, `@scope`, and `@starting-style`), then
 * reports:
 *
 * - `unscoped-root` (error): a `:root` selector that is not scoped to the
 *   active theme attribute. Such a rule leaks globally.
 * - `non-allowlisted-token` (error): a custom property outside the
 *   `--dsw-alias-*` / `--dsh-*` allowlist and the `--ds-plugin-*` private
 *   namespace.
 * - `host-token-outside-active-selector` (warning): an allowlisted host token
 *   declared on a non-root or plugin-local selector instead of the active
 *   theme root.
 * - `untrusted-import` (error): a stylesheet-loading `@import` at-rule. A
 *   theme may not pull in another sheet, so any `@import` fails validation.
 *
 * The parser is intentionally small and static: it never executes CSS and
 * never mutates it. It is deterministic for the same input.
 * @param {string} css - the theme stylesheet source.
 * @param {ThemeCssValidationOptions} options - active theme identity.
 * @return {ThemeCssValidation} findings and the overall validity.
 * @function validateThemeCss
 * @category Client
 */
export function validateThemeCss(
  css: string,
  options: ThemeCssValidationOptions,
): ThemeCssValidation {
  const themeId = options.themeId;
  const issues: ThemeCssIssue[] = [];
  if (typeof css !== "string" || !css.trim()) {
    return emptyValidation();
  }

  walkRules(
    stripComments(css),
    (selectorText, body) => {
      const selectors = splitSelectorList(selectorText);
      const tokens = customProperties(body);
      for (const selector of selectors) {
        const scopedToActive = isActiveThemeRootSelector(selector, themeId);
        if (addressesRoot(selector) && !scopedToActive) {
          issues.push({
            code: "unscoped-root",
            severity: "error",
            selector,
            message:
              `Unscoped ":root" selector "${selector}" leaks globally; ` +
              `scope host-token overrides under ${activeThemeRootSelector(themeId)}.`,
          });
        }
        for (const token of tokens) {
          if (isPluginPrivateToken(token)) continue;
          if (!isAllowlistedHostToken(token)) {
            issues.push({
              code: "non-allowlisted-token",
              severity: "error",
              selector,
              token,
              message:
                `Host token "${token}" is not allowlisted; ` +
                `themes may override only ${HOST_THEME_TOKEN_FAMILIES.join(", ")}.`,
            });
            continue;
          }
          if (!scopedToActive) {
            issues.push({
              code: "host-token-outside-active-selector",
              severity: "warning",
              selector,
              token,
              message:
                `Allowlisted host token "${token}" is declared outside ` +
                `${activeThemeRootSelector(themeId)}.`,
            });
          }
        }
      }
    },
    (prelude) => {
      if (/^@import\b/i.test(prelude)) {
        issues.push({
          code: "untrusted-import",
          severity: "error",
          message:
            `Stylesheet-loading at-rule "${prelude.slice(0, 80)}" is not ` +
            `allowed; theme stylesheets may not @import other sheets.`,
        });
      }
    },
  );

  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return {
    valid: errors.length === 0,
    issues,
    errors,
    warnings,
  };
}

function emptyValidation(): ThemeCssValidation {
  return { valid: true, issues: [], errors: [], warnings: [] };
}

/** Removes `/* ... *\/` comments so braces inside comments are ignored. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

const AT_RULE_WITH_BODY =
  /^@(media|supports|layer|container|document|scope|starting-style)\b/i;

/**
 * @description Walks CSS rules in source order.
 * @summary Invokes `visit(selectorText, declarationBody)` for every style rule
 * and recurses into conditional at-rules that have a body (`@media`,
 * `@supports`, `@layer`, `@container`, `@document`, `@scope`, and
 * `@starting-style`), so rules nested in those blocks are scanned too. When
 * supplied, `onAtRule` receives the trimmed prelude of every statement
 * at-rule (`@import`, `@charset`, ...) and every at-rule with a body, letting
 * callers reject preludes such as stylesheet-loading `@import` without
 * changing the style-rule visitor.
 * @param {string} css Stylesheet source to walk.
 * @param {function(string, string): void} visit Callback for each style rule.
 * @param {function(string): void} [onAtRule] Callback for statement and
 * at-rule preludes.
 * @returns {void}
 * @function walkRules
 */
function walkRules(
  css: string,
  visit: (selectorText: string, body: string) => void,
  onAtRule?: (prelude: string) => void,
): void {
  let index = 0;
  const length = css.length;
  while (index < length) {
    while (index < length && /\s/.test(css[index])) index += 1;
    if (index >= length) break;

    const preludeStart = index;
    let quote: string | null = null;
    let parens = 0;
    while (index < length) {
      const char = css[index];
      if (quote) {
        if (char === quote && css[index - 1] !== "\\") quote = null;
        index += 1;
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        index += 1;
        continue;
      }
      if (char === "(") parens += 1;
      else if (char === ")") parens = Math.max(0, parens - 1);
      else if (parens === 0 && (char === "{" || char === ";")) break;
      index += 1;
    }
    if (index >= length) break;

    const prelude = css.slice(preludeStart, index).trim();
    if (css[index] === ";") {
      if (prelude.startsWith("@")) onAtRule?.(prelude);
      index += 1;
      continue;
    }

    const bodyStart = index + 1;
    let depth = 1;
    let cursor = bodyStart;
    quote = null;
    while (cursor < length && depth > 0) {
      const char = css[cursor];
      if (quote) {
        if (char === quote && css[cursor - 1] !== "\\") quote = null;
        cursor += 1;
        continue;
      }
      if (char === '"' || char === "'") quote = char;
      else if (char === "{") depth += 1;
      else if (char === "}") depth -= 1;
      cursor += 1;
    }
    const body = css.slice(bodyStart, cursor - 1);
    index = cursor;

    if (!prelude) continue;
    if (prelude.startsWith("@")) {
      onAtRule?.(prelude);
      if (AT_RULE_WITH_BODY.test(prelude)) {
        walkRules(body, visit, onAtRule);
      }
      continue;
    }
    visit(prelude, body);
  }
}

/** Splits a selector list on top-level commas. */
function splitSelectorList(selectorText: string): string[] {
  const selectors: string[] = [];
  let current = "";
  let quote: string | null = null;
  let brackets = 0;
  let parens = 0;
  for (let index = 0; index < selectorText.length; index += 1) {
    const char = selectorText[index];
    if (quote) {
      current += char;
      if (char === quote && selectorText[index - 1] !== "\\") quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "[") brackets += 1;
    else if (char === "]") brackets = Math.max(0, brackets - 1);
    else if (char === "(") parens += 1;
    else if (char === ")") parens = Math.max(0, parens - 1);
    else if (char === "," && brackets === 0 && parens === 0) {
      const trimmed = current.trim();
      if (trimmed) selectors.push(trimmed);
      current = "";
      continue;
    }
    current += char;
  }
  const trimmed = current.trim();
  if (trimmed) selectors.push(trimmed);
  return selectors;
}

/** Extracts custom-property names declared in a declaration body. */
function customProperties(body: string): string[] {
  const tokens: string[] = [];
  const pattern = /(?:^|[;{\s])(--[\w-]+)\s*:/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) {
    tokens.push(match[1]);
  }
  return tokens;
}
