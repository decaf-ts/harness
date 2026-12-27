/**
 * @module harness-workspaces/ui/helpers/workspace-draft-state
 * @description Pure localStorage persistence for the unsent composer text of each conversation.
 * @summary Stores one text per conversation under `dcf-harness-workspace-draft:<workspaceId>:<conversationId>`.
 * The workspace is part of the key, so the unstarted conversation of each workspace and an unsent `+` tab
 * never share a text. Attachments are browser-owned and are never stored; an unload that discards them
 * leaves a marker under `dcf-harness-workspace-draft-attachments:<workspaceId>:<conversationId>` so the next
 * open can say they were lost. At most {@link WORKSPACE_DRAFT_LIMIT} texts are kept, oldest dropped first.
 * Every helper tolerates missing storage, malformed JSON and storage failures without throwing.
 */
import type { WorkspaceComposerDraft } from "@decaf-ts/harness-chat/ui/shell";

/** Minimal storage surface needed by the draft helpers; `length`/`key` enable pruning and lookup. */
export interface WorkspaceDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}

/** Prefix of the per-conversation draft storage key. */
export const WORKSPACE_DRAFT_STORAGE_PREFIX = "dcf-harness-workspace-draft:";

/** Prefix of the per-conversation mark that an unload discarded browser-owned attachments. */
export const WORKSPACE_DRAFT_ATTACHMENTS_PREFIX =
  "dcf-harness-workspace-draft-attachments:";

/** Most unsent texts kept in storage; beyond this the oldest are removed first. */
export const WORKSPACE_DRAFT_LIMIT = 100;

/** One stored text, its optional command claim and the moment it was last written. */
interface StoredDraft {
  text: string;
  updatedAt: number;
  command?: string;
  /** Text of a sent message the server has not stored or refused yet. */
  pending?: string;
  /** Last durable sequence known before the send; only a newer user message proves it stored. */
  pendingAfter?: number;
}

/** The stored unsent text of one conversation and its optional command claim. */
export interface WorkspaceDraftContent {
  readonly text: string;
  readonly command?: string;
}

/** One attachment-loss mark, addressed like a draft. */
interface DraftScope {
  readonly workspaceId: string;
  readonly conversationId: string;
}

/**
 * @description Build the storage key of one conversation's unsent text
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {string} `dcf-harness-workspace-draft:<workspaceId>:<conversationId>`.
 */
export function workspaceDraftStorageKey(
  workspaceId: string,
  conversationId: string
): string {
  return `${WORKSPACE_DRAFT_STORAGE_PREFIX}${workspaceId}:${conversationId}`;
}

function attachmentsMarkKey(workspaceId: string, conversationId: string): string {
  return `${WORKSPACE_DRAFT_ATTACHMENTS_PREFIX}${workspaceId}:${conversationId}`;
}

function readDraftRecord(value: unknown): StoredDraft | null {
  if (typeof value === "string") return { text: value, updatedAt: 0 };
  if (!value || typeof value !== "object") return null;
  const text = (value as { text?: unknown }).text;
  if (typeof text !== "string") return null;
  const updatedAt = (value as { updatedAt?: unknown }).updatedAt;
  const command = (value as { command?: unknown }).command;
  const pending = (value as { pending?: unknown }).pending;
  const pendingAfter = (value as { pendingAfter?: unknown }).pendingAfter;
  return {
    text,
    updatedAt: typeof updatedAt === "number" ? updatedAt : 0,
    ...(typeof command === "string" && command !== "" ? { command } : {}),
    ...(typeof pending === "string" && pending !== "" ? { pending } : {}),
    ...(typeof pendingAfter === "number" ? { pendingAfter } : {}),
  };
}

function writeDraftRecord(
  storage: WorkspaceDraftStorage,
  workspaceId: string,
  conversationId: string,
  record: StoredDraft
): void {
  try {
    storage.setItem(
      workspaceDraftStorageKey(workspaceId, conversationId),
      JSON.stringify({
        text: record.text,
        updatedAt: record.updatedAt,
        ...(record.command ? { command: record.command } : {}),
        ...(record.pending ? { pending: record.pending } : {}),
        ...(typeof record.pendingAfter === "number" ? { pendingAfter: record.pendingAfter } : {}),
      })
    );
  } catch {
    // Storage full or unavailable: the draft stays in memory only.
  }
}

