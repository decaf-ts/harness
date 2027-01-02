/**
 * @module harness-prompt-studio/backend/services/xlsx
 * @description Minimal XLSX archive writer of Prompt Studio: the sheet XML parts of
 * `shared/spreadsheet.ts` zipped with the optional `fflate` package.
 * @summary `fflate` is loaded on demand; when it cannot be loaded the writer answers a `501`
 * naming the package to install, so every other format keeps working without it.
 */
import { PromptStudioUnavailableError } from "../../shared/errors.js";
import {
  promptStudioXlsxParts,
  type PromptStudioSpreadsheetRow,
} from "../../shared/spreadsheet.js";

/** Runtime shape of the optional `fflate` archive writer. */
export type PromptStudioArchiveWriter = typeof import("fflate");

/** Loader of the archive writer; replaced in tests that simulate a missing package. */
export type PromptStudioArchiveLoader = () => Promise<PromptStudioArchiveWriter>;

/** Message answered when the optional archive writer is missing. */
export const PROMPT_STUDIO_EXPORT_UNAVAILABLE_MESSAGE =
  "Spreadsheet export is unavailable: install the optional `fflate` package to build XLSX files.";

/**
 * @description Load the optional `fflate` archive writer on demand
 * @summary Any failure to load the package becomes a `501` naming the package to install.
 * @return {Promise<PromptStudioArchiveWriter>} the loaded archive module.
 * @throws {PromptStudioUnavailableError} when `fflate` cannot be loaded.
 * @function loadPromptArchiveWriter
 */
export async function loadPromptArchiveWriter(): Promise<PromptStudioArchiveWriter> {
  try {
    return await import("fflate");
  } catch {
    throw new PromptStudioUnavailableError(PROMPT_STUDIO_EXPORT_UNAVAILABLE_MESSAGE);
  }
}

/**
 * @description Build a minimal XLSX archive of one sheet
 * @param {readonly PromptStudioSpreadsheetRow[]} rows - the table rows.
 * @param {string} name - the sheet name.
 * @param {PromptStudioArchiveLoader} [loadWriter] - the archive writer loader.
 * @return {Promise<Uint8Array>} the zipped XLSX bytes.
 * @throws {PromptStudioUnavailableError} when the archive writer cannot be loaded.
 * @function buildPromptStudioXlsx
 */
export async function buildPromptStudioXlsx(
  rows: readonly PromptStudioSpreadsheetRow[],
  name: string,
  loadWriter: PromptStudioArchiveLoader = loadPromptArchiveWriter
): Promise<Uint8Array> {
  let writer: PromptStudioArchiveWriter;
  try {
    writer = await loadWriter();
  } catch (error) {
    if (error instanceof PromptStudioUnavailableError) throw error;
    throw new PromptStudioUnavailableError(PROMPT_STUDIO_EXPORT_UNAVAILABLE_MESSAGE);
  }
  const parts = promptStudioXlsxParts(rows, name);
  const files: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(parts)) {
    files[path] = writer.strToU8(text);
  }
  return writer.zipSync(files, { level: 6 });
}
