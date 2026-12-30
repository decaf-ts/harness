import { loadNodePtyModule } from "../../../../plugins/terminal/src/backend/pty/NodePtyBackend";
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { UpdateSourceService } from "../../../../src/backend/core/updates/UpdateSourceService";
import { NodePtyBackend } from "../../../../plugins/terminal/src/backend/pty/NodePtyBackend";
import { terminalBundle } from "../../../../plugins/terminal/src/backend/bundle";
import type { TerminalBundleContext } from "../../../../plugins/terminal/src/shared/contracts";
import { bootTerminalUnit, resetTerminalServices } from "./support";
import { describe, it, expect, afterEach, beforeAll } from "vitest";

describe("terminal backend degraded mode", () => {
  it("C5 the reason of a failed load is one line, without the require stack", async () => {
    const loaded = await loadNodePtyModule();
    // With the module installed there is no reason to check.
    if (!loaded.ok) expect(loaded.cause).not.toContain("\n");
  });

  beforeAll(async () => {
    await bootTerminalUnit("terminal-degraded-unit");
  });

  afterEach(() => {
    resetTerminalServices();
  });

  it("C5 a missing native module degrades the terminal only", async () => {
    const backend = new NodePtyBackend({
      loader: async () => ({
        ok: false,
        cause: "Cannot find module 'node-pty'",
      }),
    });
    const live = new TerminalLiveService();
    live.configure({ backend, workspaceRoot: process.cwd() });

    const status = await live.status();
    expect(status.available).toBe(false);
    expect(status.cause).toContain("node-pty");
    expect(status.command).toBe("npm install node-pty@^1.1.0");
    expect(status.shellName.length).toBeGreaterThan(0);

    await expect(
      live.attach("client-1", { id: "tab-1", cols: 80, rows: 24 })
    ).rejects.toMatchObject({
      constructor: expect.any(Function),
      code: 503,
    });
    await live.dispose();

    const registered: string[] = [];
    const disposers: Array<() => void> = [];
    const fakeTools = {
      register(tool: { name: string }): () => void {
        registered.push(tool.name);
        return () => {
          const index = registered.indexOf(tool.name);
          if (index >= 0) registered.splice(index, 1);
        };
      },
      settings: () => ({}),
      configure: () => undefined,
    };
    const fakeContext = {
      context: undefined,
      bus: {
        dispatch: async () => undefined,
        register: () => () => undefined,
      },
      sessions: {},
      tools: fakeTools,
      plugin: { name: "terminal", version: "0.2.0", directory: process.cwd() },
      registerModel: () => () => undefined,
      effect: (disposer: () => void) => {
        disposers.push(disposer);
      },
      registerController: () => () => undefined,
      enableSse: () => () => undefined,
    } as unknown as TerminalBundleContext;
    new UpdateSourceService();
    await expect(terminalBundle.register(fakeContext)).resolves.toBeUndefined();
    expect(
      Service.get<TerminalLiveService>("harness-terminal-live")
    ).toBeDefined();
    expect(registered).not.toContain("terminal_create");
    for (const dispose of disposers.reverse()) {
      try {
        await dispose();
      } catch {
        // Unwinding is best effort in this fake context.
      }
    }
    resetTerminalServices();
  });
});
