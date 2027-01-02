/**
 * @module harness-prompt-studio/ui/helpers/download
 * @description Browser download of an exported Prompt Studio file.
 */
import type { PromptStudioDownloadedFile } from "../transport/client";

/**
 * @description Saves an exported file through the browser download flow
 * @summary Creates an object URL, clicks a temporary anchor with the server file name and revokes
 * the URL afterwards. A browser without the object URL API (tests, old webviews) keeps the file
 * object without an error.
 * @param {PromptStudioDownloadedFile} file - the downloaded file.
 * @return {void}
 * @function promptStudioDownloadFile
 */
export function promptStudioDownloadFile(file: PromptStudioDownloadedFile): void {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return;
  }
  let url: string;
  try {
    url = URL.createObjectURL(file.bytes);
  } catch {
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.filename || "download";
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Revoking is best effort; the page keeps nothing of the anchor.
    }
  }
}
