import { afterEach, beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import * as core from "../../../../../src/backend/core/llm/public";
import type { LlmRequest } from "@decaf-ts/harness/llm";
import { createCliGate } from "../../../src/cli/backend/CliGate";
import type { CliChunk, CliRequest, CliToolCall } from "../../../src/cli/backend/CliDriver";
import { KNOWN_CLIS } from "../../../src/cli/backend/drivers";
import { CLIS } from "../../../src/shared/clis";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import { fakePermissions, openBench, otherDriver, type CliBench } from "./support";

const CLI = join(__dirname, "../../../src/cli");

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sources(join(folder, entry.name)) : [join(folder, entry.name)]
  );
}

describe("the driver contract and the gate of any CLI", () => {
  let root: string;
  let cwd: string;
  let outside: string;
  let data: string;
  let home: string;
  let preset: string;
  let answer: () => Promise<boolean | { approved: boolean }>;
  let asked: Array<{ name: string; reason: string }>;
  let services: Record<string, unknown>;

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-cli-contract-")));
    cwd = join(root, "workspace");
    outside = join(root, "outside");
    data = join(cwd, "data");
    home = join(root, "home");
    for (const folder of [cwd, outside, data, home]) mkdirSync(folder, { recursive: true });
    writeFileSync(join(outside, "file"), "");
    symlinkSync(outside, join(cwd, "to-outside"));
    symlinkSync(data, join(cwd, "to-data"));
    symlinkSync(join(cwd, "loop"), join(cwd, "loop"));
  });

  beforeEach(() => {
    preset = "workspace-write";
    asked = [];
    answer = async () => true;
    services = {
      "harness-permissions": fakePermissions(() => preset),
      "harness-sandbox-policy": {
        resolve: ({ workspaceRoot }: { workspaceRoot: string }) => ({
          mode: DEFAULT_PERMISSION_PRESETS[preset].sandbox,
          workspaceRoot,
          protectedRoots: [data, home],
          persistenceRoot: data,
        }),
      },
      "harness-approval-broker": {
        request: ({ call, reason }: { call: { name: string }; reason: string }) => {
          asked.push({ name: call.name, reason });
          return answer();
        },
      },
    };
  });

  const guard = () => createCliGate({ sessionId: "s-1", cwd, core, lookup: (name) => services[name] });
  const write = (fields: Partial<CliToolCall>): Promise<{ allowed: boolean; message?: string }> =>
    guard().gate({
      id: "t-1",
      name: "apply_patch",
      input: {},
      access: "write",
      ...fields,
    });
  const command = (fields: Partial<CliToolCall> = {}) =>
    guard().gate({
      id: "t-2",
      name: "shell",
      input: { command: "ls" },
      access: "command",
      ...fields,
    });
  const did = async (decision: () => Promise<{ allowed: boolean }>) => {
    const before = asked.length;
    const { allowed } = await decision();
    if (asked.length > before) return "ask";
    return allowed ? "allow" : "deny";
  };

  it("[C1] refuses the whole write", async () => {
    for (const name of ["ask", "workspace-write", "auto", "danger-full-access"]) {
      preset = name;
      for (const [label, paths, offending] of [
        ["data", [join(cwd, "a"), join(data, "b")], join(data, "b")],
        ["link to data", [join(cwd, "a"), join(cwd, "to-data", "file")], join(data, "file")],
        ["relative", [join(cwd, "a"), "relative/b"], "relative/b"],
        ["dot dot", [join(cwd, "a"), `${cwd}/to-outside/../file`], `${cwd}/to-outside/../file`],
      ] as const) {
        let verdict: { allowed: boolean; message?: string } | undefined;
        expect([name, label, await did(async () => (verdict = await write({ paths: [...paths] })))]).toEqual([
          name,
          label,
          "deny",
        ]);
        expect([name, label, verdict!.message]).toEqual([
          name,
          label,
          expect.stringContaining(offending),
        ]);
        expect(asked).toEqual([]);
      }
      // One path, the old shape, is refused the same way.
      const single = await write({ path: join(data, "b") });
      expect(single.allowed).toBe(false);
      expect(single.message).toContain(join(data, "b"));
      expect(asked).toEqual([]);
    }
  });

  it("[C2] asks once for every place", async () => {
    const moving = join(cwd, "moving");
    symlinkSync(join(outside, "shown"), moving);
    preset = "workspace-write";
    const moved = await did(() =>
      write({ paths: [join(outside, "new"), moving] })
    );
    expect(moved).toBe("ask");
    expect(asked).toHaveLength(1);
    expect(asked[0].reason).toContain(join(outside, "new"));
    expect(asked[0].reason).toContain(join(outside, "shown"));
    expect(asked[0].reason).toContain("through the link in");
    // The link leads elsewhere when the person answers.
    asked = [];
    answer = async () => {
      rmSync(moving);
      symlinkSync(join(outside, "other"), moving);
      return true;
    };
    const refused = await write({ paths: [join(outside, "new"), moving] });
    expect(asked).toHaveLength(1);
    expect(refused.allowed).toBe(false);
    expect(refused.message).toContain("no longer leads");
    rmSync(moving);
  });

  it("[C3] applies the mode", async () => {
    const inside = { path: join(cwd, "new", "file"), byMode: true as const };
    for (const name of ["workspace-write", "auto", "danger-full-access"]) {
      preset = name;
      expect([name, await did(() => write(inside))]).toEqual([name, "allow"]);
      expect(asked).toEqual([]);
    }
    for (const name of ["ask", "read-only"]) {
      preset = name;
      expect([name, await did(() => write(inside))]).toEqual([name, "ask"]);
      expect(asked).toHaveLength(1);
      asked = [];
    }
    // A link inside the workspace that leads out is still asked about.
    preset = "workspace-write";
    expect(
      await did(() => write({ path: join(cwd, "to-outside", "new"), byMode: true }))
    ).toBe("ask");
    expect(asked).toHaveLength(1);
    expect(asked[0].reason).toContain(join(outside, "new"));
  });

  it("[C4] still asks for a command", async () => {
    preset = "workspace-write";
    expect(await did(() => command({ byMode: true }))).toBe("ask");
    expect(asked).toHaveLength(1);
    expect(asked[0].reason).toContain("Run a command without isolation");
    preset = "danger-full-access";
    expect(await did(() => command({ byMode: true }))).toBe("allow");
  });

  it("[C7] names a CLI in one list", () => {
    expect(KNOWN_CLIS.map(({ driver, label }) => [driver.id, label])).toEqual(
      CLIS.map(({ id, label }) => [id, label])
    );
    const naming = sources(CLI)
      .filter((path) => path.endsWith(".ts") && !path.endsWith(".spec.ts"))
      .filter((path) => /claude|codex/i.test(readFileSync(path, "utf8")))
      .map((path) => relative(CLI, path))
      .filter(
        (path) =>
          !path.startsWith(join("backend", "claude")) && !path.startsWith(join("backend", "codex"))
      );
    expect(naming).toEqual([join("backend", "drivers.ts")]);
    const onboarding = readFileSync(
      join(__dirname, "../../../src/ui/services/onboarding.service.ts"),
      "utf8"
    );
    expect(onboarding).toMatch(/from\s+["']\.\.\/\.\.\/shared\/clis["']/);
    expect(onboarding).not.toMatch(/claude|codex/i);
  });
});

