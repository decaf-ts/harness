import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@decaf-ts/logging";
import { McpError } from "@decaf-ts/integrations";
import {
  connectorFailureMessage,
  loadPackagedMcpModule,
  registerMcpBundle,
  type McpConnectorFailure,
  type McpModuleLike,
  type McpModuleLoader,
  type McpServerConfigLike,
  type McpServerViewLike,
} from "../../../../src/backend/core/tools/McpToolBridge";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { removeDir, sleep, tempDir } from "../tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

const FIXTURE = join(
  process.cwd(),
  "tests/integration/core/mcp/fixtures/mcp-server.cjs"
);

function registry(): ToolRegistry {
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: process.cwd(),
    maxConcurrent: 1,
  });
  return tools;
}

function serverConfig(
  serverName: string,
  extra: Record<string, unknown> = {}
): McpServerConfigLike {
  return {
    transport: "stdio",
    serverName,
    command: process.execPath,
    args: [],
    startupTimeoutMs: 15_000,
    ...extra,
  };
}

/** A manager fake that records failed views the way the packaged manager does. */
function failingLoader(errors: Record<string, unknown>): McpModuleLoader {
  return async () => {
    const views = new Map<string, McpServerViewLike>();
    class FakeManager {
      async addServer(config: McpServerConfigLike): Promise<McpServerViewLike> {
        const error = errors[config.serverName];
        if (error !== undefined) {
          views.set(config.serverName, {
            name: config.serverName,
            transport: config.transport,
            enabled: true,
            status: {
              state: "failed",
              toolCount: 0,
              lastError: error instanceof Error ? error.message : String(error),
            },
          });
          throw error;
        }
        const view: McpServerViewLike = {
          name: config.serverName,
          transport: config.transport,
          enabled: true,
          status: { state: "connected", toolCount: 0 },
        };
        views.set(config.serverName, view);
        return view;
      }
      async removeServer(): Promise<void> {}
      async enableServer(): Promise<McpServerViewLike> {
        return {} as McpServerViewLike;
      }
      async disableServer(): Promise<McpServerViewLike> {
        return {} as McpServerViewLike;
      }
      async restartServer(): Promise<McpServerViewLike> {
        return {} as McpServerViewLike;
      }
      listServers(): McpServerViewLike[] {
        return [...views.values()];
      }
      getServer(name: string): McpServerViewLike | undefined {
        return views.get(name);
      }
      listTools(): [] {
        return [];
      }
      async callTool(): Promise<{}> {
        return {};
      }
      async dispose(): Promise<void> {}
    }
    return {
      McpManager: FakeManager as unknown as McpModuleLike["McpManager"],
    };
  };
}

function captureLogs(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map(
    (method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map((value) => String(value)).join(" "));
      })
  );
  return {
    lines,
    restore: () => {
      for (const spy of spies) spy.mockRestore();
    },
  };
}

