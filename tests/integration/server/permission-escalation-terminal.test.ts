import "reflect-metadata";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-escalation-term-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__SANDBOX__MODE;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: the terminal approval of a wider call", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "permission-escalation-terminal" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-terminal"],
    });
    base = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  it("says it runs without isolation and shows what really runs", async () => {
    const id = String(
      (await postJson<Record<string, any>>(`${base}/sessions`, {})).body.sessionId
    );
    const bus = await libService<any>("harness-event-bus");
    const dispose = bus.register("tools/pre-execute", "bail", (payload: any) => {
      payload.ask = { reason: "a hook asks" };
      return undefined;
    });
    const args = {
      argv: ["mkdir", "wider"],
      cwd: workspaceRoot,
      command: "ls",
      sandbox_permissions: "danger-full-access",
      justification: "needed",
    };
    const call = registry.execute(id, [{ id: "wider", name: "shell", args }]);
    try {
      let asked: any;
      for (let attempt = 0; attempt < 100 && !asked; attempt += 1) {
        [asked] = (
          await request<any[]>(`${base}/terminal/interactions?sessionId=${id}`)
        ).body;
        if (!asked) await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const interactions = await libService<any>(
        "harness-terminal-interactions"
      );
      await interactions.submit(asked.id, { answer: { approved: false } });
      expect(asked.payload.arguments).toEqual(args);
      expect(asked.payload.reason).toContain("without isolation");
      expect(asked.payload.reason).toContain("a hook asks");
      expect((await call)[0].isError).toBe(true);
      expect(existsSync(join(workspaceRoot, "wider"))).toBe(false);
    } finally {
      dispose();
    }
  });
});
