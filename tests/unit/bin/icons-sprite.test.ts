import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { KEEP_FILE, SCAN_DIRS, generateSprite } from "../../../bin/icons-sprite.mjs";

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, "..", "..", "..");
const libraryRoot = dirname(require.resolve("@decaf-ts/for-angular/package.json", { paths: [ROOT] }));
const icons = require(join(libraryRoot, "tools", "src", "cli", "icons.js"));
const fullSprite = readFileSync(join(libraryRoot, "assets", "icons-sprites.svg"), "utf8");
const known = new Set(icons.parseSprite(fullSprite).symbols.keys());

describe("trimmed icon sprite", () => {
  it("ships every icon name the source and the keep file use", () => {
    const outDir = mkdtempSync(join(tmpdir(), "icons-sprite-test-"));
    try {
      const out = join(outDir, "icons-sprites.svg");
      const result = generateSprite({ out });
      const generated = readFileSync(out, "utf8");
      const scanned = icons.scanDirectories(SCAN_DIRS.map((dir) => join(ROOT, dir)), known);
      const kept = icons.readKeepFile(join(ROOT, KEEP_FILE), known);
      expect([...scanned.missing]).toEqual([]);
      expect([...kept.missing]).toEqual([]);
      const expected = new Set([...scanned.kept, ...kept.kept, ...icons.scanLibrary(libraryRoot, known)]);
      const missing = [...expected].filter((id) => !generated.includes(`id="${id}"`));
      expect(missing).toEqual([]);
      expect(result.kept).toBe(expected.size);
      expect(result.kept).toBeLessThan(result.total);
      expect(Buffer.byteLength(generated)).toBeLessThan(Buffer.byteLength(fullSprite) / 2);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("fails when a source names an icon absent from the Tabler sprite", () => {
    const dir = mkdtempSync(join(tmpdir(), "icons-sprite-bad-"));
    try {
      writeFileSync(join(dir, "page.html"), '<ngx-decaf-icon name="not-a-real-tabler-icon" />', "utf8");
      expect(() => generateSprite({ scan: [dir], out: join(dir, "icons-sprites.svg") })).toThrow(
        /not-a-real-tabler-icon/
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
