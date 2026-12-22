import { COMMAND_NAME_PATTERN } from "../parse-command";

/**
 * @description Normalize an owner-typed command name
 * @summary Trims, drops one leading `/`, lowercases, maps `:`, spaces and
 * slashes to `-` and collapses repeated `-`. The result may still be invalid.
 * @param {string} raw - typed name or file base name.
 * @return {string} the normalized name.
 * @function normalizeName
 * @category Commands
 */
export function normalizeName(raw: string): string {
  return raw
    .trim()
    .replace(/^\//, "")
    .toLowerCase()
    .replace(/[: /\\]+/g, "-")
    .replace(/-{2,}/g, "-");
}

/**
 * @description Normalize a name and check it against the command name rule
 * @param {string} raw - typed name or file base name.
 * @return {string | undefined} the normalized name, or `undefined` when invalid.
 * @function validateName
 * @category Commands
 */
export function validateName(raw: string): string | undefined {
  const name = normalizeName(raw);
  return COMMAND_NAME_PATTERN.test(name) ? name : undefined;
}
