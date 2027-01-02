import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, "..", "..", "..");
const DECAF = join(ROOT, "node_modules", ".bin", "decaf");
const libraryRoot = dirname(require.resolve("@decaf-ts/for-angular/package.json", { paths: [ROOT] }));
const icons = require(join(libraryRoot, "tools", "src", "cli", "icons.js"));
const fullSprite = readFileSync(
  require.resolve("@tabler/icons-sprite/dist/tabler-sprite.svg", { paths: [ROOT] }),
  "utf8",
);
const known = new Set(icons.parseSprite(fullSprite).symbols.keys());
const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
/** Arguments of the `icons:sprite` npm script, after the `decaf` binary. */
const SCRIPT_ARGS = scripts["icons:sprite"].trim().split(/\s+/).slice(1);

/** Run the official `decaf angular icons` command from the repository root. */
function runIcons(args: string[]) {
  return spawnSync(DECAF, args, { cwd: ROOT, encoding: "utf8" });
}

describe("trimmed icon sprite", () => {
  it("ships every icon name the source and the keep file use", () => {
    const outDir = mkdtempSync(join(tmpdir(), "icons-sprite-test-"));
    try {
      const out = join(outDir, "icons-sprites.svg");
      const args = [...SCRIPT_ARGS];
      args[args.indexOf("--out") + 1] = out;
      const scanAt = args.indexOf("--scan");
      const keepAt = args.indexOf("--keep");
      const scanDirs = args.slice(scanAt + 1, keepAt);
      const keepFile = args[keepAt + 1];
      const result = runIcons(args);
      expect(result.stderr).not.toContain("Error");
      expect(result.status, result.stderr).toBe(0);
      const written = /icons-sprites\.svg written to (.+) \((\d+) of (\d+) icons\)/.exec(result.stdout);
      expect(written).not.toBeNull();
      const generated = readFileSync(out, "utf8");
      const scanned = icons.scanDirectories(scanDirs.map((dir) => join(ROOT, dir)), known);
      const kept = icons.readKeepFile(join(ROOT, keepFile), known);
      expect([...scanned.missing]).toEqual([]);
      expect([...kept.missing]).toEqual([]);
      const expected = new Set([...scanned.kept, ...kept.kept, ...icons.scanLibrary(libraryRoot, known)]);
      // The compiled library escapes the quotes of its templates, which the command does not read.
      const bundles = join(libraryRoot, "fesm2022");
      for (const file of readdirSync(bundles).filter((name) => name.endsWith(".mjs"))) {
        for (const [, name] of readFileSync(join(bundles, file), "utf8").matchAll(
          /<ngx-decaf-icon\b[^>]*?\sname=\\"([a-z0-9-]+)\\"/g,
        )) {
          expect(generated, `${name} of ${file}`).toContain(`id="tabler-${name.replace(/^(?:tabler|ti)-/, "")}"`);
        }
      }
      const missing = [...expected].filter((id) => !generated.includes(`id="${id}"`));
      expect(missing).toEqual([]);
      expect(Number(written?.[2])).toBe(expected.size);
      expect(Number(written?.[2])).toBeLessThan(Number(written?.[3]));
      expect(Buffer.byteLength(generated)).toBeLessThan(Buffer.byteLength(fullSprite) / 2);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("fails when a source names an icon absent from the Tabler sprite", () => {
    const dir = mkdtempSync(join(tmpdir(), "icons-sprite-bad-"));
    try {
      writeFileSync(join(dir, "page.html"), '<ngx-decaf-icon name="not-a-real-tabler-icon" />', "utf8");
      const result = runIcons(["angular", "icons", "--scan", dir, "--out", join(dir, "icons-sprites.svg")]);
      expect(result.status).not.toBe(0);
      expect(`${result.stdout}${result.stderr}`).toContain("not-a-real-tabler-icon");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
