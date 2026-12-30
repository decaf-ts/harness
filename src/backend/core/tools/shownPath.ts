/**
 * @description A path as text a person can trust in a question
 * @summary Quoted, with every control, format, line and paragraph character
 * escaped, so that a name cannot reorder, hide or break the text around it.
 * @param {string} path - the path to show.
 * @returns {string} the quoted text.
 * @function shownPath
 * @category Tools
 */
export function shownPath(path: string): string {
  return JSON.stringify(path).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (found) =>
    Array.from(
      { length: found.length },
      (_, index) => `\\u${found.charCodeAt(index).toString(16).padStart(4, "0")}`
    ).join("")
  );
}
