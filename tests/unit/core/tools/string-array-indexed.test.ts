import "reflect-metadata";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { installReporter, newReport, submitReport } from "./support";
import { describe, beforeEach, afterEach, vi } from "vitest";

/**
 * SAA-1883 regression: the tools env arrays (`shell.allowedCommands` and
 * `webFetch.allowlist`) must be read through the same direct-index
 * enumeration used by `envStringArray`. The environment array proxy reports
 * `Array.isArray(proxy) === true`, so `slice`, spread, and `for..of` all see
 * the seeded default and hide indexed runtime overrides.
 *
 * Every indexed/comma key is removed before and after each step, and modules
 * are re-imported after the env is set so the immutable
 * `HarnessToolsEnvironment` snapshot observes it.
 */
const SHELL_KEY = "HARNESS__TOOLS__SHELL__ALLOWED_COMMANDS";
const WEB_KEY = "HARNESS__TOOLS__WEB_FETCH__ALLOWLIST";

const MANAGED_KEYS = [
  SHELL_KEY,
  WEB_KEY,
  `${SHELL_KEY}__0`,
  `${SHELL_KEY}__1`,
  `${SHELL_KEY}__15`,
  `${WEB_KEY}__0`,
  `${WEB_KEY}__1`,
] as const;

interface LoadedTools {
  HarnessToolsEnvironment: typeof import("../../../../src/backend/core/tools/ToolRegistry").HarnessToolsEnvironment;
  DefaultHarnessToolsEnvironment: typeof import("../../../../src/backend/core/tools/ToolRegistry").DefaultHarnessToolsEnvironment;
  ToolRegistry: typeof import("../../../../src/backend/core/tools/ToolRegistry").ToolRegistry;
  registerBuiltinTools: typeof import("../../../../src/backend/core/tools/builtin/index").registerBuiltinTools;
  ShellTool: typeof import("../../../../src/backend/core/tools/builtin/index").ShellTool;
  WebFetchTool: typeof import("../../../../src/backend/core/tools/builtin/index").WebFetchTool;
  normalizeStringArray: typeof import("../../../../src/backend/core/tools/string-array").normalizeStringArray;
}

function clearOverrides(): void {
  for (const key of MANAGED_KEYS) delete process.env[key];
}

async function loadTools(): Promise<LoadedTools> {
  vi.resetModules();
  const registry = await import("../../../../src/backend/core/tools/ToolRegistry");
  const builtins = await import("../../../../src/backend/core/tools/builtin/index");
  const strings = await import("../../../../src/backend/core/tools/string-array");
  return {
    HarnessToolsEnvironment: registry.HarnessToolsEnvironment,
    DefaultHarnessToolsEnvironment: registry.DefaultHarnessToolsEnvironment,
    ToolRegistry: registry.ToolRegistry,
    registerBuiltinTools: builtins.registerBuiltinTools,
    ShellTool: builtins.ShellTool,
    WebFetchTool: builtins.WebFetchTool,
    normalizeStringArray: strings.normalizeStringArray,
  };
}

function shellConfigOf(tool: unknown): {
  allowedCommands: unknown;
} {
  return (tool as { config: { allowedCommands: unknown } }).config;
}

function webAllowlistOf(tool: unknown): unknown {
  return (tool as { allowlist: unknown }).allowlist;
}

