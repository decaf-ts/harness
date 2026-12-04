/**
 * @module harness-creator-full/tests/unit/creator-full-pack.test
 * @summary Guards the `npm pack` allowlist: no materialized decaf skill body
 * may enter a tarball, while the five creator skills stay packed.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const PACKED_CREATOR_SKILLS = [
  "creator-mode",
  "harness-plugin-publish",
  "harness-provider",
  "harness-theme",
  "harness-ui-contrib",
].map((name) => `skills/creator/${name}/SKILL.md`);

interface PackFile {
  path: string;
}

interface PackResult {
  files: PackFile[];
}

let cachedPack: PackResult | undefined;

function dryRunPack(): PackResult {
  if (cachedPack) return cachedPack;
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const output = execFileSync(npm, ["pack", "--dry-run", "--json"], {
    cwd: PACKAGE_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 32 * 1024 * 1024,
  });
  const parsed = JSON.parse(output);
  cachedPack = (Array.isArray(parsed) ? parsed[0] : parsed) as PackResult;
  return cachedPack;
}

jest.setTimeout(60000);

describe("creator-full pack allowlist", () => {
  it("scopes files to skills/creator instead of the whole skills tree", () => {
    const manifest = JSON.parse(
      readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")
    );

    expect(manifest.files).toContain("skills/creator");
    expect(manifest.files).not.toContain("skills");
  });

  it("excludes every materialized skills/decaf entry from the tarball", () => {
    const { files } = dryRunPack();
    const leaked = files
      .map((file) => file.path)
      .filter(
        (path) => path === "skills/decaf" || path.startsWith("skills/decaf/")
      );

    expect(leaked).toEqual([]);
  });

  it("packs the five creator SKILL.md files", () => {
    const { files } = dryRunPack();
    const packed = new Set(files.map((file) => file.path));

    for (const skill of PACKED_CREATOR_SKILLS) {
      expect(packed.has(skill)).toBe(true);
    }
  });
});
