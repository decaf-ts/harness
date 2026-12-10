import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk";
import {
  SkillRegistryService,
  type SkillProvider,
} from "../../../../src/core/skills/SkillRegistryService";

const HARNESS_ROOT = process.cwd();
const BUNDLED_ROOT = join(HARNESS_ROOT, "plugins", "workflow", "skills");
const UPSTREAM_WORKFLOW = join(
  HARNESS_ROOT,
  "upstream",
  "plugins",
  "workflow"
);
const UPSTREAM_PIN = "0eb27b04fa46efb9bd6503f56ce14743c2d0d736";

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

function treeDiff(
  actualRoot: string,
  upstreamRoot: string,
  drops: string[] = []
): TreeDiff {
  const dropped = (path: string): boolean =>
    drops.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`)
    );
  const actualFiles = filesUnder(actualRoot).filter((path) => !dropped(path));
  const upstreamFiles = filesUnder(upstreamRoot).filter((path) => !dropped(path));
  const actual = new Map(actualFiles.map((path) => [path, path]));
  const expected = new Map(upstreamFiles.map((path) => [path, path]));

  const missing = upstreamFiles.filter((path) => !actual.has(path));
  const unexpected = actualFiles.filter((path) => !expected.has(path));
  const different = upstreamFiles.filter((path) => {
    if (!actual.has(path)) return false;
    const left = readFileSync(join(upstreamRoot, path));
    const right = readFileSync(join(actualRoot, path));
    return !left.equals(right);
  });

  return { missing, unexpected, different };
}

function githubEntries(lock: {
  skills?: Record<string, any>;
}): Record<string, any> {
  return Object.fromEntries(
    Object.entries(lock.skills ?? {})
      .filter(([, entry]) => entry?.sourceType === "github")
      .sort(([left], [right]) => left.localeCompare(right))
  );
}

// The SDK provider declares `layers`/`source` as `string`, while the core
// registry narrows them to its own union. Cast only at the registration edge,
// matching tests/unit/plugins/workflow/workflow-skills.test.ts.
const asSkillProvider = (provider: BundledSkillProvider): SkillProvider =>
  provider as unknown as SkillProvider;

describePinned("workflow bundled skill pin and content parity", () => {
  it("tracks the pinned upstream workflow checkout without local changes", () => {
    expect(existsSync(UPSTREAM_WORKFLOW)).toBe(true);
    const head = execFileSync(
      "git",
      ["-C", UPSTREAM_WORKFLOW, "rev-parse", "HEAD"],
      { encoding: "utf8" }
    ).trim();
    expect(head).toBe(UPSTREAM_PIN);
    const dirty = execFileSync(
      "git",
      ["-C", UPSTREAM_WORKFLOW, "status", "--porcelain"],
      { encoding: "utf8" }
    ).trim();
    expect(dirty).toBe("");
  });

  it("copies the pinned pstack tree byte-for-byte except the mandated drops", () => {
    const diff = treeDiff(
      join(BUNDLED_ROOT, "pstack", "skills"),
      join(UPSTREAM_WORKFLOW, "native", "pstack", "skills"),
      DROPPED_PREFIXES
    );
    expect(diff).toEqual({ missing: [], unexpected: [], different: [] });

    for (const prefix of DROPPED_PREFIXES) {
      expect(existsSync(join(BUNDLED_ROOT, "pstack", "skills", prefix))).toBe(
        false
      );
    }
  });

  it("copies the pinned vendored tree byte-for-byte", () => {
    const diff = treeDiff(
      join(BUNDLED_ROOT, "vendored"),
      join(UPSTREAM_WORKFLOW, "skills", ".agents", "skills")
    );
    expect(diff).toEqual({ missing: [], unexpected: [], different: [] });
  });

  it("matches the pinned lock's GitHub entries and catalogs every locked name", async () => {
    const bundledLock = JSON.parse(
      readFileSync(join(BUNDLED_ROOT, "skills-lock.json"), "utf8")
    ) as { skills: Record<string, any> };
    const upstreamLock = JSON.parse(
      readFileSync(
        join(UPSTREAM_WORKFLOW, "skills", "skills-lock.json"),
        "utf8"
      )
    ) as { skills: Record<string, any> };

    expect(githubEntries(bundledLock)).toEqual(githubEntries(upstreamLock));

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
      const locked = Object.keys(bundledLock.skills).sort();
      expect(locked.length).toBeGreaterThan(0);
      const uncatalogued = locked.filter((name) => !catalogNames.has(name));
      expect(uncatalogued).toEqual([]);
    } finally {
      for (const dispose of disposers) dispose();
    }
  });
});
