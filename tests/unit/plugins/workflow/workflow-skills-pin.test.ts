import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk";
import {
  SkillRegistryService,
  type SkillProvider,
} from "../../../../src/backend/core/skills/SkillRegistryService";
import { describe, it, expect } from "vitest";

const HARNESS_ROOT = process.cwd();
const BUNDLED_ROOT = join(HARNESS_ROOT, "plugins", "workflow", "skills");
const UPSTREAM_WORKFLOW = join(
  HARNESS_ROOT,
  "upstream",
  "plugins",
  "workflow"
);

/**
 * Pinned parity reference recorded in `UPSTREAM_REFS.md`. The local checkout is
 * intentionally stale, so the pinned tree is read through read-only git object
 * access (`ls-tree`/`show`) and the working tree is never modified.
 */
const UPSTREAM_PIN = "4f191704406ae1d5b13c9c1edb5f4a1db4bfc92f";
/** The stale local checkout HEAD the working tree currently points at. */
const STALE_LOCAL_HEAD = "0eb27b04fa46efb9bd6503f56ce14743c2d0d736";
/** `domain-modeling` pin refreshed by upstream #113. */
const DOMAIN_MODELING_PIN = "de544d8daf3a6da0c6e55fee8b0c136bef0b1b8e";

// The pinned upstream checkout is a local-only reference tree: the standalone
// harness CI checkout ships without `upstream/`. Run the pin/parity assertions
// when it is present, and skip them cleanly (never ENOENT) when it is absent.
const HAS_UPSTREAM_WORKFLOW = existsSync(UPSTREAM_WORKFLOW);
const describePinned = HAS_UPSTREAM_WORKFLOW ? describe : describe.skip;

// The two mandated drops from the pinned pstack tree.
const DROPPED_PREFIXES = ["make-bot-ui", "statechart/scripts/test"];

interface TreeDiff {
  missing: string[];
  unexpected: string[];
  different: string[];
}

function gitText(args: string[]): string {
  return execFileSync("git", ["-C", UPSTREAM_WORKFLOW, ...args], {
    encoding: "utf8",
  });
}

function gitBytes(args: string[]): Buffer {
  return execFileSync("git", ["-C", UPSTREAM_WORKFLOW, ...args]);
}

function filesUnder(root: string): string[] {
  const out: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolute = join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile()) out.push(relative(root, absolute).split("\\").join("/"));
    }
  };
  visit(root);
  return out.sort();
}

function pinnedFilesUnder(base: string): string[] {
  return gitText(["ls-tree", "-r", "--name-only", UPSTREAM_PIN, "--", base])
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => line.slice(base.length + 1))
    .sort();
}

function dropped(path: string, drops: string[]): boolean {
  return drops.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
}

function treeDiff(
  actualRoot: string,
  pinnedBase: string,
  drops: string[] = []
): TreeDiff {
  const actualFiles = filesUnder(actualRoot).filter(
    (path) => !dropped(path, drops)
  );
  const pinnedFiles = pinnedFilesUnder(pinnedBase).filter(
    (path) => !dropped(path, drops)
  );
  const actual = new Set(actualFiles);
  const expected = new Set(pinnedFiles);

  const missing = pinnedFiles.filter((path) => !actual.has(path));
  const unexpected = actualFiles.filter((path) => !expected.has(path));
  const different = pinnedFiles.filter((path) => {
    if (!actual.has(path)) return false;
    const pinned = gitBytes(["show", `${UPSTREAM_PIN}:${pinnedBase}/${path}`]);
    const local = readFileSync(join(actualRoot, path));
    return !pinned.equals(local);
  });

  return { missing, unexpected, different };
}

// The SDK provider declares `layers`/`source` as `string`, while the core
// registry narrows them to its own union. Cast only at the registration edge,
// matching tests/unit/plugins/workflow/workflow-skills.test.ts.
const asSkillProvider = (provider: BundledSkillProvider): SkillProvider =>
  provider as unknown as SkillProvider;

