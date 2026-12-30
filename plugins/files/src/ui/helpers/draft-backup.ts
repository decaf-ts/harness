/**
 * @module harness-files/ui/helpers/draft-backup
 * @description Unsaved editor text kept in browser storage.
 * @summary At most 8 drafts, 200000
 * characters each and 600000 in total, the oldest removed first. A draft keeps
 * the version it was typed over, so the offer can say the file changed since.
 */

/** Storage key prefix (door 9). */
export const DRAFT_PREFIX = "dcf-harness-workspace-files-draft:";
/** Most drafts kept. */
export const DRAFT_MAX_COUNT = 8;
/** Longest text of one draft. */
export const DRAFT_MAX_CHARS = 200_000;
/** Longest text of all drafts together. */
export const DRAFT_MAX_TOTAL_CHARS = 600_000;

/** One stored draft. */
export interface FileDraft {
  readonly text: string;
  readonly savedAt: number;
  readonly version: string;
}

/**
 * @description Read the draft of one file
 * @param {string} key - `<workspace root>::<path>`.
 * @returns {FileDraft | null} the draft, or `null`.
 */
export function readDraft(key: string): FileDraft | null {
  try {
    const value = JSON.parse(localStorage.getItem(DRAFT_PREFIX + key) ?? "null") as
      | Partial<FileDraft>
      | null;
    return value && typeof value.text === "string" && typeof value.savedAt === "number"
      ? { text: value.text, savedAt: value.savedAt, version: String(value.version ?? "") }
      : null;
  } catch {
    return null;
  }
}

/**
 * @description Remove the draft of one file
 * @param {string} key - `<workspace root>::<path>`.
 * @returns {void}
 */
export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    // Storage is optional.
  }
}

/**
 * @description Keep the unsaved text of one file
 * @summary A text over {@link DRAFT_MAX_CHARS} removes the draft instead.
 * @param {string} key - `<workspace root>::<path>`.
 * @param {string} text - editor text.
 * @param {string} version - version the text was typed over.
 * @returns {void}
 */
export function writeDraft(key: string, text: string, version: string): void {
  if (text.length > DRAFT_MAX_CHARS) {
    clearDraft(key);
    return;
  }
  try {
    localStorage.setItem(
      DRAFT_PREFIX + key,
      JSON.stringify({ text, savedAt: Date.now(), version } satisfies FileDraft)
    );
    const kept = Object.keys(localStorage)
      .filter((name) => name.startsWith(DRAFT_PREFIX))
      .map((name) => ({ name, draft: readDraft(name.slice(DRAFT_PREFIX.length)) }))
      .sort((a, b) => (a.draft?.savedAt ?? 0) - (b.draft?.savedAt ?? 0));
    let total = kept.reduce((sum, item) => sum + (item.draft?.text.length ?? 0), 0);
    while (kept.length > DRAFT_MAX_COUNT || total > DRAFT_MAX_TOTAL_CHARS) {
      const oldest = kept.shift()!;
      total -= oldest.draft?.text.length ?? 0;
      localStorage.removeItem(oldest.name);
    }
  } catch {
    // Storage full or blocked: there is then no draft.
  }
}

/**
 * @description Renames or removes the drafts of some files
 * @param {(key: string) => boolean} matches - which drafts.
 * @param {(key: string) => string | null} rename - new key of each, or `null` to remove it.
 * @returns {void}
 */
export function moveDrafts(
  matches: (key: string) => boolean,
  rename: (key: string) => string | null
): void {
  try {
    const keys = Object.keys(localStorage)
      .filter((name) => name.startsWith(DRAFT_PREFIX))
      .map((name) => name.slice(DRAFT_PREFIX.length))
      .filter(matches);
    for (const key of keys) {
      const draft = readDraft(key);
      const next = rename(key);
      clearDraft(key);
      if (draft && next !== null) writeDraft(next, draft.text, draft.version);
    }
  } catch {
    // Storage is optional.
  }
}
