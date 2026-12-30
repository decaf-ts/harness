import {
  WORKSPACE_QUEUE_STORAGE_PREFIX,
  clearQueue,
  loadQueue,
  queuedAttachmentUsable,
  saveQueue,
  workspaceQueueStorageKey,
} from "../../../../plugins/workspaces/src/ui/helpers/workspace-queue-state";
import type { WorkspaceQueuedMessage, WorkspaceQueueStorage } from "../../../../plugins/workspaces/src/ui/helpers/workspace-queue-state";
import { describe, it, expect } from "vitest";

function memoryStorage(): WorkspaceQueueStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

const message = (
  id: string,
  text: string,
  attachments: WorkspaceQueuedMessage["attachments"] = []
): WorkspaceQueuedMessage => ({ id, text, attachments });

describe("workspace queued message persistence", () => {
  it("queues messages under the session-scoped storage key", () => {
    const storage = memoryStorage();
    const queued = [
      message("q-1", "second prompt", [
        {
          id: "a-1",
          name: "notes.txt",
          mime: "text/plain",
          size: 12,
        } as WorkspaceQueuedMessage["attachments"][number],
      ]),
      message("q-2", "third prompt"),
    ];

    saveQueue(storage, "session-a", queued);

    const key = workspaceQueueStorageKey("session-a");
    expect(key).toBe(`${WORKSPACE_QUEUE_STORAGE_PREFIX}session-a`);
    expect(storage.getItem(key)).toBe(JSON.stringify(queued));
    expect(loadQueue(storage, "session-a")).toEqual(queued);
  });

  it("restores queued messages per session and ignores malformed storage", () => {
    const storage = memoryStorage();
    saveQueue(storage, "session-a", [message("q-1", "first")]);
    saveQueue(storage, "session-b", [message("q-2", "other")]);

    expect(loadQueue(storage, "session-a")).toEqual([message("q-1", "first")]);
    expect(loadQueue(storage, "session-b")).toEqual([message("q-2", "other")]);
    expect(loadQueue(storage, "session-c")).toEqual([]);

    storage.setItem(workspaceQueueStorageKey("broken"), "{not json");
    expect(loadQueue(storage, "broken")).toEqual([]);
    storage.setItem(workspaceQueueStorageKey("object"), JSON.stringify({ id: "x" }));
    expect(loadQueue(storage, "object")).toEqual([]);
    storage.setItem(
      workspaceQueueStorageKey("mixed"),
      JSON.stringify([{ id: "ok", text: "kept" }, { id: 1, text: "dropped" }])
    );
    expect(loadQueue(storage, "mixed")).toEqual([message("ok", "kept")]);
    expect(loadQueue(null, "session-a")).toEqual([]);
  });

  it("persists attachment references without browser bytes and marks old lost entries unusable", () => {
    const storage = memoryStorage();
    const file = new File(["hello"], "note.txt", { type: "text/plain" });
    saveQueue(storage, "session-a", [
      message("q-1", "with file", [
        {
          id: "attachment:1",
          name: "note.txt",
          mime: "text/plain",
          size: 5,
          attachmentId: "att-1",
          file,
        },
      ]),
    ]);
    const raw = storage.getItem(workspaceQueueStorageKey("session-a"))!;
    expect(raw).not.toContain('"file"');
    const restored = loadQueue(storage, "session-a");
    expect(restored[0].attachments[0].attachmentId).toBe("att-1");
    expect(queuedAttachmentUsable(restored[0].attachments[0])).toBe(true);

    storage.setItem(
      workspaceQueueStorageKey("legacy"),
      JSON.stringify([
        {
          id: "q-old",
          text: "old",
          attachments: [
            { id: "attachment:1", name: "old.png", mime: "image/png", size: 5, file: {} },
          ],
        },
      ])
    );
    const legacy = loadQueue(storage, "legacy");
    expect(legacy[0].attachments).toHaveLength(1);
    expect(queuedAttachmentUsable(legacy[0].attachments[0])).toBe(false);
  });

  it("removes the stored queue when drained or cleared", () => {
    const storage = memoryStorage();
    saveQueue(storage, "session-a", [message("q-1", "first")]);
    const key = workspaceQueueStorageKey("session-a");
    expect(storage.values.has(key)).toBe(true);

    saveQueue(storage, "session-a", []);
    expect(storage.values.has(key)).toBe(false);

    saveQueue(storage, "session-a", [message("q-2", "second")]);
    clearQueue(storage, "session-a");
    expect(storage.values.has(key)).toBe(false);
    expect(loadQueue(storage, "session-a")).toEqual([]);
    expect(() => clearQueue(undefined, "session-a")).not.toThrow();
    expect(() => saveQueue(null, "session-a", [message("q-3", "x")])).not.toThrow();
  });
});