describe("the folders a driver must not write", () => {
  let bench: CliBench | undefined;
  let seen: CliRequest[];
  let preset: string;
  let links: { dataLink: string; dataReal: string; homeLink: string; homeReal: string };

  beforeEach(() => {
    seen = [];
    preset = "workspace-write";
  });

  afterEach(async () => {
    await bench?.close();
    bench = undefined;
  });

  const open = async (): Promise<void> => {
    bench = await openBench([
      {
        label: "Other",
        driver: otherDriver({
          async *turn(request): AsyncGenerator<CliChunk> {
            seen.push(request);
            yield { type: "text", text: request.prompt };
            yield { type: "usage", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
          },
        }),
      },
    ]);
    const root = realpathSync(bench.root);
    const workspace = join(root, "workspace");
    const dataReal = join(root, "data");
    const homeReal = join(root, "home");
    for (const folder of [workspace, dataReal, homeReal]) mkdirSync(folder, { recursive: true });
    const dataLink = join(root, "data-link");
    const homeLink = join(root, "home-link");
    symlinkSync(dataReal, dataLink);
    symlinkSync(homeReal, homeLink);
    links = { dataLink, dataReal, homeLink, homeReal };
    bench.service.conversations.lookup = (name) =>
      ({
        "harness-sessions": { getSession: async () => ({ workspaceId: "w-1" }) },
        "harness-workspace-registry": { requireRoot: async () => workspace },
        "harness-permissions": fakePermissions(() => preset),
        "harness-sandbox-policy": {
          resolve: () => ({
            mode: DEFAULT_PERMISSION_PRESETS[preset].sandbox,
            workspaceRoot: workspace,
            protectedRoots: [homeLink],
            persistenceRoot: dataLink,
          }),
        },
        "harness-approval-broker": { request: async () => true },
      })[name];
    await bench.service.update("other", { on: true });
  };

  const send = async (): Promise<void> => {
    const request: LlmRequest = {
      sessionId: "s-1",
      model: "small",
      messages: [{ id: "u-1", role: "user", content: "hello" }],
    };
    for await (const _ of bench!.service.conversations.turn("other", request)) void _;
  };

  it("[C6] gives the driver the protected folders", async () => {
    await open();
    await send();
    expect(seen).toHaveLength(1);
    expect([...seen[0].protectedFolders!].sort()).toEqual(
      [links.dataReal, links.homeReal].sort()
    );
    preset = "danger-full-access";
    seen = [];
    await send();
    expect(seen).toHaveLength(1);
    expect(seen[0].protectedFolders).toEqual([links.dataReal]);
  });
});
