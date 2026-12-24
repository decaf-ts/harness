/**
 * @module harness-creator/tests/unit/creator-pack.test
 * @summary Guards the merged creator package `npm pack` allowlist: the five
 * creator skills, the encrypted decaf payload, dist, and theme ship, while the
 * git-ignored plaintext decaf tree, the build inputs under tools/, and the
 * vendored tarball never enter the published artifact.
 */

import { describe, expect, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const CONTENT_DIR = join(PACKAGE_ROOT, "content", "decaf");
const SKILLS_ROOT = join(PACKAGE_ROOT, "skills", "creator");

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

function walkRelativeFiles(root: string): string[] {
  const files: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const child = join(directory, entry.name);
      if (entry.isDirectory()) visit(child);
      else if (entry.isFile())
        files.push(relative(root, child).split(sep).join("/"));
    }
  };
  visit(root);
  return files.sort();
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

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("creator pack allowlist", () => {
  const manifest = JSON.parse(
    readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")
  );
  const encFiles = existsSync(CONTENT_DIR) ? walkRelativeFiles(CONTENT_DIR) : [];

  it("scopes files to skills/creator and content instead of the whole skills tree", () => {
    expect(manifest.files).toEqual(
      expect.arrayContaining(["dist", "skills/creator", "content", "theme"])
    );
    expect(manifest.files).not.toContain("skills");
  });

  it("packs the five creator SKILL.md files and ships dist plus theme", () => {
    const { files } = dryRunPack();
    const packed = new Set(files.map((file) => file.path));

    for (const skill of PACKED_CREATOR_SKILLS) {
      expect(packed.has(skill)).toBe(true);
    }

    expect(existsSync(SKILLS_ROOT)).toBe(true);
    expect(files.some((file) => file.path.startsWith("dist/"))).toBe(true);
    expect(packed.has("theme/creator.css")).toBe(true);
  });

  it("ships only the encrypted content payload with no plaintext files", () => {
    const { files } = dryRunPack();
    const shippedContent = files
      .map((file) => file.path)
      .filter((path) => path.startsWith("content/"));

    expect(shippedContent.length).toBeGreaterThan(0);
    expect(shippedContent).toHaveLength(encFiles.length);
    for (const path of shippedContent) {
      expect(path.endsWith(".enc")).toBe(true);
      expect(basename(path)).not.toBe("SKILL.md");
    }
  });

  it("excludes the git-ignored plaintext decaf skills, tools, and the tarball", () => {
    const { files } = dryRunPack();
    const paths = files.map((file) => file.path);

    expect(
      paths.filter(
        (path) => path === "skills/decaf" || path.startsWith("skills/decaf/")
      )
    ).toEqual([]);
    expect(paths.some((path) => path.startsWith("tools/"))).toBe(false);
    expect(paths.some((path) => path.endsWith(".tgz"))).toBe(false);
    expect(
      paths.some((path) => path.includes("decaf-ts-with-ai-2.11.0.tgz"))
    ).toBe(false);
  });
});