describe("tools env array direct-index normalization (SAA-1883 regression)", () => {
  const reporter = installReporter("unit-tools-env-string-array-indexed");

  beforeEach(clearOverrides);
  afterEach(clearOverrides);

  void itReportsOnFailure(
    "STEP 1 - SHELL__ALLOWED_COMMANDS__0 replaces index 0 and preserves the seeded defaults",
    async () => {
      const report = newReport();
      process.env[`${SHELL_KEY}__0`] = "custom-shell";

      const {
        HarnessToolsEnvironment,
        DefaultHarnessToolsEnvironment,
        normalizeStringArray,
      } = await loadTools();

      const proxy = HarnessToolsEnvironment.harness.tools.shell.allowedCommands;
      const defaults =
        DefaultHarnessToolsEnvironment.harness.tools.shell.allowedCommands;
      const observed = normalizeStringArray(proxy);

      report.assertToBe(15, defaults.length, "seeded default command count");
      report.assertToBe(
        true,
        Array.isArray(proxy),
        "the env proxy still reports Array.isArray true (branch must not rely on it)"
      );
      report.assertToEqual(
        ["custom-shell", ...defaults.slice(1)],
        observed,
        "index 0 replaced while the remaining seeded defaults are preserved"
      );
      report.assertToBe("custom-shell", observed[0], "indexed index 0");
      report.assertToBe("npm", observed[1], "seeded index 1 preserved");

      await submitReport(reporter, report, {
        status: 200,
        data: { observed, defaults },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - WEB_FETCH__ALLOWLIST__0 yields the indexed host from an empty default",
    async () => {
      const report = newReport();
      process.env[`${WEB_KEY}__0`] = "example.com";

      const { HarnessToolsEnvironment, normalizeStringArray } =
        await loadTools();

      const proxy = HarnessToolsEnvironment.harness.tools.webFetch.allowlist;
      const observed = normalizeStringArray(proxy);

      report.assertToBe(
        true,
        Array.isArray(proxy),
        "the env proxy still reports Array.isArray true (branch must not rely on it)"
      );
      report.assertToEqual(
        ["example.com"],
        observed,
        "index 0 observed from an empty seeded default"
      );

      await submitReport(reporter, report, { status: 200, data: { observed } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - unset keys keep the shell and web-fetch defaults",
    async () => {
      const report = newReport();
      const {
        HarnessToolsEnvironment,
        DefaultHarnessToolsEnvironment,
        normalizeStringArray,
      } = await loadTools();

      const shell = normalizeStringArray(
        HarnessToolsEnvironment.harness.tools.shell.allowedCommands
      );
      const web = normalizeStringArray(
        HarnessToolsEnvironment.harness.tools.webFetch.allowlist
      );

      report.assertToEqual(
        DefaultHarnessToolsEnvironment.harness.tools.shell.allowedCommands,
        shell,
        "unset shell allowlist keeps the 15 seeded defaults"
      );
      report.assertToBe(15, shell.length, "unset shell default count");
      report.assertToEqual([], web, "unset web-fetch allowlist stays empty");

      await submitReport(reporter, report, {
        status: 200,
        data: { shell, web },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - comma form still splits both tools keys",
    async () => {
      const report = newReport();
      process.env[SHELL_KEY] = " node, echo ";
      process.env[WEB_KEY] = "example.com, api.example.com";

      const { HarnessToolsEnvironment, normalizeStringArray } =
        await loadTools();

      const shell = normalizeStringArray(
        HarnessToolsEnvironment.harness.tools.shell.allowedCommands
      );
      const web = normalizeStringArray(
        HarnessToolsEnvironment.harness.tools.webFetch.allowlist
      );

      report.assertToEqual(
        ["node", "echo"],
        shell,
        "comma form still splits the shell allowlist"
      );
      report.assertToEqual(
        ["example.com", "api.example.com"],
        web,
        "comma form still splits the web-fetch allowlist"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { shell, web },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - undefined/null/empty inputs stay empty and plain arrays still coerce",
    async () => {
      const report = newReport();
      const { normalizeStringArray } = await loadTools();

      report.assertToEqual([], normalizeStringArray(undefined), "undefined");
      report.assertToEqual([], normalizeStringArray(null), "null");
      report.assertToEqual([], normalizeStringArray(""), "empty string");
      report.assertToEqual(
        ["a", "2"],
        normalizeStringArray(["a", 2]),
        "plain arrays coerce entries to strings"
      );
      report.assertToEqual(
        ["p", "q"],
        normalizeStringArray({ 0: "p", 1: "q", length: Number.NaN }),
        "indexed objects ignore a bound length and stop at the first undefined"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - ShellTool and WebFetchTool constructors normalize the raw indexed proxy",
    async () => {
      const report = newReport();
      process.env[`${SHELL_KEY}__0`] = "custom-shell";
      process.env[`${WEB_KEY}__0`] = "example.com";

      const {
        HarnessToolsEnvironment,
        DefaultHarnessToolsEnvironment,
        ShellTool,
        WebFetchTool,
        normalizeStringArray,
      } = await loadTools();

      const shell = new ShellTool({
        workspaceRoot: process.cwd(),
        allowedCommands:
          HarnessToolsEnvironment.harness.tools.shell.allowedCommands,
      });
      const web = new WebFetchTool({
        allowlist: HarnessToolsEnvironment.harness.tools.webFetch.allowlist,
      });

      const defaults =
        DefaultHarnessToolsEnvironment.harness.tools.shell.allowedCommands;
      const shellCommands = normalizeStringArray(
        shellConfigOf(shell).allowedCommands
      );
      const webAllowlist = normalizeStringArray(webAllowlistOf(web));

      report.assertToEqual(
        ["custom-shell", ...defaults.slice(1)],
        shellCommands,
        "ShellTool constructor observes indexed index 0"
      );
      report.assertToEqual(
        ["example.com"],
        webAllowlist,
        "WebFetchTool constructor observes indexed index 0"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { shellCommands, webAllowlist },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - registerBuiltinTools observes indexed overrides and web_fetch admits the indexed host",
    async () => {
      const report = newReport();
      process.env[`${SHELL_KEY}__0`] = "custom-shell";
      process.env[`${WEB_KEY}__0`] = "127.0.0.1";

      const {
        DefaultHarnessToolsEnvironment,
        ToolRegistry,
        registerBuiltinTools,
        normalizeStringArray,
      } = await loadTools();

      const registry = new ToolRegistry();
      registry.configure({
        guardMode: "auto",
        workspaceRoot: process.cwd(),
        maxConcurrent: 1,
      });
      const dispose = registerBuiltinTools(registry);

      const server: Server = createServer((_request, response) => {
        response.writeHead(200, { "content-type": "text/plain" });
        response.end("indexed-allowlist-ok");
      });

      try {
        const shell = registry.get("shell");
        const webFetch = registry.get("web_fetch");
        const defaults =
          DefaultHarnessToolsEnvironment.harness.tools.shell.allowedCommands;
        const shellCommands = normalizeStringArray(
          shellConfigOf(shell).allowedCommands
        );
        const webAllowlist = normalizeStringArray(
          webAllowlistOf(webFetch)
        );

        report.assertToEqual(
          ["custom-shell", ...defaults.slice(1)],
          shellCommands,
          "registered ShellTool.config.allowedCommands observes index 0"
        );
        report.assertToEqual(
          ["127.0.0.1"],
          webAllowlist,
          "registered WebFetchTool.allowlist observes index 0"
        );

        await new Promise<void>((resolve) =>
          server.listen(0, "127.0.0.1", () => resolve())
        );
        const address = server.address() as AddressInfo;
        const context: ToolExecutionContext = {
          sessionId: "indexed-allowlist",
          workspaceRoot: process.cwd(),
          workingDirectory: process.cwd(),
        };
        const output = await webFetch.execute(
          { url: `http://127.0.0.1:${address.port}/indexed` },
          context
        );

        report.assertToContain(
          output.content,
          "status: 200",
          "web_fetch admits the indexed allowlist host"
        );
        report.assertToContain(
          output.content,
          "indexed-allowlist-ok",
          "web_fetch body from the indexed host"
        );
        report.assertToBe(200, output.meta?.status, "web_fetch status meta");

        await submitReport(reporter, report, {
          status: 200,
          data: { shellCommands, webAllowlist, status: output.meta?.status },
        });
      } finally {
        dispose();
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve()))
        );
      }
    }
  );
});
