/**
 * @module harness/core/devops/branchStrategy
 * @description Pure, process-free branch naming rules for task workspaces.
 * @summary Implements the M2 branch template: a deterministic name derived from
 * the Jira id when the task is Jira-linked, otherwise the spec id; the base is
 * the project's default branch. No git process is touched here, so the rules
 * are cheap to unit-test and safe to import in a browser bundle.
 */
import { BranchCoordinationError } from "./errors";
import type {
  BranchIdentityInput,
  BranchIdentitySource,
  BranchNamingStrategy,
  ResolvedBranchName,
} from "./types";

/** Default branch-name template (the identity on its own). */
export const DEFAULT_BRANCH_TEMPLATE = "{id}";

/** Default base branch when a project has no `defaultBranch`. */
export const DEFAULT_BASE_BRANCH = "main";

/** Maximum accepted branch-name length. */
export const MAX_BRANCH_NAME_LENGTH = 240;

const TEMPLATE_TOKENS = new Set([
  "id",
  "jiraId",
  "specId",
  "taskId",
  "projectKey",
]);

/**
 * @description Reduce an arbitrary identifier to a git-safe fragment.
 * @summary Keeps letters, digits, `.`, `_` and `-`; turns everything else
 * (including `/`, whitespace and `~^:?*[\`) into `-`; collapses runs of `-`
 * and `..`, and trims leading/trailing separators. Fragments never carry a
 * path separator, so only the template decides branch hierarchy.
 * @param {string} [value] - raw identifier.
 * @return {string} the sanitized fragment (empty when the input is empty).
 * @function sanitizeBranchFragment
 * @memberOf module:harness/core/devops
 */
export function sanitizeBranchFragment(value?: string): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/-{2,}/g, "-")
    .replace(/^[-._]+/, "")
    .replace(/[-._]+$/, "");
}

/**
 * @description Validate a rendered branch name against git's ref rules.
 * @summary Mirrors `git check-ref-format --branch`: no whitespace or control
 * characters, none of `~^:?*[\`, no `..`, no `@{`, no `//`, no leading/trailing
 * `/` or `.`, and no path segment that starts with `.` or ends with `.`/`.lock`.
 * The coordinator additionally runs the real `git check-ref-format` as the
 * authoritative check before creating anything.
 * @param {string} name - the branch name to check.
 * @return {boolean} `true` when the name is structurally valid.
 * @function isValidBranchName
 * @memberOf module:harness/core/devops
 */
export function isValidBranchName(name: string): boolean {
  if (typeof name !== "string") return false;
  const trimmed = name.trim();
  if (!trimmed || trimmed !== name) return false;
  if (trimmed.length > MAX_BRANCH_NAME_LENGTH) return false;
  if (trimmed.startsWith("/") || trimmed.endsWith("/")) return false;
  if (trimmed.endsWith(".") || trimmed.includes("..")) return false;
  if (trimmed.includes("//") || trimmed.includes("@{")) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\s~^:?*[\\\x00-\x1f\x7f]/.test(trimmed)) return false;
  for (const segment of trimmed.split("/")) {
    if (!segment) return false;
    if (segment.startsWith(".")) return false;
    if (segment.endsWith(".") || segment.endsWith(".lock")) return false;
  }
  return true;
}

/**
 * @description Render a branch template with sanitized fragment variables.
 * @summary Only the documented placeholders are accepted; an unknown token
 * raises `BRANCH_NAME_INVALID` instead of being silently dropped. The rendered
 * name is then validated.
 * @param {string} template - template containing `{id}`-style placeholders.
 * @param {Record<string, string>} fragments - sanitized placeholder values.
 * @return {string} the validated branch name.
 * @throws {BranchCoordinationError} `BRANCH_NAME_INVALID` for an unknown token
 * or an invalid rendered name.
 * @function renderBranchTemplate
 * @memberOf module:harness/core/devops
 */
