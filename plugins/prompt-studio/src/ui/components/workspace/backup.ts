/**
 * @module harness-prompt-studio/ui/components/workspace/backup
 * @description Local backup of an unsaved Prompt Studio editor document, kept in `localStorage`.
 * @summary When the workspace is left with unsaved document changes (reload, close, another
 * route, component destroy) it writes the prompt id, the last server-confirmed document (base)
 * and the local draft synchronously before any request. Opening that prompt again merges the
 * backup three ways against the fresh server view; the backup is removed only after the server
 * accepted the merged document, or when the merged document is identical to the server view. A
 * backup is applied only to the prompt id it names. The backup holds no secret and no other field.
 */
import type { PromptStudioMessage } from "../../../shared/contracts";
import { cloneMessages, copyVariables, sameParamValue } from "./document";
import type { PromptStudioDocumentParts } from "./merge";

/** Key prefix of the per-prompt backups in `localStorage`. */
export const PROMPT_STUDIO_BACKUP_PREFIX = "dcf-harness.prompt-studio.backup.";

/** Draft of one prompt kept locally while the page is left. */
export interface IPromptStudioBackup {
  /** Prompt the backup belongs to; a backup is never applied to another prompt. */
  readonly promptId: string;
  /** Last document the server confirmed for this tab (merge base). */
  readonly base: PromptStudioDocumentParts;
  /** Local document draft when the page was left. */
  readonly local: PromptStudioDocumentParts;
}

/**
 * @description Browser `localStorage`, or `null` when it is unavailable
 * @summary Reading the global can throw in restricted or sandboxed frames; a missing storage
 * never breaks the editor, it only makes the backup fail.
 * @return {Storage | null} the storage, or `null`.
 * @function promptStudioStorage
 */
export function promptStudioStorage(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @description Key under which one prompt's backup is stored
 * @param {string} promptId - prompt id.
 * @return {string} the `localStorage` key.
 * @function promptBackupKey
 */
export function promptBackupKey(promptId: string): string {
  return `${PROMPT_STUDIO_BACKUP_PREFIX}${promptId}`;
}

/**
 * @description Writes one prompt's backup synchronously
 * @summary Returns `false` when there is no storage or the write fails (quota); the caller
 * blocks an unload in that case so the unsaved text is not lost silently.
 * @param {Storage | null} storage - target storage.
 * @param {IPromptStudioBackup} backup - prompt id, base document and local draft.
 * @return {boolean} whether the backup was stored.
 * @function writePromptBackup
 */
export function writePromptBackup(
  storage: Storage | null,
  backup: IPromptStudioBackup
): boolean {
  if (!storage || !backup?.promptId) return false;
  try {
    storage.setItem(
      promptBackupKey(backup.promptId),
      JSON.stringify({
        promptId: backup.promptId,
        base: backup.base,
        local: backup.local,
      })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * @description Reads the backup of one prompt, if any
 * @summary A missing, unreadable, malformed or foreign backup (another prompt id inside) is
 * ignored and returned as `null`; it is never applied to another prompt and never removed here.
 * @param {Storage | null} storage - source storage.
 * @param {string} promptId - prompt the backup must belong to.
 * @return {IPromptStudioBackup | null} the valid backup, or `null`.
 * @function readPromptBackup
 */
export function readPromptBackup(
  storage: Storage | null,
  promptId: string
): IPromptStudioBackup | null {
  if (!storage || !promptId) return null;
  try {
    const raw = storage.getItem(promptBackupKey(promptId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<IPromptStudioBackup> | null;
    if (!parsed || parsed.promptId !== promptId) return null;
    if (!isDocumentParts(parsed.base) || !isDocumentParts(parsed.local)) return null;
    return {
      promptId,
      base: normalizeParts(parsed.base),
      local: normalizeParts(parsed.local),
    };
  } catch {
    return null;
  }
}

/**
 * @description Removes the backup of one prompt; a missing entry is ignored
 * @param {Storage | null} storage - target storage.
 * @param {string} promptId - prompt id.
 * @return {void}
 * @function removePromptBackup
 */
export function removePromptBackup(storage: Storage | null, promptId: string): void {
  if (!storage || !promptId) return;
  try {
    storage.removeItem(promptBackupKey(promptId));
  } catch {
    // A failed removal leaves a backup that a later open consumes again as a no-op.
  }
}

/**
 * @description Whether two prompt documents hold the same messages, texts and variables
 * @param {PromptStudioDocumentParts} left - first document.
 * @param {PromptStudioDocumentParts} right - second document.
 * @return {boolean} `true` when both hold identical content.
 * @function sameDocumentParts
 */
export function sameDocumentParts(
  left: PromptStudioDocumentParts,
  right: PromptStudioDocumentParts
): boolean {
  return (
    sameParamValue(left.messages ?? [], right.messages ?? []) &&
    sameParamValue(left.texts ?? {}, right.texts ?? {}) &&
    sameParamValue(left.variables ?? {}, right.variables ?? {})
  );
}

/** Whether a parsed value has the document parts shape. */
function isDocumentParts(value: unknown): value is PromptStudioDocumentParts {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const parts = value as Partial<PromptStudioDocumentParts>;
  return (
    Array.isArray(parts.messages) &&
    isStringRecord(parts.texts) &&
    isStringRecord(parts.variables)
  );
}

/** Whether a parsed value is a plain object (not a list or null). */
function isStringRecord(value: unknown): value is Record<string, string> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Deep copy of the document parts read from storage. */
function normalizeParts(parts: PromptStudioDocumentParts): PromptStudioDocumentParts {
  return {
    messages: cloneMessages(parts.messages as PromptStudioMessage[]),
    texts: copyVariables(parts.texts),
    variables: copyVariables(parts.variables),
  };
}
