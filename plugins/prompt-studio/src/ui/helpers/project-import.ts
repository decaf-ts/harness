/**
 * @module harness-prompt-studio/ui/helpers/project-import
 * @description Reading a picked project file and importing it into the open Prompt Studio project.
 * @summary One place reads the file text, parses the JSON, sends the parsed file to the import
 * route and reads the stored value of every kept variable, so the project panel and the empty
 * project view report the same counts and kept names.
 */
import type {
  PromptStudioImportNotice,
  PromptStudioImportResult,
  PromptStudioVariablePair,
} from "../../shared/contracts";
import type { PromptStudioTransport } from "../transport/client";
import type { TranslateService } from "@ngx-translate/core";

/** Result of an import with the stored value of each kept variable. */
export interface IPromptStudioImportOutcome {
  readonly result: PromptStudioImportResult;
  readonly kept: readonly PromptStudioVariablePair[];
}

/**
 * @description Translated line of one import notice
 * @summary What a Forge import could not hold is answered by code, name and count; the screen
 * turns it into text under `harness.promptStudio.importProject.notice.<code>` in the active
 * language.
 * @param {TranslateService} translate - the screen translator.
 * @param {PromptStudioImportNotice} notice - the notice answered by the import.
 * @return {string} the translated notice.
 * @function promptStudioImportNoticeText
 */
export function promptStudioImportNoticeText(
  translate: TranslateService,
  notice: PromptStudioImportNotice
): string {
  return translate.instant(`harness.promptStudio.importProject.notice.${notice.code}`, {
    name: notice.name ?? "",
    count: notice.count ?? 0,
  });
}

/** Reads a picked file as text, falling back to `FileReader` when the browser has no `text()`. */
function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsText(file);
  });
}

/**
 * @description Opens the browser file picker for a project file
 * @summary Builds the hidden native file input in script so no native control sits in a template;
 * it is attached to the body, clicked and removed when a file is chosen. Only JSON files are
 * offered.
 * @param {(file: File) => void} onFile - called with the chosen file.
 * @return {void}
 * @function openPromptStudioProjectPicker
 */
export function openPromptStudioProjectPicker(onFile: (file: File) => void): void {
  if (typeof document === "undefined") return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.hidden = true;
  input.setAttribute("data-testid", "prompt-studio-project-file-input");
  input.addEventListener(
    "change",
    () => {
      const file = input.files?.[0];
      input.remove();
      if (file) onFile(file);
    },
    { once: true }
  );
  document.body.appendChild(input);
  input.click();
}

/**
 * @description Reads, parses and imports one project file into a project
 * @summary The text is parsed as JSON before anything is sent (`invalidMessage` when it is not
 * JSON); the parsed file goes to `POST /prompt-studio/projects/:id/import`; when the answer lists
 * kept variable names, the stored project variables are read so each kept name shows the value
 * that was kept.
 * @param {PromptStudioTransport} transport - the Prompt Studio transport.
 * @param {string} projectId - the project receiving the file.
 * @param {File} file - the picked file.
 * @param {string} invalidMessage - translated refusal when the file is not JSON.
 * @return {Promise<IPromptStudioImportOutcome>} counts and kept variables with stored values.
 * @function promptStudioImportProjectFile
 */
export async function promptStudioImportProjectFile(
  transport: PromptStudioTransport,
  projectId: string,
  file: File,
  invalidMessage: string
): Promise<IPromptStudioImportOutcome> {
  const text = await readFileText(file);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(invalidMessage);
  }
  const result = await transport.importProject(projectId, parsed);
  const names = Array.isArray(result?.keptVariables) ? result.keptVariables : [];
  let kept: PromptStudioVariablePair[] = [];
  if (names.length) {
    const rows = await transport.getProjectVariables(projectId).catch(() => []);
    const stored = new Map<string, string>(
      (Array.isArray(rows) ? rows : []).map((row) => [row.name, row.value])
    );
    kept = names.map((name) => ({ name, value: stored.get(name) ?? "" }));
  }
  return { result, kept };
}
