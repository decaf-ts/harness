import "reflect-metadata";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  InstructionContextLoader,
  INSTRUCTION_SECTION_ORDER_BASE,
  INSTRUCTION_SECTION_ORDER_STEP,
} from "../../../../src/backend/core/context/index";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, afterEach } from "vitest";

describe("InstructionContextLoader", () => {
  const reporter = installReporter("unit-context-instructions");
  const roots: string[] = [];

  const workspace = async (prefix: string): Promise<string> => {
    const root = await tempDir(prefix);
    roots.push(root);
    return root;
  };

  afterEach(async () => {
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "orders sources user-global -> project-root -> project-ancestor -> project-cwd with base candidates before local overlays",
    async () => {
      const report = newReport();
      const ws = await workspace("harness-ctx-order-ws-");
      const home = await workspace("harness-ctx-order-home-");
      const cwd = join(ws, "sub", "deep");
      await mkdir(join(ws, ".git"), { recursive: true });
      await mkdir(join(ws, "sub"), { recursive: true });
      await mkdir(cwd, { recursive: true });
      await mkdir(join(home, ".decaf-harness"), { recursive: true });

      await writeFile(
        join(home, ".decaf-harness", "AGENTS.md"),
        "user global agents\n"
      );
      await writeFile(
        join(home, ".decaf-harness", "CLAUDE.md"),
        "user global claude\n"
      );
      // A local overlay in a user-global directory is not a user-global source.
      await writeFile(
        join(home, ".decaf-harness", "AGENTS.local.md"),
        "user global local overlay\n"
      );

      await writeFile(join(ws, "AGENTS.md"), "root agents\n");
      await writeFile(join(ws, "CLAUDE.md"), "root claude\n");
      await writeFile(join(ws, "AGENTS.local.md"), "root local agents\n");
      await writeFile(join(ws, "sub", "AGENTS.md"), "ancestor agents\n");
      await writeFile(
        join(ws, "sub", "AGENTS.local.md"),
        "ancestor local agents\n"
      );
      await writeFile(join(cwd, "AGENTS.md"), "cwd agents\n");
      await writeFile(join(cwd, "CLAUDE.local.md"), "cwd local claude\n");

      const loader = new InstructionContextLoader({
        workspaceRoot: ws,
        cwd,
        homeDir: home,
        userGlobalDirectories: [join(home, ".decaf-harness")],
      });

      const discovered = await loader.discover();
      const loaded = await loader.load();

      const expectedDisplays = [
        "~/.decaf-harness/AGENTS.md",
        "~/.decaf-harness/CLAUDE.md",
        "AGENTS.md",
        "CLAUDE.md",
        "AGENTS.local.md",
        "sub/AGENTS.md",
        "sub/AGENTS.local.md",
        "sub/deep/AGENTS.md",
        "sub/deep/CLAUDE.local.md",
      ];
      report.assertToEqual(
        expectedDisplays,
        discovered.files.map((file) => file.displayPath),
        "discover() file order"
      );
      report.assertToEqual(
        expectedDisplays,
        loaded.files.map((file) => file.displayPath),
        "load() file order"
      );

      const expectedPrecedence = [
        "user-global",
        "user-global",
        "project-root",
        "project-root",
        "project-root",
        "project-ancestor",
        "project-ancestor",
        "project-cwd",
        "project-cwd",
      ];
      report.assertToEqual(
        expectedPrecedence,
        discovered.files.map((file) => file.precedence),
        "precedence sequence"
      );

      const expectedCandidates = [0, 0, 0, 1, 2, 0, 2, 0, 3];
      report.assertToEqual(
        expectedCandidates,
        discovered.files.map((file) => file.candidate),
        "base candidates before local overlays"
      );

      report.assertToBe(
        false,
        discovered.files.some(
          (file) =>
            file.precedence === "user-global" &&
            file.displayPath.endsWith("AGENTS.local.md")
        ),
        "user-global local overlay excluded"
      );

      report.assertToEqual([], loaded.omitted, "nothing omitted");
      report.assertToEqual([], loaded.truncated, "nothing truncated");

      const orders = loaded.sections.map((section) => section.order);
      const expectedOrders = loaded.sections.map(
        (_section, index) =>
          INSTRUCTION_SECTION_ORDER_BASE + index * INSTRUCTION_SECTION_ORDER_STEP
      );
      report.assertToEqual(expectedOrders, orders, "section order base + step");
      report.assertToBe(
        true,
        orders.every((order, index) => index === 0 || order > orders[index - 1]),
        "section order strictly increasing"
      );
      report.assertToBe(
        true,
        loaded.sections.every((section) => section.interpolate === false),
        "instruction sections do not interpolate"
      );

      const expectedBlocks = loaded.files.map(
        (file) => `Instructions from ${file.displayPath}\n\n${file.content}`
      );
      report.assertToEqual(
        expectedBlocks,
        loaded.sections.map((section) => section.text),
        "section text mirrors files in source order"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { displayPaths: discovered.files.map((file) => file.displayPath) },
      });
    }
  );

  void itReportsOnFailure(
    "deduplicates content-identical candidates within one directory group using trimmed comparison",
    async () => {
      const report = newReport();
      const ws = await workspace("harness-ctx-dedup-ws-");
      const home = await workspace("harness-ctx-dedup-home-");
      await mkdir(join(ws, ".git"), { recursive: true });

      await writeFile(join(ws, "AGENTS.md"), "shared guidance\n");
      await writeFile(join(ws, "CLAUDE.md"), "   shared guidance   \n");
      await writeFile(join(ws, "AGENTS.local.md"), "shared guidance");
      await writeFile(
        join(ws, "CLAUDE.local.md"),
        "distinct local guidance\n"
      );

      const loader = new InstructionContextLoader({
        workspaceRoot: ws,
        homeDir: home,
        userGlobalDirectories: [join(home, ".decaf-harness")],
        includeUserGlobal: false,
      });
      const loaded = await loader.load();

      report.assertToEqual(
        ["AGENTS.md", "CLAUDE.local.md"],
        loaded.files.map((file) => file.displayPath),
        "keeps the first identical candidate and the distinct local overlay"
      );
      report.assertToBe(2, loaded.files.length, "deduplicated file count");
      report.assertToBe(2, loaded.sections.length, "deduplicated section count");

      await submitReport(reporter, report, {
        status: 200,
        data: { displayPaths: loaded.files.map((file) => file.displayPath) },
      });
    }
  );

  void itReportsOnFailure(
    "discovers the nearest .git project root and never climbs above workspaceRoot",
    async () => {
      const report = newReport();
      const base = await workspace("harness-ctx-root-base-");
      const home = await workspace("harness-ctx-root-home-");
      const ws = join(base, "workspace");
      const project = join(ws, "app");
      await mkdir(join(base, ".git"), { recursive: true });
      await mkdir(join(ws, ".git"), { recursive: true });
      await mkdir(join(project, ".git"), { recursive: true });
      await mkdir(join(project, "src"), { recursive: true });

      const nearest = new InstructionContextLoader({
        workspaceRoot: ws,
        cwd: join(project, "src"),
        homeDir: home,
        userGlobalDirectories: [join(home, ".decaf-harness")],
        includeUserGlobal: false,
      });
      const nearestDiscovered = await nearest.discover();
      report.assertToBe(
        project,
        nearestDiscovered.projectRoot,
        "nearest .git marker wins over an outer marker"
      );
      report.assertToBe(
        join(project, "src"),
        nearestDiscovered.cwd,
        "cwd is preserved"
      );

      // ws2 has no marker of its own; `base` above it does. Discovery must stop
      // at workspaceRoot instead of climbing into the parent's repository.
      const ws2 = join(base, "plain");
      await mkdir(join(ws2, "sub"), { recursive: true });
      const bounded = new InstructionContextLoader({
        workspaceRoot: ws2,
        cwd: join(ws2, "sub"),
        homeDir: home,
        userGlobalDirectories: [join(home, ".decaf-harness")],
        includeUserGlobal: false,
      });
      const boundedDiscovered = await bounded.discover();
      report.assertToBe(
        ws2,
        boundedDiscovered.projectRoot,
        "project root falls back to workspaceRoot"
      );
      report.assertToBe(
        false,
        boundedDiscovered.projectRoot === base,
        "project root does not climb above workspaceRoot"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          nearest: nearestDiscovered.projectRoot,
          bounded: boundedDiscovered.projectRoot,
        },
      });
    }
  );
});
