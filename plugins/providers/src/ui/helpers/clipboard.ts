/**
 * @module harness-providers/ui/helpers/clipboard
 * @description The copy buttons of the commands the providers screen shows.
 */

/**
 * @description Copy a text to the clipboard
 * @param {string} text - what to copy.
 * @return {Promise<boolean>} false without clipboard access: the text on screen can still be selected.
 * @function copyText
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