describe("session info service (unit)", () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length) {
      await cleanups.pop()!();
    }
  });

  it("C1 a connector that fails does not stop the next", async () => {
    const tools = registry();
    const bundle = registerMcpBundle(tools, {
      configs: [
        serverConfig("dead", {
          args: ["-e", "process.exit(1)"],
          startupTimeoutMs: 10_000,
        }),
        serverConfig("echo", {
          args: [FIXTURE],
          env: { MCP_FIXTURE_ID: "echo" },
          toolCallTimeoutMs: 15_000,
        }),
      ],
      loader: loadPackagedMcpModule,
    });
    cleanups.push(() => bundle.dispose());

    const starting = bundle.connectors();
    expect(starting.connectors.map((connector) => connector.state)).toEqual([
      "connecting",
      "connecting",
    ]);

    await bundle.ready;
    const answer = bundle.connectors();
    expect(
      answer.connectors.map((connector) => [connector.name, connector.state])
    ).toEqual([
      ["dead", "failed"],
      ["echo", "connected"],
    ]);
    expect(answer.connectors[0].reason).toBe("connection");
    expect(tools.has("mcp__echo__echo")).toBe(true);
    expect(bundle.lastError()).toBeDefined();
  });

  it("C2 every failure has a reason of the list", async () => {
    const tools = registry();
    const errors: Record<string, unknown> = {
      timeout: new McpError("MCP_TIMEOUT", "request timed out"),
      connection: new McpError("MCP_CONNECTION_ERROR", "server exited"),
      protocol: new McpError("MCP_PROTOCOL_ERROR", "invalid initialize result"),
      refused: new McpError(
        "MCP_CONNECTION_ERROR",
        "MCP HTTP server responded 401: bad token"
      ),
      forbidden: new McpError(
        "MCP_CONNECTION_ERROR",
        "MCP HTTP server responded 403: forbidden"
      ),
      odd: new McpError("MCP_CANCELLED", "cancelled"),
      other: new Error("something else"),
    };
    const names = Object.keys(errors);
    const bundle = registerMcpBundle(tools, {
      configs: names.map((name) => serverConfig(name)),
      loader: failingLoader(errors),
    });
    cleanups.push(() => bundle.dispose());
    await bundle.ready;
    const byName = new Map(
      bundle.connectors().connectors.map((connector) => [connector.name, connector])
    );
    expect(byName.get("timeout")).toEqual({
      name: "timeout",
      state: "failed",
      reason: "timeout",
    });
    expect(byName.get("connection")?.reason).toBe("connection");
    expect(byName.get("protocol")?.reason).toBe("protocol");
    expect(byName.get("refused")).toEqual({
      name: "refused",
      state: "failed",
      reason: "refused",
      status: 401,
    });
    expect(byName.get("forbidden")).toEqual({
      name: "forbidden",
      state: "failed",
      reason: "refused",
      status: 403,
    });
    expect(byName.get("odd")?.reason).toBe("unknown");
    expect(byName.get("other")?.reason).toBe("unknown");
    for (const connector of byName.values()) {
      expect([
        "timeout",
        "connection",
        "protocol",
        "refused",
        "unavailable",
        "unknown",
      ]).toContain(connector.reason);
    }

    const unavailableTools = registry();
    const unavailable = registerMcpBundle(unavailableTools, {
      configs: [serverConfig("missing")],
      loader: async () => {
        throw new Error("package unavailable");
      },
    });
    cleanups.push(() => unavailable.dispose());
    await unavailable.ready.catch(() => undefined);
    expect(unavailable.connectors()).toEqual({
      connectors: [{ name: "missing", state: "failed", reason: "unavailable" }],
    });
  });

  it("C3 neither the answer nor the log holds a secret", async () => {
    const token = `secret-token-${randomUUID()}`;
    const address = `https://mcp.example.invalid/${token}`;
    const command = `/opt/mcp/${token}/server`;
    const config = serverConfig("leaky", {
      transport: "streamable-http",
      url: address,
      headers: { authorization: `Bearer ${token}` },
      env: { MCP_TOKEN: token },
      args: ["--token", token],
      command,
    });
    const error = new McpError(
      "MCP_CONNECTION_ERROR",
      `request to ${address} failed for ${token} (${command})`
    );
    const tools = registry();
    const capture = captureLogs();
    const bundle = registerMcpBundle(tools, {
      configs: [config],
      loader: failingLoader({ leaky: error }),
      onFailure: (failure: McpConnectorFailure) => {
        Logging.for("HarnessBaseBundle").error(connectorFailureMessage(failure));
      },
    });
    cleanups.push(() => bundle.dispose());
    try {
      await bundle.ready;
      const answer = JSON.stringify(bundle.connectors());
      const logged = capture.lines.join("\n");
      for (const secret of [token, address, command]) {
        expect(answer).not.toContain(secret);
        expect(logged).not.toContain(secret);
      }
      expect(capture.lines).toHaveLength(1);
      expect(capture.lines[0]).toContain("leaky");
      expect(capture.lines[0]).toContain("connection");
    } finally {
      capture.restore();
    }
  });

  it("C4 a connector that is off never starts", async () => {
    const dir = await tempDir("harness-mcp-off-");
    cleanups.push(() => removeDir(dir));
    const marker = join(dir, "started");
    const tools = registry();
    const script = `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "x")`;
    const bundle = registerMcpBundle(tools, {
      configs: [
        serverConfig("off", {
          args: ["-e", script],
          enabled: false,
        }),
      ],
      loader: loadPackagedMcpModule,
    });
    cleanups.push(() => bundle.dispose());
    await bundle.ready;
    expect(bundle.connectors()).toEqual({
      connectors: [{ name: "off", state: "off" }],
    });
    await sleep(150);
    expect(await readFile(marker, "utf8").catch(() => undefined)).toBeUndefined();
  });

  it("C5 a setting that is not valid is said", async () => {
    const tools = registry();
    const capture = captureLogs();
    const bundle = registerMcpBundle(tools, {
      env: { HARNESS__MCP__SERVERS: "{" },
      loader: loadPackagedMcpModule,
      onFailure: (failure) => {
        Logging.for("HarnessBaseBundle").error(connectorFailureMessage(failure));
      },
    });
    cleanups.push(() => bundle.dispose());
    try {
      await bundle.ready.catch(() => undefined);
      expect(bundle.connectors()).toEqual({
        connectors: [],
        failed: "configuration",
      });
      expect(capture.lines).toHaveLength(1);
      expect(capture.lines[0]).not.toContain("{");
    } finally {
      capture.restore();
    }
  });
});
