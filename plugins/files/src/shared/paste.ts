/**
 * @description Invisible marker that tags a pasted `@` token
 * @summary U+2060 (word joiner) is inserted right after the `@` of every token
 * in pasted text. It is invisible to the user but lets the client and the
 * server tell pasted mentions from typed ones.
 * @const PASTED_MENTION_MARKER
 * @type {string}
 * @memberOf module:harness-files
 */
export const PASTED_MENTION_MARKER = "\u2060";

const MENTION_START = /@(?=[^\s@])/gu;

/**
 * @description Mark every `@` token in pasted text
 * @summary Inserts {@link PASTED_MENTION_MARKER} after each `@` that starts a
 * mention, so the pasted text can later be recognized and either ignored or
 * cleaned. Used by the Angular composer when a paste contains `@`.
 * @param {string} text - the pasted text.
 * @returns {string} the text with protected mention markers.
 * @function protectPastedMentions
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import {
 *   protectPastedMentions,
 *   PASTED_MENTION_MARKER,
 * } from "@decaf-ts/harness-files";
 *
 * const pasted = protectPastedMentions("see @src/index.ts");
 * console.log(pasted.includes(PASTED_MENTION_MARKER)); // true
 * ```
 */
export function protectPastedMentions(text: string): string {
  return text.replace(MENTION_START, `@${PASTED_MENTION_MARKER}`);
}

/**
 * @description Test whether a mention token came from a paste
 * @param {string} token - the token text without the leading `@`.
 * @returns {boolean} `true` when the token carries {@link PASTED_MENTION_MARKER}.
 * @function isProtectedMentionToken
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import {
 *   isProtectedMentionToken,
 *   protectPastedMentions,
 * } from "@decaf-ts/harness-files";
 *
 * const pasted = protectPastedMentions("@src/index.ts");
 * console.log(isProtectedMentionToken(pasted.slice(1))); // true
 * ```
 */
export function isProtectedMentionToken(token: string): boolean {
  return token.includes(PASTED_MENTION_MARKER);
}

/**
 * @description Remove every pasted-mention marker from text
 * @summary Strips all {@link PASTED_MENTION_MARKER} characters, restoring the
 * original visible text after a paste is accepted as plain prose.
 * @param {string} text - text that may contain pasted-mention markers.
 * @returns {string} the text without markers.
 * @function stripPastedMentionMarkers
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import {
 *   protectPastedMentions,
 *   stripPastedMentionMarkers,
 * } from "@decaf-ts/harness-files";
 *
 * const pasted = protectPastedMentions("see @src/index.ts");
 * console.log(stripPastedMentionMarkers(pasted)); // "see @src/index.ts"
 * ```
 */
export function stripPastedMentionMarkers(text: string): string {
  return text.replaceAll(PASTED_MENTION_MARKER, "");
}
