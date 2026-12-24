import "reflect-metadata";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  McpToolBridge,
  loadPackagedMcpModule,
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
