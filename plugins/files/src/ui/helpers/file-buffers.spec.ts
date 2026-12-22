/**
 * @module harness-files/ui/helpers/file-buffers.spec
 * @description Coverage of the unsaved text kept outside the editor.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dropFileBuffer,
  fileBuffer,
  hasUnsavedText,
  isFileUnsaved,
  keepFileBuffer,
  moveFileText,
} from "./file-buffers";

describe("file buffers", () => {
  afterEach(() => {
    moveFileText("/r::d", null);
    moveFileText("/r::e", null);
    vi.restoreAllMocks();
  });

  it("keeps unsaved text by file and folder, warning before the page goes only while some is unsaved", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    keepFileBuffer("/r::d/a.ts", { text: "two", saved: "one", version: "v1", state: { doc: "two" } });
    expect(isFileUnsaved("/r::d/a.ts")).toBe(true);
    expect(hasUnsavedText("/r::d")).toBe(true);
    expect(hasUnsavedText("/r::other")).toBe(false);
    expect(add).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    keepFileBuffer("/r::d/a.ts", { text: "one", saved: "one", version: "v2" });
    expect(fileBuffer("/r::d/a.ts")?.state).toEqual({ doc: "two" });
    expect(isFileUnsaved("/r::d/a.ts")).toBe(false);
    expect(remove).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    dropFileBuffer("/r::d/a.ts");
    expect(fileBuffer("/r::d/a.ts")).toBeUndefined();
  });

  it("takes the text of a renamed folder along and forgets a deleted one", () => {
    keepFileBuffer("/r::d/a.ts", { text: "two", saved: "one", version: "v1" });
    moveFileText("/r::d", "/r::e");
    expect(fileBuffer("/r::d/a.ts")).toBeUndefined();
    expect(fileBuffer("/r::e/a.ts")?.text).toBe("two");
    moveFileText("/r::e", null);
    expect(hasUnsavedText("/r::e")).toBe(false);
  });
});