function readDraftAt(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): StoredDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(workspaceDraftStorageKey(workspaceId, conversationId));
    if (!raw) return null;
    return readDraftRecord(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * @description Read one conversation's unsent text and command claim
 * @summary Missing storage, an absent key, malformed JSON or a record without a string `text` yield
 * an empty text. A legacy plain-string value is read as text without a command.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {WorkspaceDraftContent} the stored text and, when present, its command token.
 */
export function loadStoredDraft(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): WorkspaceDraftContent {
  if (!storage) return { text: "" };
  try {
    const raw = storage.getItem(workspaceDraftStorageKey(workspaceId, conversationId));
    if (!raw) return { text: "" };
    const record = readDraftRecord(JSON.parse(raw) as unknown);
    if (!record) return { text: "" };
    return { text: record.text, ...(record.command ? { command: record.command } : {}) };
  } catch {
    return { text: "" };
  }
}

/**
 * @description Read one conversation's unsent text
 * @summary Missing storage, an absent key, malformed JSON or a record without a string `text` yield `""`.
 * A legacy plain-string value is read as text.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {string} the stored text, or `""`.
 */
export function loadDraft(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): string {
  return loadStoredDraft(storage, workspaceId, conversationId).text;
}

/** Keys under one prefix, when the storage can enumerate its keys. */
function keysUnder(storage: WorkspaceDraftStorage, prefix: string): string[] {
  if (typeof storage.length !== "number" || typeof storage.key !== "function") {
    return [];
  }
  const keys: string[] = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && key.startsWith(prefix)) keys.push(key);
    }
  } catch {
    return [];
  }
  return keys;
}

function scopeOf(key: string, prefix: string): DraftScope | null {
  const rest = key.slice(prefix.length);
  const separator = rest.lastIndexOf(":");
  if (separator < 0) return null;
  return {
    workspaceId: rest.slice(0, separator),
    conversationId: rest.slice(separator + 1),
  };
}

/** Drops the oldest stored texts above the limit; ties keep the order storage lists the keys in. */
function pruneStoredDrafts(storage: WorkspaceDraftStorage, limit: number): void {
  const keys = keysUnder(storage, WORKSPACE_DRAFT_STORAGE_PREFIX);
  if (keys.length <= limit) return;
  const records: { key: string; updatedAt: number }[] = [];
  for (const key of keys) {
    let updatedAt = 0;
    try {
      const raw = storage.getItem(key);
      if (raw) {
        const record = readDraftRecord(JSON.parse(raw) as unknown);
        updatedAt = record?.updatedAt ?? 0;
      }
    } catch {
      // An unreadable record counts as the oldest.
    }
    records.push({ key, updatedAt });
  }
  records.sort((left, right) => left.updatedAt - right.updatedAt);
  for (const { key } of records.slice(0, records.length - limit)) {
    try {
      storage.removeItem(key);
    } catch {
      // Storage unavailable or refused: nothing more to do.
    }
  }
}

/**
 * @description Persist one conversation's unsent text and optional command claim
 * @summary An empty text removes the key instead of storing an empty record. A stored record with a
 * later `updatedAt` (an edit made in another tab) is kept, so an older tab does not erase newer text;
 * a malformed existing value is treated as no record and overwritten. Storage failures (quota, private
 * mode, broken storage) are ignored; the composer keeps working as before.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @param {string} text - unsent text; `""` clears the stored value.
 * @param {number} [updatedAt] - moment of the edit; defaults to now.
 * @param {string} [command] - command claim token kept with the text, absent for plain text.
 * @return {void}
 */
export function saveDraft(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string,
  text: string,
  updatedAt: number = Date.now(),
  command?: string
): void {
  if (!storage) return;
  if (!text) {
    clearDraft(storage, workspaceId, conversationId);
    return;
  }
  const key = workspaceDraftStorageKey(workspaceId, conversationId);
  try {
    let existing: string | null = null;
    try {
      existing = storage.getItem(key);
    } catch {
      existing = null;
    }
    let pending: string | undefined;
    let pendingAfter: number | undefined;
    if (existing !== null) {
      let record: StoredDraft | null = null;
      try {
        record = readDraftRecord(JSON.parse(existing) as unknown);
      } catch {
        record = null;
      }
      if (record && record.updatedAt > updatedAt) return;
      pending = record?.pending;
      pendingAfter = record?.pendingAfter;
    }
    storage.setItem(
      key,
      JSON.stringify({
        text,
        updatedAt,
        ...(command ? { command } : {}),
        ...(pending ? { pending } : {}),
        ...(typeof pendingAfter === "number" ? { pendingAfter } : {}),
      })
    );
  } catch {
    // Storage full or unavailable: the draft stays in memory only.
    return;
  }
  pruneStoredDrafts(storage, WORKSPACE_DRAFT_LIMIT);
}

/**
 * @description Remove one conversation's stored unsent text
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {void}
 */
export function clearDraft(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): void {
  if (!storage) return;
  try {
    storage.removeItem(workspaceDraftStorageKey(workspaceId, conversationId));
  } catch {
    // Storage unavailable (private mode, quota); clearing is best effort.
  }
}

