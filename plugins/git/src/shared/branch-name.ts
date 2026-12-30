/**
 * @module harness-git/shared/branch-name
 * @description Pure branch and worktree name rules shared by the server and
 * the screen.
 * @summary A mirror of `git check-ref-format --branch` for immediate feedback;
 * the backend still runs the real check before any branch is created.
 */

/**
 * @description Validate a short branch name against git's rules
 * @summary Mirrors `git check-ref-format --branch` short-name checks for
 * client-side feedback; git remains the authoritative gate.
 * @param {string} name - proposed branch name (short form, no `refs/` prefix).
 * @return {string | null} null when valid, otherwise a short reason.
 * @function validateBranchName
 */
export function validateBranchName(name: string): string | null {
  if (name === "") return "empty";
  if (name === "@") return "at-sign";
  if (name.startsWith("-")) return "leading-dash";
  if (name.endsWith(".")) return "trailing-dot";
  if (name.endsWith(".lock")) return "lock-suffix";
  if (name.includes("..")) return "double-dot";
  if (name.includes("@{")) return "at-brace";
  if (name.includes("//")) return "double-slash";
  if (name.includes(" ")) return "space";
  if (name.includes("~") || name.includes("^") || name.includes(":")) {
    return "forbidden-char";
  }
  if (
    name.includes("?") ||
    name.includes("*") ||
    name.includes("[") ||
    name.includes("\\")
  ) {
    return "forbidden-char";
  }
  for (const ch of name) {
    const code = ch.codePointAt(0);
    if (code !== undefined && (code < 0x20 || code === 0x7f)) return "control-char";
  }
  for (const component of name.split("/")) {
    if (component === "") return "empty-component";
    if (component.startsWith(".")) return "dot-component";
    if (component.endsWith(".lock")) return "lock-suffix";
  }
  if (name.length > 1000) return "too-long";
  return null;
}

/**
 * @description Sanitize a proposed worktree name into a directory and branch
 * component: lowercase, `a-z0-9._-`, no leading or trailing dash or dot, at
 * most 64 characters.
 * @param {string} raw - the proposed worktree name.
 * @return {string | null} the usable name, or null when nothing remains.
 * @function sanitizeWorktreeName
 */
export function sanitizeWorktreeName(raw: string): string | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+/, "")
    .replace(/[-.]+$/, "")
    .slice(0, 64);
  if (cleaned === "" || cleaned === "." || cleaned === "..") return null;
  return cleaned;
}
