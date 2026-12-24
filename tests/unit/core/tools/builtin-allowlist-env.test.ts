import "reflect-metadata";
import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";

const SHELL_ALLOWLIST_ENV = "HARNESS__TOOLS__SHELL__ALLOWED_COMMANDS";
const WEB_ALLOWLIST_ENV = "HARNESS__TOOLS__WEB_FETCH__ALLOWLIST";

const MANAGED_ENV = [SHELL_ALLOWLIST_ENV, WEB_ALLOWLIST_ENV];
const originalEnv = new Map<string, string | undefined>();

type ToolRegistryModule =
  typeof import("../../../../src/backend/core/tools/ToolRegistry");
type BuiltinModule = typeof import("../../../../src/backend/core/tools/builtin/index");

async function loadFreshModules(): Promise<{
  tools: ToolRegistryModule;
  builtins: BuiltinModule;
}> {
  vi.resetModules();
  return {
    tools: await import("../../../../src/backend/core/tools/ToolRegistry"),
    builtins: await import("../../../../src/backend/core/tools/builtin/index"),
  };
}

function restoreManagedEnv(): void {
  for (const key of MANAGED_ENV) {
    const value = originalEnv.get(key);
    if (typeof value === "undefined") delete process.env[key];
    else process.env[key] = value;
  }
}

beforeAll(() => {
  for (const key of MANAGED_ENV) {
    originalEnv.set(key, process.env[key]);
  }
});

afterEach(() => {
  restoreManagedEnv();
  vi.resetModules();
});

describe("built-in tool registration normalizes accumulated env arrays", () => {
  it("registers an iterable shell allowlist from the default accumulated environment", async () => {
    delete process.env[SHELL_ALLOWLIST_ENV];
    delete process.env[WEB_ALLOWLIST_ENV];

    const { tools, builtins } = await loadFreshModules();
    const registry = new tools.ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });

    const dispose = builtins.registerBuiltinTools(registry);
    try {
      const shell = registry.get("shell") as unknown as {
        config: { allowedCommands: unknown };
      };
      const allowedCommands = shell.config.allowedCommands;

      expect(() => new Set(allowedCommands as Iterable<string>)).not.toThrow();
      expect(Array.from(allowedCommands as Iterable<string>)).toEqual(
        tools.DefaultHarnessToolsEnvironment.harness.tools.shell.allowedCommands
      );

      const webFetch = registry.get("web_fetch") as unknown as {
        allowlist: unknown;
      };
      expect(() => new Set(webFetch.allowlist as Iterable<string>)).not.toThrow();
      expect(Array.isArray(webFetch.allowlist)).toBe(true);
    } finally {
      dispose();
    }
  });

  it("registers iterable normalized lists from comma-separated env overrides", async () => {
    process.env[SHELL_ALLOWLIST_ENV] = " node, echo ";
    process.env[WEB_ALLOWLIST_ENV] = "example.com, api.example.com";

    const { tools, builtins } = await loadFreshModules();
    expect(() =>
      new Set(tools.HarnessToolsEnvironment.harness.tools.shell.allowedCommands)
    ).not.toThrow();

    const registry = new tools.ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });

    const dispose = builtins.registerBuiltinTools(registry);
    try {
      const shell = registry.get("shell") as unknown as {
        config: { allowedCommands: unknown };
      };
      const allowedCommands = shell.config.allowedCommands as Iterable<string>;

      expect(() => new Set(allowedCommands)).not.toThrow();
      expect(Array.from(allowedCommands)).toEqual(["node", "echo"]);

      const webFetch = registry.get("web_fetch") as unknown as {
        allowlist: unknown;
      };
      const allowlist = webFetch.allowlist as Iterable<string>;

      expect(() => new Set(allowlist)).not.toThrow();
      expect(Array.from(allowlist)).toEqual(["example.com", "api.example.com"]);
    } finally {
      dispose();
    }
  });
});
