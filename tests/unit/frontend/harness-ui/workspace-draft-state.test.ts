import {
  WORKSPACE_DRAFT_ATTACHMENTS_PREFIX,
  WORKSPACE_DRAFT_LIMIT,
  WORKSPACE_DRAFT_STORAGE_PREFIX,
  clearConversationDrafts,
  clearDraft,
  clearDraftAttachmentsMark,
  clearWorkspaceDrafts,
  joinDrafts,
  loadDraft,
  loadStoredDraft,
  markDraftAttachmentsUnloaded,
  moveDraft,
  saveDraft,
  takeDraftAttachmentsUnloaded,
  workspaceDraftStorageKey,
} from "../../../../plugins/workspaces/src/ui/helpers/workspace-draft-state";
import type { WorkspaceDraftStorage } from "../../../../plugins/workspaces/src/ui/helpers/workspace-draft-state";
import { afterEach, describe, expect, it, vi } from "vitest";

function memoryStorage(): WorkspaceDraftStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

function countingStorage(overrides: Partial<WorkspaceDraftStorage> = {}) {
  const inner = memoryStorage();
  const writes: string[] = [];
  const storage: WorkspaceDraftStorage = {
    get length() {
      return inner.length;
    },
    key: (index) => inner.key(index),
    getItem: (key) => inner.getItem(key),
    setItem: (key, value) => {
      writes.push(key);
      inner.setItem(key, value);
    },
    removeItem: (key) => inner.removeItem(key),
    ...overrides,
  };
  return { storage, inner, writes };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("workspace unsent draft persistence", () => {
  it("stores one text per conversation and workspace, including the unstarted draft", () => {
    const storage = memoryStorage();
    saveDraft(storage, "ws-1", "session-a", "first draft");
    saveDraft(storage, "ws-1", "session-b", "second draft");
    saveDraft(storage, "ws-2", "session-a", "other workspace");
    saveDraft(storage, "ws-1", "", "unsent for the workspace");

    expect(workspaceDraftStorageKey("ws-1", "session-a")).toBe(
      `${WORKSPACE_DRAFT_STORAGE_PREFIX}ws-1:session-a`
    );
    expect(loadDraft(storage, "ws-1", "session-a")).toBe("first draft");
    expect(loadDraft(storage, "ws-1", "session-b")).toBe("second draft");
    expect(loadDraft(storage, "ws-2", "session-a")).toBe("other workspace");
    expect(loadDraft(storage, "ws-1", "")).toBe("unsent for the workspace");
    expect(loadDraft(storage, "ws-2", "")).toBe("");
    expect(loadDraft(storage, "ws-1", "unknown")).toBe("");
  });

  it("keeps a 200 KB draft whole", () => {
    const storage = memoryStorage();
    const large = "long draft ".repeat(20000);
    expect(large.length).toBeGreaterThan(200_000);
    saveDraft(storage, "ws-1", "session-a", large);
    expect(loadDraft(storage, "ws-1", "session-a")).toBe(large);
  });

  it("keeps a newer stored edit over an older pending one from another tab", () => {
    const storage = memoryStorage();
    saveDraft(storage, "ws-1", "session-a", "newer text", 2_000);
    saveDraft(storage, "ws-1", "session-a", "older text", 1_000);
    expect(loadDraft(storage, "ws-1", "session-a")).toBe("newer text");
    saveDraft(storage, "ws-1", "session-a", "newest text", 3_000);
    expect(loadDraft(storage, "ws-1", "session-a")).toBe("newest text");
  });

  it("removes the stored text when the draft is emptied or cleared", () => {
    const storage = memoryStorage();
    const key = workspaceDraftStorageKey("ws-1", "session-a");
    saveDraft(storage, "ws-1", "session-a", "keep me");
    expect(storage.values.has(key)).toBe(true);

    saveDraft(storage, "ws-1", "session-a", "");
    expect(storage.values.has(key)).toBe(false);

    saveDraft(storage, "ws-1", "session-a", "keep me");
    clearDraft(storage, "ws-1", "session-a");
    expect(storage.values.has(key)).toBe(false);
  });

  it("tolerates absent storage, malformed JSON and storage failures", () => {
    const storage = memoryStorage();
    expect(() => saveDraft(null, "ws-1", "session-a", "text")).not.toThrow();
    expect(loadDraft(undefined, "ws-1", "session-a")).toBe("");
    expect(() => clearDraft(null, "ws-1", "session-a")).not.toThrow();

    storage.setItem(workspaceDraftStorageKey("ws-1", "broken"), "{not json");
    expect(loadDraft(storage, "ws-1", "broken")).toBe("");
    storage.setItem(workspaceDraftStorageKey("ws-1", "object"), JSON.stringify({ text: 7 }));
    expect(loadDraft(storage, "ws-1", "object")).toBe("");
    storage.setItem(workspaceDraftStorageKey("ws-1", "legacy"), JSON.stringify("old plain string"));
    expect(loadDraft(storage, "ws-1", "legacy")).toBe("old plain string");

    const failing = countingStorage({
      setItem: () => {
        throw new Error("quota");
      },
      getItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    });
    expect(() => saveDraft(failing.storage, "ws-1", "session-a", "text")).not.toThrow();
    expect(loadDraft(failing.storage, "ws-1", "session-a")).toBe("");
    expect(() => clearDraft(failing.storage, "ws-1", "session-a")).not.toThrow();
  });

  it("keeps at most the limit of stored texts, dropping the oldest", () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    let now = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const total = WORKSPACE_DRAFT_LIMIT + 3;
    for (let index = 0; index < total; index += 1) {
      now += 1;
      saveDraft(storage, "ws-1", `session-${index}`, `draft ${index}`);
    }
    const stored = [...storage.values.keys()].filter((key) =>
      key.startsWith(WORKSPACE_DRAFT_STORAGE_PREFIX)
    );
    expect(stored).toHaveLength(WORKSPACE_DRAFT_LIMIT);
    expect(loadDraft(storage, "ws-1", "session-0")).toBe("");
    expect(loadDraft(storage, "ws-1", "session-1")).toBe("");
    expect(loadDraft(storage, "ws-1", "session-2")).toBe("");
    expect(loadDraft(storage, "ws-1", `session-${total - 1}`)).toBe(`draft ${total - 1}`);
  });

  it("moves a draft between scopes, as a worktree move or a workspace switch does", () => {
    const storage = memoryStorage();
    const from = workspaceDraftStorageKey("ws-1", "session-a");
    const to = workspaceDraftStorageKey("ws-2", "session-a");
    saveDraft(storage, "ws-1", "session-a", "moved text");
    markDraftAttachmentsUnloaded(storage, "ws-1", "session-a");

    moveDraft(storage, "ws-1", "session-a", "ws-2", "session-a");

    expect(storage.values.has(from)).toBe(false);
    expect(loadDraft(storage, "ws-2", "session-a")).toBe("moved text");
    expect(storage.values.has(`${WORKSPACE_DRAFT_ATTACHMENTS_PREFIX}ws-1:session-a`)).toBe(false);
    expect(takeDraftAttachmentsUnloaded(storage, "ws-2", "session-a")).toBe(true);
    expect(storage.values.has(to)).toBe(true);
  });

  it("forgets a conversation across its workspaces and attachment marks", () => {
    const storage = memoryStorage();
    saveDraft(storage, "ws-1", "session-a", "one");
    saveDraft(storage, "ws-2", "session-a", "two");
    saveDraft(storage, "ws-1", "session-b", "stays");
    markDraftAttachmentsUnloaded(storage, "ws-1", "session-a");

    clearConversationDrafts(storage, "session-a");

    expect(loadDraft(storage, "ws-1", "session-a")).toBe("");
    expect(loadDraft(storage, "ws-2", "session-a")).toBe("");
    expect(loadDraft(storage, "ws-1", "session-b")).toBe("stays");
    expect(storage.values.has(`${WORKSPACE_DRAFT_ATTACHMENTS_PREFIX}ws-1:session-a`)).toBe(false);
  });

  it("overwrites a malformed stored value instead of staying blocked", () => {
    const storage = memoryStorage();
    const key = workspaceDraftStorageKey("ws-1", "session-a");
    storage.setItem(key, "{broken json");
    saveDraft(storage, "ws-1", "session-a", "after broken", 100);
    expect(loadDraft(storage, "ws-1", "session-a")).toBe("after broken");

    storage.setItem(key, "not json at all");
    saveDraft(storage, "ws-1", "session-a", "after raw legacy", 200);
    expect(loadDraft(storage, "ws-1", "session-a")).toBe("after raw legacy");
    expect(loadStoredDraft(storage, "ws-1", "session-a")).toEqual({ text: "after raw legacy" });
  });

  it("keeps a command claim with the stored text and drops it when removed", () => {
    const storage = memoryStorage();
    saveDraft(storage, "ws-1", "session-a", "/goal ship it", 100, "/goal");
    expect(loadStoredDraft(storage, "ws-1", "session-a")).toEqual({
      text: "/goal ship it",
      command: "/goal",
    });
    saveDraft(storage, "ws-1", "session-a", "ship it", 200);
    expect(loadStoredDraft(storage, "ws-1", "session-a")).toEqual({ text: "ship it" });
  });

  it("removes every draft and attachment mark of one workspace and keeps the others", () => {
    const storage = memoryStorage();
    saveDraft(storage, "ws-1", "session-a", "one");
    saveDraft(storage, "ws-1", "", "workspace draft");
    markDraftAttachmentsUnloaded(storage, "ws-1", "session-a");
    saveDraft(storage, "ws-10", "session-a", "similar prefix");
    saveDraft(storage, "ws-2", "session-a", "other workspace");
    markDraftAttachmentsUnloaded(storage, "ws-2", "session-a");

    clearWorkspaceDrafts(storage, "ws-1");

    expect(loadDraft(storage, "ws-1", "session-a")).toBe("");
    expect(loadDraft(storage, "ws-1", "")).toBe("");
    expect(storage.values.has(`${WORKSPACE_DRAFT_ATTACHMENTS_PREFIX}ws-1:session-a`)).toBe(false);
    expect(loadDraft(storage, "ws-10", "session-a")).toBe("similar prefix");
    expect(loadDraft(storage, "ws-2", "session-a")).toBe("other workspace");
    expect(storage.values.has(`${WORKSPACE_DRAFT_ATTACHMENTS_PREFIX}ws-2:session-a`)).toBe(true);
    expect(() => clearWorkspaceDrafts(null, "ws-1")).not.toThrow();
  });

  it("records and consumes the lost-attachments mark once per conversation", () => {
    const storage = memoryStorage();
    expect(takeDraftAttachmentsUnloaded(storage, "ws-1", "session-a")).toBe(false);

    markDraftAttachmentsUnloaded(storage, "ws-1", "session-a");
    expect(storage.values.has(`${WORKSPACE_DRAFT_ATTACHMENTS_PREFIX}ws-1:session-a`)).toBe(true);
    expect(takeDraftAttachmentsUnloaded(storage, "ws-1", "session-a")).toBe(true);
    expect(takeDraftAttachmentsUnloaded(storage, "ws-1", "session-a")).toBe(false);

    markDraftAttachmentsUnloaded(storage, "ws-1", "session-a");
    clearDraftAttachmentsMark(storage, "ws-1", "session-a");
    expect(takeDraftAttachmentsUnloaded(storage, "ws-1", "session-a")).toBe(false);
  });
});

describe("joinDrafts", () => {
  const file = (name: string) => ({ id: name, name, mime: "text/plain", size: 1 });

  it("keeps both texts in order and every file, and writes the same text once", () => {
    const first = { text: "one", attachments: [file("a")] };
    const second = { text: "two", attachments: [file("b")] };
    expect(joinDrafts(first, second)).toEqual({ text: "one\n\ntwo", attachments: [file("a"), file("b")] });
    expect(joinDrafts({ text: "one\n\ntwo", attachments: [] }, second).text).toBe("one\n\ntwo");
    // A text that is only part of a word is another text.
    expect(joinDrafts({ text: "look", attachments: [] }, { text: "ok", attachments: [] }).text).toBe("look\n\nok");
  });

  it("keeps a command claim only while its text is alone", () => {
    const command = { text: "/goal ship", attachments: [], command: "/goal" };
    const empty = { text: "", attachments: [] };
    expect(joinDrafts(empty, command)).toEqual(command);
    expect(joinDrafts(command, empty)).toEqual(command);
    expect(joinDrafts({ text: "one", attachments: [] }, command)).toEqual({ text: "one\n\n/goal ship", attachments: [] });
  });
});
