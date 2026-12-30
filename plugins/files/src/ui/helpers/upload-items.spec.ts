import { describe, expect, it } from "vitest";
import { uploadItemsFromDrop, uploadItemsFromFiles } from "./upload-items";

const file = (name: string, relative = ""): File => {
  const made = new File(["x"], name);
  Object.defineProperty(made, "webkitRelativePath", { value: relative });
  return made;
};

describe("upload items", () => {
  it("C67 uploads keep structure and leave unsafe paths out", async () => {
    const picked = [file("a"), file("b", "d/b"), file("c", "d/../c")];
    expect(uploadItemsFromFiles(picked).map((item) => item.path)).toEqual(["a", "d/b"]);
    const entry = (name: string, children?: unknown[]): unknown => ({
      name,
      isFile: !children,
      isDirectory: !!children,
      file: (done: (value: File) => void) => done(file(name)),
      createReader: () => {
        const batches = [children ?? [], []];
        return { readEntries: (done: (value: unknown[]) => void) => done(batches.shift()!) };
      },
    });
    const dropped = entry("d", [entry("e", [entry("f.txt")])]);
    const data = { items: [{ kind: "file", webkitGetAsEntry: () => dropped }], files: [] };
    const items = await uploadItemsFromDrop(data as unknown as DataTransfer);
    expect(items.map((item) => item.path)).toEqual(["d/e/f.txt"]);
  });
});
