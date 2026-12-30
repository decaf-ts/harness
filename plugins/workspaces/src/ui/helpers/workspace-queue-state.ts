/**
 * @module harness-workspaces/ui/helpers/workspace-queue-state
 * @description Pure localStorage persistence for queued workspace composer messages.
 * @summary Stores one JSON array of `{ id, text, attachments }` per session under
 * `dcf-harness-workspace-queue:<sessionId>`. Every helper tolerates missing storage,
 * malformed JSON and storage failures without throwing.
 */
import type {
  AgentChatModelSelection,
  AgentChatStagedAttachment,
} from "@decaf-ts/harness-chat/shared";

/** Minimal storage surface needed by the queue helpers. */
export interface WorkspaceQueueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Prefix of the per-session queued-message storage key. */
export const WORKSPACE_QUEUE_STORAGE_PREFIX = "dcf-harness-workspace-queue:";

/** One user message queued while a turn is running. */
export interface WorkspaceQueuedMessage {
  id: string;
  text: string;
  attachments: AgentChatStagedAttachment[];
  /** Model choice made when the message was queued. */
  modelSelection?: AgentChatModelSelection;
}

/**
 * @description Whether a queued attachment can still be sent
 * @summary True only when it already carries a server `attachmentId` or keeps
 * real bytes in the browser (`File`/`Blob`). A restored old entry whose `File`
 * was serialized to `{}` is not usable and must not block the queue.
 * @param {AgentChatStagedAttachment} attachment - queued attachment entry.
 * @return {boolean} true when the attachment can be sent.
 * @function queuedAttachmentUsable
 * @category Workspaces
 */
export function queuedAttachmentUsable(
  attachment: AgentChatStagedAttachment
): boolean {
  if (!attachment || typeof attachment !== "object") return false;
  if (
    typeof attachment.attachmentId === "string" &&
    attachment.attachmentId.trim().length > 0
  ) {
    return true;
  }
  const file = (attachment as { file?: unknown }).file;
  if (!file || typeof file !== "object") return false;
  const candidate = file as { size?: unknown; arrayBuffer?: unknown };
  return (
    typeof candidate.arrayBuffer === "function" &&
    typeof candidate.size === "number"
  );
}

function storedAttachmentOf(value: unknown): AgentChatStagedAttachment | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = typeof record["id"] === "string" ? record["id"] : "";
  if (id.length === 0) return null;
  return {
    id,
    name: typeof record["name"] === "string" ? record["name"] : "attachment",
    mime:
      typeof record["mime"] === "string"
        ? record["mime"]
        : "application/octet-stream",
    size: typeof record["size"] === "number" ? record["size"] : 0,
    ...(typeof record["attachmentId"] === "string" &&
    record["attachmentId"].length > 0
      ? { attachmentId: record["attachmentId"] }
      : {}),
    ...(typeof record["url"] === "string" ? { url: record["url"] } : {}),
    ...(typeof record["textPreview"] === "string"
      ? { textPreview: record["textPreview"] }
      : {}),
  };
}

function persistedAttachmentOf(
  attachment: AgentChatStagedAttachment
): AgentChatStagedAttachment {
  return {
    id: attachment.id,
    name: attachment.name,
    mime: attachment.mime,
    size: attachment.size,
    ...(attachment.attachmentId ? { attachmentId: attachment.attachmentId } : {}),
    ...(attachment.url ? { url: attachment.url } : {}),
    ...(attachment.textPreview ? { textPreview: attachment.textPreview } : {}),
  };
}

/**
 * @description Build the storage key of one session's queued messages
 * @param {string} sessionId - durable or pre-assigned session id.
 * @return {string} `dcf-harness-workspace-queue:<sessionId>`.
 */
export function workspaceQueueStorageKey(sessionId: string): string {
  return `${WORKSPACE_QUEUE_STORAGE_PREFIX}${sessionId}`;
}

/**
 * @description Load the queued messages of one session
 * @summary Missing storage, an absent key, malformed JSON or entries without a
 * string `id` and `text` yield an empty list; attachments fall back to `[]`.
 * @param {WorkspaceQueueStorage | null | undefined} storage - localStorage-like store.
 * @param {string} sessionId - session whose queue is read.
 * @return {WorkspaceQueuedMessage[]} the queued messages in stored order.
 */
export function loadQueue(
  storage: WorkspaceQueueStorage | null | undefined,
  sessionId: string
): WorkspaceQueuedMessage[] {
  if (!storage || !sessionId) return [];
  try {
    const raw = storage.getItem(workspaceQueueStorageKey(sessionId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (
          entry
        ): entry is {
          id: string;
          text: string;
          attachments?: unknown;
          modelSelection?: unknown;
        } =>
          !!entry &&
          typeof entry === "object" &&
          typeof (entry as { id?: unknown }).id === "string" &&
          typeof (entry as { text?: unknown }).text === "string"
      )
      .map((entry) => ({
        id: entry.id,
        text: entry.text,
        attachments: Array.isArray(entry.attachments)
          ? (entry.attachments
              .map(storedAttachmentOf)
              .filter((item): item is AgentChatStagedAttachment => item !== null))
          : [],
        ...(entry.modelSelection && typeof entry.modelSelection === "object"
          ? { modelSelection: entry.modelSelection as AgentChatModelSelection }
          : {}),
      }));
  } catch {
    return [];
  }
}

/**
 * @description Persist the queued messages of one session
 * @summary Writes the `[{ id, text, attachments }]` JSON array; an empty list
 * removes the session's key instead. Storage failures are ignored.
 * @param {WorkspaceQueueStorage | null | undefined} storage - localStorage-like store.
 * @param {string} sessionId - session whose queue is written.
 * @param {readonly WorkspaceQueuedMessage[]} messages - queued messages to persist.
 * @return {void}
 */
export function saveQueue(
  storage: WorkspaceQueueStorage | null | undefined,
  sessionId: string,
  messages: readonly WorkspaceQueuedMessage[]
): void {
  if (!storage || !sessionId) return;
  if (!messages.length) {
    clearQueue(storage, sessionId);
    return;
  }
  try {
    storage.setItem(
      workspaceQueueStorageKey(sessionId),
      JSON.stringify(
        messages.map((entry) => ({
          id: entry.id,
          text: entry.text,
          attachments: Array.isArray(entry.attachments)
            ? entry.attachments.map(persistedAttachmentOf)
            : [],
          ...(entry.modelSelection
            ? { modelSelection: entry.modelSelection }
            : {}),
        }))
      )
    );
  } catch {
    // Storage may be unavailable (private mode, quota); the queue stays in memory.
  }
}

/**
 * @description Remove the stored queue of one session
 * @param {WorkspaceQueueStorage | null | undefined} storage - localStorage-like store.
 * @param {string} sessionId - session whose queue key is removed.
 * @return {void}
 */
export function clearQueue(
  storage: WorkspaceQueueStorage | null | undefined,
  sessionId: string
): void {
  if (!storage || !sessionId) return;
  try {
    storage.removeItem(workspaceQueueStorageKey(sessionId));
  } catch {
    // Storage may be unavailable (private mode, quota); clearing is best effort.
  }
}
