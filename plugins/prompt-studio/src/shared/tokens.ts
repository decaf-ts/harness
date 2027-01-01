/**
 * @module harness-prompt-studio/shared/tokens
 * @description Prompt Studio token estimate of item and draft texts.
 * @summary The backend cannot import `@decaf-ts/harness` at runtime, so the plugin keeps one
 * estimator, the same 4 characters per token of `estimateContent` for a plain string.
 */

/** Characters per token of the estimate. */
const CHARS_PER_TOKEN = 4;

/**
 * @description Estimate the tokens of a plain text
 * @summary An empty text counts zero; otherwise one token per started group of 4 characters,
 * matching `estimateContent` of `@decaf-ts/harness/shared` for a string.
 * @param {string} text - the text.
 * @return {number} the estimated token count.
 * @function promptStudioTokenCount
 */
export function promptStudioTokenCount(text: string): number {
  const value = text ?? "";
  return value.length === 0 ? 0 : Math.ceil(value.length / CHARS_PER_TOKEN);
}
