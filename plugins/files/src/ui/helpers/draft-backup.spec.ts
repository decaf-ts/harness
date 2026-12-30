import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDraft, readDraft, writeDraft } from "./draft-backup";

describe("draft backup", () => {
  beforeEach(() => localStorage.clear());

  it("C65 drafts are limited to 8, 200000 and 600000 characters, oldest first", () => {
    let now = 0;
    vi.spyOn(Date, "now").mockImplementation(() => ++now);
    for (let index = 0; index < 9; index += 1) writeDraft(`r::${index}`, "x", "v");
    expect(readDraft("r::0")).toBeNull();
    expect(readDraft("r::8")).toMatchObject({ text: "x", version: "v" });
    writeDraft("r::8", "y".repeat(200_001), "v");
    expect(readDraft("r::8")).toBeNull();
    localStorage.clear();
    for (const name of ["a", "b", "c", "d"]) writeDraft(name, "z".repeat(200_000), "v");
    expect(readDraft("a")).toBeNull();
    expect(readDraft("d")).not.toBeNull();
    clearDraft("d");
    expect(readDraft("d")).toBeNull();
    vi.restoreAllMocks();
  });
});