describePinned("workflow bundled skill pin and content parity", () => {
  it("keeps the local upstream checkout untouched and the pinned commit readable", () => {
    expect(existsSync(UPSTREAM_WORKFLOW)).toBe(true);

    const dirty = gitText(["status", "--porcelain"]).trim();
    expect(dirty).toBe("");

    const head = gitText(["rev-parse", "HEAD"]).trim();
    expect([STALE_LOCAL_HEAD, UPSTREAM_PIN]).toContain(head);

    expect(gitText(["cat-file", "-t", UPSTREAM_PIN]).trim()).toBe("commit");
  });

  it("copies the pinned pstack tree byte-for-byte except the mandated drops", () => {
    const diff = treeDiff(
      join(BUNDLED_ROOT, "pstack", "skills"),
      "native/pstack/skills",
      DROPPED_PREFIXES
    );
    expect(diff).toEqual({ missing: [], unexpected: [], different: [] });

    for (const prefix of DROPPED_PREFIXES) {
      expect(existsSync(join(BUNDLED_ROOT, "pstack", "skills", prefix))).toBe(
        false
      );
    }
  });

  it("copies the pinned vendored tree byte-for-byte with retro removed", () => {
    const diff = treeDiff(
      join(BUNDLED_ROOT, "vendored"),
      "skills/.agents/skills"
    );
    expect(diff).toEqual({ missing: [], unexpected: [], different: [] });
    expect(existsSync(join(BUNDLED_ROOT, "vendored", "retro"))).toBe(false);
  });

  it("matches the pinned lock's upstream entries with retro absent and the refreshed domain-modeling pin", async () => {
    const bundledLock = JSON.parse(
      readFileSync(join(BUNDLED_ROOT, "skills-lock.json"), "utf8")
    ) as { skills: Record<string, any> };
    const pinnedLock = JSON.parse(
      gitText(["show", `${UPSTREAM_PIN}:skills/skills-lock.json`])
    ) as { skills: Record<string, any> };

    // retro was dropped from the bundled lock and the pinned upstream lock.
    expect(bundledLock.skills.retro).toBeUndefined();
    expect(pinnedLock.skills.retro).toBeUndefined();

    const domainModeling = bundledLock.skills["domain-modeling"];
    expect(domainModeling).toMatchObject({
      commit: DOMAIN_MODELING_PIN,
      ref: DOMAIN_MODELING_PIN,
      skillPath: pinnedLock.skills["domain-modeling"].skillPath,
      source: pinnedLock.skills["domain-modeling"].source,
      sourceType: "github",
    });
    expect(domainModeling.computedHash).toBe(
      pinnedLock.skills["domain-modeling"].computedHash
    );

    // Every upstream GitHub entry must match the pinned lock. The
    // `writing-for-agents` ref intentionally lags the pinned commit while its
    // content hash is unchanged, so compare the content-defining fields.
    for (const name of Object.keys(pinnedLock.skills)) {
      if (pinnedLock.skills[name].sourceType !== "github") continue;
      const bundled = bundledLock.skills[name];
      expect(bundled).toBeDefined();
      expect(bundled.computedHash).toBe(pinnedLock.skills[name].computedHash);
      expect(bundled.skillPath).toBe(pinnedLock.skills[name].skillPath);
      if (name !== "writing-for-agents") {
        expect(bundled).toEqual(pinnedLock.skills[name]);
      }
    }

    const skills = new SkillRegistryService();
    const disposers = [
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-authored",
            root: join(BUNDLED_ROOT, "authored"),
            rank: 150,
          })
        )
      ),
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-pstack",
            root: join(BUNDLED_ROOT, "pstack", "skills"),
            rank: 200,
          })
        )
      ),
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-vendored",
            root: join(BUNDLED_ROOT, "vendored"),
            rank: 250,
          })
        )
      ),
    ];

    try {
      const catalog = await skills.catalog();
      const catalogNames = new Set(catalog.map((entry) => entry.name));
      expect(catalogNames.has("retro")).toBe(false);
      expect(catalogNames.has("domain-modeling")).toBe(true);
      const locked = Object.keys(bundledLock.skills).sort();
      expect(locked.length).toBeGreaterThan(0);
      const uncatalogued = locked.filter((name) => !catalogNames.has(name));
      expect(uncatalogued).toEqual([]);
    } finally {
      for (const dispose of disposers) dispose();
    }
  });
});
