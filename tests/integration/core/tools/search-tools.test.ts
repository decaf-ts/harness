import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { GlobTool } from "../../../../src/backend/core/tools/builtin/glob.tool";
import { GrepTool } from "../../../../src/backend/core/tools/builtin/grep.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { HarnessError } from "../../../../src/shared/errors";
import { RipgrepSearch } from "@decaf-ts/integrations";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface SearchCaps {
  maxResults?: number;
  maxMatches?: number;
}

async function writeFiles(
  root: string,
  files: Record<string, string>
): Promise<void> {
  for (const [relative, content] of Object.entries(files)) {
    const target = join(root, relative);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, "utf8");
  }
}

describe("harness glob/grep tools over the real RipgrepSearch backend", () => {
  let base: string;
  let workspaceRoot: string;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "harness-search-"));
    workspaceRoot = join(base, "workspace");
    await mkdir(workspaceRoot, { recursive: true });
    await mkdir(join(base, "outside"), { recursive: true });
    await writeFile(join(base, "outside", "leak.ts"), "needle outside\n", "utf8");
    await writeFiles(workspaceRoot, {
      "src/a.ts":
        "const needle = 1;\nconst other = 2;\nconst needleAgain = 3;\n",
      "src/b.ts": "needle here\n",
      "src/nested/c.ts": "needle nested\n",
      "docs/readme.md": "needle docs\n",
    });
  });

  afterEach(async () => {
    if (base) await rm(base, { recursive: true, force: true });
  });

  async function createHarness(caps: SearchCaps = {}) {
    const sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-search-${randomUUID()}`,
    });
    const registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const backend = new RipgrepSearch({ cwd: workspaceRoot });
    const disposers = [
      registry.register(new GlobTool({ workspaceRoot, backend, ...caps })),
      registry.register(new GrepTool({ workspaceRoot, backend, ...caps })),
    ];
    return {
      sessions,
      registry,
      backend,
      dispose: () => {
        while (disposers.length) disposers.pop()!();
      },
    };
  }

  it("runs glob then grep inside the workspace through a real ToolRegistry", async () => {
    const harness = await createHarness();
    try {
      const session = await harness.sessions.createSession({ title: "search" });

      const glob = (
        await harness.registry.execute(session.sessionId, [
          { id: "c-glob", name: "glob", args: { pattern: "**/*.ts" } },
        ])
      )[0];
      expect(glob.isError).toBe(false);
      expect(glob.content).toBe(
        "./src/a.ts\n./src/b.ts\n./src/nested/c.ts"
      );
      expect(glob.meta).toEqual({
        root: ".",
        total: 3,
        shown: 3,
        truncated: false,
        workspace: workspaceRoot,
      });

      const grep = (
        await harness.registry.execute(session.sessionId, [
          { id: "c-grep", name: "grep", args: { pattern: "needle" } },
        ])
      )[0];
      expect(grep.isError).toBe(false);
      expect(grep.content).toBe(
        [
          "Found 5 matches",
          "",
          "./docs/readme.md",
          "Line 1: needle docs",
          "",
          "./src/a.ts",
          "Line 1: const needle = 1;",
          "Line 3: const needleAgain = 3;",
          "",
          "./src/b.ts",
          "Line 1: needle here",
          "",
          "./src/nested/c.ts",
          "Line 1: needle nested",
        ].join("\n")
      );
      expect(grep.meta).toEqual({
        root: ".",
        total: 5,
        shown: 5,
        truncated: false,
        workspace: workspaceRoot,
      });
    } finally {
      harness.dispose();
    }
  });

  it("narrows grep results with the include glob through the registry", async () => {
    const harness = await createHarness();
    try {
      const session = await harness.sessions.createSession({ title: "include" });
      const grep = (
        await harness.registry.execute(session.sessionId, [
          {
            id: "c-grep-include",
            name: "grep",
            args: { pattern: "needle", include: "*.ts" },
          },
        ])
      )[0];
      expect(grep.isError).toBe(false);
      expect(grep.content).toContain("Found 4 matches");
      expect(grep.content).not.toContain("docs/readme.md");
      expect(grep.content).toContain("./src/a.ts");
      expect(grep.content).toContain("./src/nested/c.ts");
      expect(grep.meta?.total).toBe(4);
      expect(grep.meta?.shown).toBe(4);
      expect(grep.meta?.truncated).toBe(false);
    } finally {
      harness.dispose();
    }
  });

  it("surfaces capped results and truncation through the tool config", async () => {
    const harness = await createHarness({ maxResults: 2, maxMatches: 2 });
    try {
      const session = await harness.sessions.createSession({ title: "caps" });

      const glob = (
        await harness.registry.execute(session.sessionId, [
          { id: "c-glob-capped", name: "glob", args: { pattern: "**/*.ts" } },
        ])
      )[0];
      expect(glob.meta).toMatchObject({
        total: 3,
        shown: 2,
        truncated: true,
      });
      expect(glob.content).toContain(
        "(Showing 2 of 3 paths; narrow the pattern or path to see more.)"
      );

      const grep = (
        await harness.registry.execute(session.sessionId, [
          { id: "c-grep-capped", name: "grep", args: { pattern: "needle" } },
        ])
      )[0];
      expect(grep.meta).toMatchObject({
        total: 5,
        shown: 2,
        truncated: true,
      });
      expect(grep.content).toContain("Found 2 of 5 matches");
      expect(grep.content).toContain(
        "(Complete result truncated; narrow the pattern, path, or include to see more.)"
      );
    } finally {
      harness.dispose();
    }
  });

  it("rejects a path that escapes the workspace without reading outside", async () => {
    const harness = await createHarness();
    try {
      const session = await harness.sessions.createSession({ title: "escape" });
      const escaped = (
        await harness.registry.execute(session.sessionId, [
          {
            id: "c-escape",
            name: "glob",
            args: { pattern: "**/*.ts", path: "../" },
          },
        ])
      )[0];
      expect(escaped.isError).toBe(true);
      expect(escaped.error?.name).toBe("SearchPathEscapeError");
      expect(escaped.content).toContain("escapes the workspace root");
      expect(escaped.content).not.toContain("leak.ts");

      const direct = new GlobTool({
        workspaceRoot,
        backend: new RipgrepSearch({ cwd: workspaceRoot }),
      });
      const context: ToolExecutionContext = {
        sessionId: "escape-direct",
        workspaceRoot,
        workingDirectory: join(workspaceRoot, ".harness/sessions/escape-direct"),
      };
      await expect(
        direct.execute({ pattern: "**/*.ts", path: "../" }, context)
      ).rejects.toBeInstanceOf(HarnessError);
    } finally {
      harness.dispose();
    }
  });
});
