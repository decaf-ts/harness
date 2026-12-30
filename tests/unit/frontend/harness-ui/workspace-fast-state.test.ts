import {
  WORKSPACE_FAST_MODE_STORAGE_PREFIX,
  clearFastMode,
  hasFastModeChoice,
  loadFastMode,
  loadFastModeChoice,
  moveFastMode,
  saveFastMode,
  workspaceFastModeStorageKey,
} from "../../../../plugins/workspaces/src/ui/helpers/workspace-fast-state";
import type { WorkspaceFastModeStorage } from "../../../../plugins/workspaces/src/ui/helpers/workspace-fast-state";
import { describe, expect, it } from "vitest";

function memoryStorage(): WorkspaceFastModeStorage & { values: Map<string, string> } {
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

describe("workspace Fast mode persistence", () => {
  it("stores the choice under the conversation-scoped key", () => {
    const storage = memoryStorage();
    saveFastMode(storage, "session-a", true);
    expect(workspaceFastModeStorageKey("session-a")).toBe(`${WORKSPACE_FAST_MODE_STORAGE_PREFIX}session-a`);
    expect(loadFastMode(storage, "session-a")).toBe(true);
    expect(loadFastMode(storage, "session-b")).toBe(false);

    saveFastMode(storage, "session-a", false);
    expect(storage.values.get(workspaceFastModeStorageKey("session-a"))).toBe("standard");
    expect(hasFastModeChoice(storage, "session-a")).toBe(true);
    expect(loadFastModeChoice(storage, "session-a")).toBe(false);
    expect(loadFastMode(storage, "session-a")).toBe(false);

    clearFastMode(storage, "session-a");
    expect(storage.values.has(workspaceFastModeStorageKey("session-a"))).toBe(false);
    expect(hasFastModeChoice(storage, "session-a")).toBe(false);
    expect(loadFastModeChoice(storage, "session-a")).toBeUndefined();
  });

  it("tolerates missing, throwing and broken storage", () => {
    expect(loadFastMode(null, "session-a")).toBe(false);
    expect(() => saveFastMode(null, "session-a", true)).not.toThrow();
    expect(() => clearFastMode(undefined, "session-a")).not.toThrow();
    const storage = memoryStorage();
    storage.setItem(workspaceFastModeStorageKey("session-a"), "standard");
    expect(loadFastMode(storage, "session-a")).toBe(false);
    const throwing: WorkspaceFastModeStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadFastMode(throwing, "session-a")).toBe(false);
    expect(() => saveFastMode(throwing, "session-a", true)).not.toThrow();
    expect(() => clearFastMode(throwing, "session-a")).not.toThrow();
  });

  it("moves a fast choice from a draft to its adopted conversation only", () => {
    const storage = memoryStorage();
    saveFastMode(storage, "draft", true);
    moveFastMode(storage, "draft", "session");
    expect(loadFastMode(storage, "draft")).toBe(false);
    expect(loadFastMode(storage, "session")).toBe(true);
    expect(loadFastMode(storage, "other")).toBe(false);
  });

  it("moves an explicit standard choice and leaves no-choice targets unset", () => {
    const storage = memoryStorage();
    saveFastMode(storage, "draft", false);
    moveFastMode(storage, "draft", "session");
    expect(hasFastModeChoice(storage, "draft")).toBe(false);
    expect(loadFastModeChoice(storage, "session")).toBe(false);
    expect(hasFastModeChoice(storage, "session")).toBe(true);

    moveFastMode(storage, "empty-draft", "empty-session");
    expect(hasFastModeChoice(storage, "empty-session")).toBe(false);
  });
});
