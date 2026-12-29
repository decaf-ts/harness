/**
 * @description Whether a branch name is a protected one
 * @summary The list is the text stored in the settings: names separated by
 * commas, trimmed, empty ones left out. `*` in a name stands for any text, `/`
 * included; every other character stands for itself, and the whole name is
 * compared. An empty list protects none.
 * @param {string} branch - the branch name to check.
 * @param {string | undefined} list - the protected-branch list of the settings.
 * @returns {boolean} true when the branch matches one name of the list.
 * @function isProtected
 * @category Tasks
 */
export function isProtected(
  branch: string,
  list: string | undefined
): boolean {
  const name = String(branch ?? "");
  if (!name) return false;
  for (const entry of String(list ?? "").split(",")) {
    const pattern = entry.trim();
    if (!pattern) continue;
    const source = pattern
      .split("*")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    if (new RegExp(`^${source}$`).test(name)) return true;
  }
  return false;
}
