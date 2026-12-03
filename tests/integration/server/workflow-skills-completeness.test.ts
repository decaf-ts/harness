import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  bootHarnessFromLib,
  libService,
  WORKFLOW_PLUGIN,
  workflowSkillsRoot,
} from "./workflow-server-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-skills-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

jest.setTimeout(45000);

/**
 * Bundled skill trees contributed by the workflow plugin. Mirrors
 * `plugins/workflow/src/bundle.ts`; every `SKILL.md` under these roots is part
 * of the merged catalog.
 */
const BUNDLED_TREES = [
  ["authored"],
  ["pstack", "skills"],
  ["vendored"],
] as const;

/**
 * Fixed baseline of bundled skills. A deletion or addition in `skills/` must
 * fail this suite, so the expected count cannot be derived only from the
 * filesystem (which would shrink together with the catalog).
 */
const BUNDLED_SKILL_COUNT = 66;

/**
 * Creator skills contributed by the base harness bundle (SAA-2210 phase 9),
 * not by the workflow plugin. They ship as real directories in the top-level
 * `skills/` tree and are merged into the same catalog, so they must be asserted
 * separately from the workflow-owned 66 and must not be mistaken for unexpected
 * entries.
 */
const BASE_BUNDLED_SKILLS = [
  "creator-mode",
  "harness-plugin-publish",
  "harness-provider",
  "harness-theme",
  "harness-ui-contrib",
] as const;

const REMOVED_SKILLS = ["make-bot-ui", "agent-browser"] as const;

const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function frontmatterName(raw: string, fallback: string): string {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---")) return fallback;
  const end = normalized.indexOf("\n---", 3);
  if (end < 0) return fallback;
  for (const line of normalized.slice(3, end).split("\n")) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    if (line.slice(0, separator).trim() !== "name") continue;
    const value = line
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    return value || fallback;
  }
  return fallback;
}

function bundledSkillFiles(root: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const skillFile = join(root, entry.name, "SKILL.md");
      try {
        if (statSync(skillFile).isFile()) files.push(skillFile);
      } catch {
        continue;
      }
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(join(root, entry.name));
    }
  }
  return files;
}

function expectedBundledNames(): string[] {
  const names: string[] = [];
  for (const segments of BUNDLED_TREES) {
    const root = workflowSkillsRoot(...segments);
    for (const file of bundledSkillFiles(root)) {
      const fallback = file.endsWith("SKILL.md")
        ? file.slice(0, -"/SKILL.md".length).split("/").pop() as string
        : (file.split("/").pop() as string).replace(/\.md$/, "");
      const name = frontmatterName(readFileSync(file, "utf8"), fallback);
      if (SKILL_NAME_PATTERN.test(name)) names.push(name);
    }
  }
  return names.sort();
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

describe("harness server integration: workflow skill catalog completeness", () => {
  const reporter = installReporter("integration-server-workflow-skills");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1978-workflow-skills" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the merged catalog is exactly the 66 workflow bundled SKILL.md entries plus the five base creator skills, and the removed skills stay gone",
    async () => {
      const report = newReport();
      const skills = await libService<{
        catalog(): Promise<Array<Record<string, any>>>;
      }>("harness-skills");

      const onDisk = expectedBundledNames();
      report.assertToBe(
        BUNDLED_SKILL_COUNT,
        onDisk.length,
        "bundled SKILL.md count on disk"
      );
      report.assertToBe(
        BUNDLED_SKILL_COUNT,
        unique(onDisk).length,
        "bundled skill names are unique"
      );

      const catalog = await skills.catalog();
      const names = catalog.map((entry) => entry.name);
      const expected = new Set([...onDisk, ...BASE_BUNDLED_SKILLS]);

      report.assertToBe(
        BUNDLED_SKILL_COUNT + BASE_BUNDLED_SKILLS.length,
        catalog.length,
        "merged catalog count (workflow skills plus base bundled skill)"
      );
      report.assertToEqual(
        [...expected].sort(),
        [...names].sort(),
        "merged catalog name set"
      );

      const missing = [...expected].filter((name) => !names.includes(name));
      const unexpected = names.filter((name) => !expected.has(name));
      report.assertToEqual([], missing, "no bundled skill is missing");
      report.assertToEqual([], unexpected, "no unexpected skill is present");

      for (const baseSkill of BASE_BUNDLED_SKILLS) {
        report.assertToBe(
          1,
          names.filter((name) => name === baseSkill).length,
          `base bundled skill ${baseSkill} is present exactly once`
        );
      }

      for (const removed of REMOVED_SKILLS) {
        report.assertToBe(false, names.includes(removed), `${removed} absent`);
      }

      const lock = JSON.parse(
        readFileSync(workflowSkillsRoot("skills-lock.json"), "utf8")
      ) as { skills: Record<string, unknown> };
      const locked = Object.keys(lock.skills).sort();
      report.assertToBeGreaterThan(0, locked.length, "lock entry count");
      for (const name of locked) {
        report.assertToBe(true, names.includes(name), `lock entry ${name}`);
      }

      const nonBundled = catalog.filter((entry) => entry.source !== "custom");
      report.assertToEqual(
        [],
        nonBundled.map((entry) => entry.name),
        "catalog only holds bundled skills"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          count: catalog.length,
          expectedCount: expected.size,
          baseBundled: [...BASE_BUNDLED_SKILLS],
          removed: [...REMOVED_SKILLS],
          locked,
          sample: names.slice(0, 8),
        },
      });
    }
  );
});
