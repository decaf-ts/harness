import { describe, expect, it } from "vitest";
import { parseUnifiedDiff, unifiedSegments, buildDiffSegments, diffLines, foldRowsFromContents, diffStats } from "./diff-rows";
import { tokenizeLine } from "./diff-highlight";
import { diffItems, startsOpen, type IDiffBlock, type IDiffFold } from "./diff-view";

const patch = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -5,2 +5,2 @@",
  " keep",
  "-const value = 1;",
  "+const value = 2;",
  "\\ No newline at end of file",
  "diff --git a/dist/a.js b/dist/a.js",
  "Binary files a/dist/a.js and b/dist/a.js differ",
].join("\n");

describe("diff view", () => {
  it("C22 a patch becomes rows and folds", () => {
    const [file, binary] = parseUnifiedDiff(patch).files;
    const [fold, block] = diffItems(unifiedSegments(file), "ts") as [IDiffFold, IDiffBlock];
    expect(fold.segment.count).toBe(4);
    expect([block.previousStart, block.currentStart]).toEqual([5, 5]);
    expect(block.current).toEqual(["keep", "const value = 2;"]);
    expect(block.tokens.get("n:6")?.filter((token) => token.changed).map((token) => token.text)).toEqual(["2"]);
    expect(block.notes).toHaveLength(1);
    expect(binary.binary).toBe(true);
  });

  it("C24 files open by their kind", () => {
    const file = (path: string) => ({
      oldPath: `a/${path}`,
      newPath: `b/${path}`,
      binary: false,
      hunks: [{ oldStart: 1, newStart: 1, header: "", lines: [] }],
    });
    expect(startsOpen(file("src/a.ts"))).toBe(true);
    for (const path of ["tests/a.ts", "a.spec.ts", "docs/a.ts", "README.md", "dist/a.js", "a.lock"]) {
      expect(startsOpen(file(path))).toBe(false);
    }
  });

  it("C39 the diff colours each known language and long comments", () => {
    const before = ["/* start", " b", " c", " d", " e", " f", " g */", "x"].join("\n");
    const after = before.replace(" f", " changed");
    const segments = buildDiffSegments(diffLines(before, after));
    const rows = foldRowsFromContents(segments[0] as never, before, after);
    const closed = diffItems(segments, "ts");
    const opened = diffItems(segments, "ts", new Map([[0, rows]]));
    const types = (block: IDiffBlock, key: string) => block.tokens.get(key)?.map((token) => token.type);
    expect(types(closed[1] as IDiffBlock, "n:4")).toEqual(["comment"]);
    expect(types(opened[1] as IDiffBlock, "n:2")).toEqual(["comment"]);
    expect(types(opened[2] as IDiffBlock, "n:8")).toEqual(["plain"]);

    const samples: [string[], string][] = [
      [["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "java", "cs", "php", "swift", "kt"], "class A {}"],
      [["go", "c", "cpp"], "return x;"],
      [["rs"], "fn main() {}"],
      [["py"], "def run():"],
      [["sh", "bash", "zsh"], "if true"],
      [["lua", "graphql", "gql"], ""],
      [["sql"], "select 1"],
      [["cmd", "bat"], "echo hi"],
      [["ps1", "psm1", "psd1"], "function A {}"],
      [["html", "htm", "xml", "svg", "vue"], "<div>"],
      [["css", "scss", "less"], "color: red;"],
    ];
    for (const [extensions, line] of samples) {
      for (const extension of extensions) {
        const text = extension === "lua" ? "local x" : extension === "graphql" || extension === "gql" ? "type A" : line;
        expect(tokenizeLine(text, extension).map((token) => token.type), extension).toContain("keyword");
      }
    }
    for (const extension of ["json", "jsonc", "json5", "yaml", "yml", "toml", "ini"]) {
      expect(tokenizeLine('a "b" 1', extension).map((token) => token.type), extension).toContain("string");
    }
  });

  it("counts a rewritten line once on each side", () => {
    const patch = ["diff --git a/a b/a", "--- a/a", "+++ b/a", "@@ -1,2 +1,2 @@", " k", "-old", "+new"].join("\n");
    expect(diffStats(unifiedSegments(parseUnifiedDiff(patch).files[0]))).toEqual({ added: 1, deleted: 1 });
  });

  it("names both sides of a rename that changes no line", () => {
    const patch = ["diff --git a/old.txt b/new.txt", "similarity index 100%", "rename from old.txt", "rename to new.txt", ""].join("\n");
    expect(parseUnifiedDiff(patch).files[0]).toMatchObject({ oldPath: "a/old.txt", newPath: "b/new.txt" });
  });
});
