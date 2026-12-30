import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  McpToolBridge,
  loadPackagedMcpModule,
  registerMcpBundle,
  type McpManagerLike,
  type McpModuleLike,
} from "../../../../src/backend/core/tools/McpToolBridge";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const FIXTURE = path.join(__dirname, "fixtures", "mcp-server.cjs");

describe("MCP tool bridge across the ToolRegistry guard pipeline", () => {
  const workspaceRoot = process.cwd();

  let McpManagerCtor: McpModuleLike["McpManager"];
  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let manager: McpManagerLike | undefined;
  let bridge: McpToolBridge | undefined;
  let sessionId: string;

  beforeAll(async () => {
    ({ McpManager: McpManagerCtor } = await loadPackagedMcpModule());
  });

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-mcp-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const session = await sessions.createSession({ title: "mcp-guard" });
    sessionId = session.sessionId;

    manager = new McpManagerCtor();
    bridge = new McpToolBridge(registry, manager);
  });

  afterEach(async () => {
    if (bridge) {
      await bridge.dispose();
      bridge = undefined;
      manager = undefined;
    } else if (manager) {
      await manager.dispose?.();
      manager = undefined;
    }
    bus.clear();
  });

  async function registerEchoServer(): Promise<void> {
    await bridge!.addServer({
      transport: "stdio",
      serverName: "echo",
      command: process.execPath,
      args: [FIXTURE],
      env: { MCP_FIXTURE_ID: "echo" },
      startupTimeoutMs: 15_000,
      toolCallTimeoutMs: 15_000,
    });
  }

  it("auto guard allows the MCP tool and appends a tool/result event", async () => {
    await registerEchoServer();

    expect(
      bridge!.listRegistered().map((tool) => tool.publicName)
    ).toContain("mcp__echo__echo");

    const [result] = await registry.execute(sessionId, [
      { id: "mcp-call-auto", name: "mcp__echo__echo", args: { text: "hello" } },
    ]);

    expect(result.isError).toBe(false);
    expect(result.content).toContain("echo:");
    expect(result.content).toContain("hello");

    const events = (await sessions.history(sessionId)).filter(
      (event) => event.type === "tool/result"
    );
    expect(events).toHaveLength(1);
    expect((events[0].payload as any).result.isError).toBe(false);
    expect((events[0].payload as any).result.content).toContain("hello");
  });

  it("starts a configured stdio MCP server with the filtered environment and its configured entries", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "harness-mcp-env-"));
    const envFile = path.join(dir, "env.json");
    const saved = {
      FAKE_API_KEY: process.env.FAKE_API_KEY,
      DATABASE_URL: process.env.DATABASE_URL,
      HARNESS__X: process.env.HARNESS__X,
    };
    process.env.FAKE_API_KEY = "fake-provider-key";
    process.env.DATABASE_URL = "postgres://user:fake@db/app";
    process.env.HARNESS__X = "fake-internal";
    const bundle = registerMcpBundle(registry, {
      configs: [
        {
          transport: "stdio",
          serverName: "env",
          command: process.execPath,
          args: [FIXTURE],
          env: {
            MCP_FIXTURE_ID: "env",
            MCP_FIXTURE_ENV_FILE: envFile,
            MCP_EXPLICIT_TOKEN: "mcp-config-token",
          },
          startupTimeoutMs: 15_000,
        },
      ],
      loader: loadPackagedMcpModule,
    });
    try {
      await bundle.ready;
      expect(bundle.lastError()).toBeUndefined();
      const seen = JSON.parse(await readFile(envFile, "utf8")) as Record<string, string>;
      expect(seen.FAKE_API_KEY).toBeUndefined();
      expect(seen.HARNESS__X).toBeUndefined();
      expect(seen.DATABASE_URL).toBe("postgres://user:fake@db/app");
      expect(seen.PATH).toBeTruthy();
      expect(seen.HOME).toBeTruthy();
      expect(seen.MCP_EXPLICIT_TOKEN).toBe("mcp-config-token");
      expect(readFileSync(envFile, "utf8")).toContain("MCP_EXPLICIT_TOKEN");
    } finally {
      bundle.dispose();
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("never guard denies the MCP tool with APPROVAL_REJECTED", async () => {
    await registerEchoServer();
    registry.configure({
      guardMode: "never",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });

    const [result] = await registry.execute(sessionId, [
      {
        id: "mcp-call-never",
        name: "mcp__echo__echo",
        args: { text: "should-not-run" },
      },
    ]);

    expect(result.isError).toBe(true);
    expect(result.error?.code).toBe("APPROVAL_REJECTED");
    expect(result.content).not.toContain("echo:");
    expect(result.content).not.toContain("should-not-run");

    const events = (await sessions.history(sessionId)).filter(
      (event) => event.type === "tool/result"
    );
    expect(events).toHaveLength(1);
    expect((events[0].payload as any).result.isError).toBe(true);
    expect((events[0].payload as any).result.error.code).toBe(
      "APPROVAL_REJECTED"
    );
  });
});