/**
 * @description Remove every stored trace of one conversation across workspaces
 * @summary Used when a conversation is deleted or archived: its stored texts and any attachment-loss mark
 * go away. When storage cannot enumerate keys, nothing is removed.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} conversationId - conversation being forgotten.
 * @return {void}
 */
export function clearConversationDrafts(
  storage: WorkspaceDraftStorage | null | undefined,
  conversationId: string
): void {
  if (!storage || !conversationId) return;
  const keys = [
    ...keysUnder(storage, WORKSPACE_DRAFT_STORAGE_PREFIX),
    ...keysUnder(storage, WORKSPACE_DRAFT_ATTACHMENTS_PREFIX),
  ];
  for (const key of keys) {
    const prefix = key.startsWith(WORKSPACE_DRAFT_ATTACHMENTS_PREFIX)
      ? WORKSPACE_DRAFT_ATTACHMENTS_PREFIX
      : WORKSPACE_DRAFT_STORAGE_PREFIX;
    const scope = scopeOf(key, prefix);
    if (scope?.conversationId !== conversationId) continue;
    try {
      storage.removeItem(key);
    } catch {
      // Storage unavailable; forgetting is best effort.
    }
  }
}

/**
 * @description Remove every stored draft and attachment mark of one workspace
 * @summary Used when a workspace is deleted: all texts and marks whose scope belongs to that
 * workspace go away; other workspaces and conversations stay. When storage cannot enumerate keys,
 * nothing is removed.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace being deleted.
 * @return {void}
 */
export function clearWorkspaceDrafts(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string
): void {
  if (!storage || !workspaceId) return;
  const keys = [
    ...keysUnder(storage, WORKSPACE_DRAFT_STORAGE_PREFIX),
    ...keysUnder(storage, WORKSPACE_DRAFT_ATTACHMENTS_PREFIX),
  ];
  for (const key of keys) {
    const prefix = key.startsWith(WORKSPACE_DRAFT_ATTACHMENTS_PREFIX)
      ? WORKSPACE_DRAFT_ATTACHMENTS_PREFIX
      : WORKSPACE_DRAFT_STORAGE_PREFIX;
    const scope = scopeOf(key, prefix);
    if (scope?.workspaceId !== workspaceId) continue;
    try {
      storage.removeItem(key);
    } catch {
      // Storage unavailable; forgetting is best effort.
    }
  }
}

/**
 * @description Move one conversation's stored text to another workspace/conversation scope
 * @summary Used when the conversation itself moves, as when the first message isolates it into a worktree.
 * The attachment-loss mark, if any, moves with it. Nothing happens when the source has no stored text.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} fromWorkspaceId - workspace the draft was stored under.
 * @param {string} fromConversationId - conversation id the draft was stored under.
 * @param {string} toWorkspaceId - workspace the draft moves to.
 * @param {string} toConversationId - conversation id the draft moves to.
 * @return {void}
 */
export function moveDraft(
  storage: WorkspaceDraftStorage | null | undefined,
  fromWorkspaceId: string,
  fromConversationId: string,
  toWorkspaceId: string,
  toConversationId: string
): void {
  if (!storage) return;
  if (
    fromWorkspaceId === toWorkspaceId &&
    fromConversationId === toConversationId
  ) {
    return;
  }
  const from = workspaceDraftStorageKey(fromWorkspaceId, fromConversationId);
  const to = workspaceDraftStorageKey(toWorkspaceId, toConversationId);
  try {
    const raw = storage.getItem(from);
    if (raw !== null) {
      storage.setItem(to, raw);
      storage.removeItem(from);
    }
  } catch {
    // Storage unavailable or full: the move is best effort.
  }
  const fromMark = attachmentsMarkKey(fromWorkspaceId, fromConversationId);
  const toMark = attachmentsMarkKey(toWorkspaceId, toConversationId);
  try {
    if (storage.getItem(fromMark) !== null) {
      storage.setItem(toMark, "1");
      storage.removeItem(fromMark);
    }
  } catch {
    // Storage unavailable: the mark stays where it was.
  }
}

/**
 * @description Mark that an unload discarded the draft attachments of one conversation
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {void}
 */
export function markDraftAttachmentsUnloaded(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): void {
  if (!storage) return;
  try {
    storage.setItem(attachmentsMarkKey(workspaceId, conversationId), "1");
  } catch {
    // Storage unavailable: a reload cannot report the loss, the composer still works.
  }
}

/**
 * @description Consume the lost-attachments mark of one conversation
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {boolean} `true` when the mark was present; the mark is removed either way.
 */
export function takeDraftAttachmentsUnloaded(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): boolean {
  if (!storage) return false;
  const key = attachmentsMarkKey(workspaceId, conversationId);
  let marked: boolean;
  try {
    marked = storage.getItem(key) !== null;
  } catch {
    return false;
  }
  try {
    storage.removeItem(key);
  } catch {
    // The mark could not be removed; still report the loss once.
  }
  return marked;
}

