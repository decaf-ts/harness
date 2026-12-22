/**
 * @module harness-files/ui/helpers/search-preferences
 * @description Browser persistence of the workspace search preferences.
 * @summary Stores the preferences per workspace root in `localStorage` under
 * `dcf-harness-workspace-files-search.v1`. Only fields that differ from the
 * defaults are written; a missing or malformed stored value reads as the
 * defaults (approved door 5, AC 13).
 */
import {
  changedSearchPreferences,
  defaultSearchPreferences,
  readSearchPreferences,
} from "../../shared/search-rules";
import type { WorkspaceSearchPreferences } from "../../shared/search-rules";

/** `localStorage` key holding the per-root search preferences (door 5). */
export const SEARCH_PREFERENCES_STORAGE_KEY =
  "dcf-harness-workspace-files-search.v1";

/** Minimal storage surface the helpers need. */
export type SearchPreferencesStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function resolveStorage(
  storage?: SearchPreferencesStorage | null
): SearchPreferencesStorage | null {
  if (storage) return storage;
  const candidate = (globalThis as { localStorage?: SearchPreferencesStorage })
    .localStorage;
  return candidate ?? null;
}

function readDocument(
  storage: SearchPreferencesStorage | null
): Record<string, unknown> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(SEARCH_PREFERENCES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return { ...(parsed as Record<string, unknown>) };
  } catch {
    return {};
  }
}

/**
 * @description Read the stored search preferences of one workspace root
 * @summary Missing, unreadable or malformed storage reads as the defaults;
 * each stored field is validated on its own by {@link readSearchPreferences}.
 * @param {string} workspaceRoot - workspace root key.
 * @param {SearchPreferencesStorage | null} [storage] - storage override.
 * @returns {WorkspaceSearchPreferences} the preferences to use.
 * @function readWorkspaceSearchPreferences
 * @memberOf module:harness-files/ui/helpers/search-preferences
 */
export function readWorkspaceSearchPreferences(
  workspaceRoot: string,
  storage?: SearchPreferencesStorage | null
): WorkspaceSearchPreferences {
  const store = resolveStorage(storage);
  if (!workspaceRoot) return defaultSearchPreferences();
  const document = readDocument(store);
  if (!Object.hasOwn(document, workspaceRoot)) {
    return defaultSearchPreferences();
  }
  return readSearchPreferences(document[workspaceRoot]);
}

/**
 * @description Persist the search preferences of one workspace root
 * @summary Stores only the fields that differ from the defaults, dropping the
 * root entry when nothing differs and removing the storage key when the
 * document becomes empty. Storage failures are ignored.
 * @param {string} workspaceRoot - workspace root key.
 * @param {WorkspaceSearchPreferences} preferences - preferences to store.
 * @param {SearchPreferencesStorage | null} [storage] - storage override.
 * @returns {void}
 * @function writeWorkspaceSearchPreferences
 * @memberOf module:harness-files/ui/helpers/search-preferences
 */
export function writeWorkspaceSearchPreferences(
  workspaceRoot: string,
  preferences: WorkspaceSearchPreferences,
  storage?: SearchPreferencesStorage | null
): void {
  const store = resolveStorage(storage);
  if (!store || !workspaceRoot) return;
  const document = readDocument(store);
  const changed = changedSearchPreferences(preferences);
  if (changed) {
    document[workspaceRoot] = changed;
  } else {
    delete document[workspaceRoot];
  }
  try {
    if (Object.keys(document).length === 0) {
      store.removeItem(SEARCH_PREFERENCES_STORAGE_KEY);
    } else {
      store.setItem(SEARCH_PREFERENCES_STORAGE_KEY, JSON.stringify(document));
    }
  } catch {
    // Storage may be unavailable (private mode, quota); preferences stay in memory.
  }
}
