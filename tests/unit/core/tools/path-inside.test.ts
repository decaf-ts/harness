import { isPathInside } from "../../../../src/backend/core/tools/FileSystemService";
import { isPathInside as isSpillInside } from "../../../../src/backend/core/tools/SpillStore";
import { isSameOrInside } from "../../../../src/backend/core/workspace/paths";
import { describe, expect, it } from "vitest";

describe("a path inside a folder", () => {
  it.each([
    ["isPathInside", isPathInside],
    ["the spill store", isSpillInside],
    ["isSameOrInside", isSameOrInside],
    ["isSameOrInside on Windows", (root: string, target: string) => isSameOrInside(root, target, "win32")],
  ])("%s takes a name that starts with two dots as inside", (_, inside) => {
    for (const target of ["/a/b", "/a/b/c", "/a/b/..d/f", "/a/b/...", "/a/b/..d"]) {
      expect([target, inside("/a/b", target)]).toEqual([target, true]);
    }
    for (const target of ["/a", "/", "/a/c", "/a/bc", "/a/b/../c", "/a/..b"]) {
      expect([target, inside("/a/b", target)]).toEqual([target, false]);
    }
  });
});
