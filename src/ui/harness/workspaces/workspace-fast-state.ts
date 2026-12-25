/**
 * @module harness-ui/workspaces/workspace-fast-state
 * @description Pure sessionStorage persistence for the Fast mode choice of one conversation.
 * @summary Stores one value per conversation under `dcf-harness-workspace-fast-mode:<conversationId>`;
 * only `"fast"` is kept and a standard choice removes the key. Every helper tolerates missing
 * storage and storage failures without throwing.
 */

/** Minimal storage surface needed by the Fast mode helpers. */
export interface WorkspaceFastModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Prefix of the per-conversation Fast mode storage key. */
export const WORKSPACE_FAST_MODE_STORAGE_PREFIX = "dcf-harness-workspace-fast-mode:";

/**
 * @description Build the storage key of one conversation's Fast mode choice
 * @param {string} conversationId - durable or draft conversation id.
 * @return {string} `dcf-harness-workspace-fast-mode:<conversationId>`.
 * @function workspaceFastModeStorageKey
 */
export function workspaceFastModeStorageKey(conversationId: string): string {
  return `${WORKSPACE_FAST_MODE_STORAGE_PREFIX}${conversationId}`;
}

/**
 * @description Read whether Fast mode is on for one conversation
 * @param {WorkspaceFastModeStorage | null | undefined} storage - sessionStorage-like store.
 * @param {string} conversationId - conversation whose choice is read.
 * @return {boolean} true only for a stored fast choice; missing state or storage failures mean standard.
 * @function loadFastMode
 */
export function loadFastMode(
  storage: WorkspaceFastModeStorage | null | undefined,
  conversationId: string
): boolean {
  if (!storage || !conversationId) return false;
  try {
    return storage.getItem(workspaceFastModeStorageKey(conversationId)) === "fast";
  } catch {
    return false;
  }
}

/**
 * @description Persist one conversation's Fast mode choice
 * @summary A fast choice writes `"fast"`; a standard choice removes the key. Storage failures are ignored.
 * @param {WorkspaceFastModeStorage | null | undefined} storage - sessionStorage-like store.
 * @param {string} conversationId - conversation whose choice is written.
 * @param {boolean} enabled - whether Fast mode is on.
 * @return {void}
 * @function saveFastMode
 */
export function saveFastMode(
  storage: WorkspaceFastModeStorage | null | undefined,
  conversationId: string,
  enabled: boolean
): void {
  if (!storage || !conversationId) return;
  try {
    if (enabled) storage.setItem(workspaceFastModeStorageKey(conversationId), "fast");
    else storage.removeItem(workspaceFastModeStorageKey(conversationId));
  } catch {
    // Storage may be unavailable (private mode, quota); the in-memory choice still works for this page.
  }
}

/**
 * @description Remove one conversation's stored Fast mode choice
 * @param {WorkspaceFastModeStorage | null | undefined} storage - sessionStorage-like store.
 * @param {string} conversationId - conversation whose choice is removed.
 * @return {void}
 * @function clearFastMode
 */
export function clearFastMode(
  storage: WorkspaceFastModeStorage | null | undefined,
  conversationId: string
): void {
  saveFastMode(storage, conversationId, false);
}

/**
 * @description Move a stored Fast mode choice when a draft becomes its durable conversation
 * @param {WorkspaceFastModeStorage | null | undefined} storage - sessionStorage-like store.
 * @param {string} from - previous conversation id.
 * @param {string} to - new conversation id.
 * @return {void}
 * @function moveFastMode
 */
export function moveFastMode(
  storage: WorkspaceFastModeStorage | null | undefined,
  from: string,
  to: string
): void {
  if (!from || !to || from === to) return;
  saveFastMode(storage, to, loadFastMode(storage, from));
  clearFastMode(storage, from);
}