export function renderBranchTemplate(
  template: string,
  fragments: Record<string, string>
): string {
  const source = template?.trim();
  if (!source) {
    throw new BranchCoordinationError(
      "BRANCH_NAME_INVALID",
      "branchTemplate cannot be blank"
    );
  }
  const unknown: string[] = [];
  const rendered = source.replace(/\{(\w+)\}/g, (_match, token: string) => {
    if (!TEMPLATE_TOKENS.has(token)) {
      unknown.push(token);
      return "";
    }
    return fragments[token] ?? "";
  });
  if (unknown.length) {
    throw new BranchCoordinationError(
      "BRANCH_NAME_INVALID",
      `branchTemplate has unknown placeholder(s): ${[...new Set(unknown)]
        .map((token) => `{${token}}`)
        .join(", ")}`
    );
  }
  // Collapse accidental separators produced by empty fragments.
  const normalized = rendered
    .replace(/\/{2,}/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  if (!isValidBranchName(normalized)) {
    throw new BranchCoordinationError(
      "BRANCH_NAME_INVALID",
      `branchTemplate produced an invalid git branch name: "${normalized}"`
    );
  }
  return normalized;
}

/**
 * @description Derive the deterministic task branch name.
 * @summary Chooses the identity by the approved rule: a linked Jira id wins
 * when Jira is enabled (`preferJira`, default true), otherwise the spec id,
 * falling back to the task id. Applies the template (default `{id}`), optional
 * lowercasing, and validates the result.
 * @param {BranchIdentityInput} input - ids and source constraints.
 * @param {BranchNamingStrategy} [strategy] - template/base/format options.
 * @return {ResolvedBranchName} the branch plus the identity/source used.
 * @throws {BranchCoordinationError} `BRANCH_IDENTITY_MISSING` when no usable id
 * is available, or `BRANCH_NAME_INVALID` for an invalid template/name.
 * @function deriveBranchName
 * @memberOf module:harness/core/devops
 */
export function deriveBranchName(
  input: BranchIdentityInput,
  strategy: BranchNamingStrategy = {}
): ResolvedBranchName {
  const jiraId = sanitizeBranchFragment(input.jiraId);
  const specId = sanitizeBranchFragment(input.specId);
  const taskId = sanitizeBranchFragment(input.taskId);
  const projectKey = sanitizeBranchFragment(input.projectKey);
  const jiraLinked = input.jiraLinked ?? true;
  const preferJira = strategy.preferJira ?? true;

  let source: BranchIdentitySource | undefined = input.source;
  if (!source) {
    if (preferJira && jiraLinked && jiraId) source = "jira";
    else if (specId) source = "spec";
    else if (jiraId) source = "jira";
    else if (taskId) source = "spec";
  }

  if (!source) {
    throw new BranchCoordinationError(
      "BRANCH_IDENTITY_MISSING",
      "cannot derive a task branch: no linked Jira id, spec id, or task id is available"
    );
  }

  const identity = source === "jira" ? jiraId : specId || taskId;
  if (!identity) {
    throw new BranchCoordinationError(
      "BRANCH_IDENTITY_MISSING",
      source === "jira"
        ? "cannot derive a Jira-named task branch: the task is not linked to a Jira id"
        : "cannot derive a spec-named task branch: no spec id or task id is available"
    );
  }

  const template = strategy.template?.trim() || DEFAULT_BRANCH_TEMPLATE;
  const rendered = renderBranchTemplate(template, {
    id: identity,
    jiraId,
    specId,
    taskId,
    projectKey,
  });
  const branch = strategy.lowercase ? rendered.toLowerCase() : rendered;
  if (!isValidBranchName(branch)) {
    throw new BranchCoordinationError(
      "BRANCH_NAME_INVALID",
      `derived branch name is not a valid git branch: "${branch}"`
    );
  }
  return { branch, identity, source };
}