/**
 * @description Remove the lost-attachments mark without reporting it
 * @summary Used when a back-forward cache restore keeps the draft attachments, making the mark stale.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {void}
 */
export function clearDraftAttachmentsMark(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): void {
  if (!storage) return;
  try {
    storage.removeItem(attachmentsMarkKey(workspaceId, conversationId));
  } catch {
    // Storage unavailable; the mark stays but is harmless.
  }
}

/**
 * @description Marks the stored draft as having a sent message the server has not answered yet
 * @summary The stored text stays so a reload keeps the message when the server refuses or never stores
 * it. A missing record is created from the sent message.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @param {string} message - text sent for this draft.
 * @param {number} [after] - last durable sequence known before the send, or `-1` when none.
 * @return {void}
 */
export function markDraftPendingSent(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string,
  message: string,
  after = -1
): void {
  if (!storage || !message) return;
  const record = readDraftAt(storage, workspaceId, conversationId);
  const next: StoredDraft = record?.text
    ? { ...record, pending: message, pendingAfter: after }
    : { text: message, updatedAt: Date.now(), pending: message, pendingAfter: after };
  writeDraftRecord(storage, workspaceId, conversationId, next);
}

/**
 * @description Reads the sent message still waiting for a server answer
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {string | null} the pending message, or `null` when the draft has none.
 */
export function pendingDraftMessage(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): string | null {
  return readDraftAt(storage, workspaceId, conversationId)?.pending ?? null;
}

/**
 * @description Sequence known before the pending send was marked
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {number} the last durable sequence before the send, or `-1` when none was kept.
 */
export function pendingDraftSentAfter(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): number {
  return readDraftAt(storage, workspaceId, conversationId)?.pendingAfter ?? -1;
}

/**
 * @description Removes the pending-send mark without touching the stored text
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @return {void}
 */
export function clearDraftPendingSent(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string
): void {
  if (!storage) return;
  const record = readDraftAt(storage, workspaceId, conversationId);
  if (!record?.pending) return;
  writeDraftRecord(storage, workspaceId, conversationId, {
    text: record.text,
    updatedAt: record.updatedAt,
    ...(record.command ? { command: record.command } : {}),
  });
}

/**
 * @description Removes the pending-send mark and, when accepted, the stored draft it describes
 * @summary On acceptance, a draft equal to the sent message (or its raw text before appended
 * references) goes away; a later text stays. A refused or unstored message keeps its draft for the
 * next page load.
 * @param {WorkspaceDraftStorage | null | undefined} storage - localStorage-like store.
 * @param {string} workspaceId - workspace the conversation belongs to.
 * @param {string} conversationId - conversation id, or `""` for the workspace's unstarted draft.
 * @param {boolean} accepted - whether the server stored the message.
 * @return {boolean} `true` when the stored draft was removed.
 */
export function settleDraftPendingSent(
  storage: WorkspaceDraftStorage | null | undefined,
  workspaceId: string,
  conversationId: string,
  accepted: boolean
): boolean {
  if (!storage) return false;
  const record = readDraftAt(storage, workspaceId, conversationId);
  if (!record?.pending) return false;
  const pending = record.pending.trim();
  const draft = record.text.trim();
  if (
    accepted &&
    draft &&
    (pending === draft || pending.startsWith(draft))
  ) {
    clearDraft(storage, workspaceId, conversationId);
    return true;
  }
  if (!accepted && draft && !record.text.includes(record.pending)) {
    writeDraftRecord(storage, workspaceId, conversationId, {
      text: `${record.pending}\n\n${record.text}`,
      updatedAt: Date.now(),
      ...(record.command ? { command: record.command } : {}),
    });
    return false;
  }
  clearDraftPendingSent(storage, workspaceId, conversationId);
  return false;
}

/**
 * @description Join two unsent drafts so that neither text is lost
 * @summary The second text goes after the first, with an empty line between them; a text that is
 * already there is not written twice. A command claim stays only when its text is alone.
 * @param {WorkspaceComposerDraft} first - what comes first, for example what already waits.
 * @param {WorkspaceComposerDraft} second - what is added.
 * @return {WorkspaceComposerDraft} both texts and all the attachments.
 * @function joinDrafts
 * @category Workspaces
 */
export function joinDrafts(first: WorkspaceComposerDraft, second: WorkspaceComposerDraft): WorkspaceComposerDraft {
  const known = !second.text.trim() || `\n\n${first.text}\n\n`.includes(`\n\n${second.text}\n\n`);
  const text = known ? first.text : first.text.trim() ? `${first.text}\n\n${second.text}` : second.text;
  const command = text === first.text ? first.command : text === second.text ? second.command : undefined;
  return { text, attachments: [...first.attachments, ...second.attachments], ...(command ? { command } : {}) };
}
