/**
 * @module harness-workspaces/ui/helpers/workspace-fast-state
 * @description Pure sessionStorage persistence for the Fast mode choice of one conversation.
 * @summary Stores one explicit choice per conversation under `dcf-harness-workspace-fast-mode:<conversationId>`:
 * `"fast"` or `"standard"`; absence means no choice was stored. Every helper tolerates missing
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
 * @description Read the stored Fast mode choice of one conversation
 * @param {WorkspaceFastModeStorage | null | undefined} storage - sessionStorage-like store.
 * @param {string} conversationId - conversation whose choice is read.
 * @return {boolean | undefined} `true` for `"fast"`, `false` for `"standard"`, `undefined` when no choice is stored.
 * @function loadFastModeChoice
 */
export function loadFastModeChoice(
  storage: WorkspaceFastModeStorage | null | undefined,
  conversationId: string
): boolean | undefined {
  if (!storage || !conversationId) return undefined;
  try {
    const stored = storage.getItem(workspaceFastModeStorageKey(conversationId));
    if (stored === "fast") return true;
    if (stored === "standard") return false;
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description Whether one conversation has an explicit stored Fast mode choice
 * @param {WorkspaceFastModeStorage | null | undefined} storage - sessionStorage-like store.
 * @param {string} conversationId - conversation whose choice is checked.
 * @return {boolean} true when `"fast"` or `"standard"` is stored.
 * @function hasFastModeChoice
 */
export function hasFastModeChoice(
  storage: WorkspaceFastModeStorage | null | undefined,
  conversationId: string
): boolean {
  return loadFastModeChoice(storage, conversationId) !== undefined;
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
  return loadFastModeChoice(storage, conversationId) === true;
}

/**
 * @description Persist one conversation's Fast mode choice
 * @summary A fast choice writes `"fast"` and a standard choice writes `"standard"`, so an explicit
 * standard choice stays distinct from no stored choice. Storage failures are ignored.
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
    storage.setItem(
      workspaceFastModeStorageKey(conversationId),
      enabled ? "fast" : "standard"
    );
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
  if (!storage || !conversationId) return;
  try {
    storage.removeItem(workspaceFastModeStorageKey(conversationId));
  } catch {
    // Storage may be unavailable (private mode, quota); nothing to clear in that case.
  }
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
  const choice = loadFastModeChoice(storage, from);
  clearFastMode(storage, from);
  if (choice !== undefined) saveFastMode(storage, to, choice);
}
