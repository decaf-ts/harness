import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { bootHarness, toolsOf } from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

/**
 * SAA-1883 live-boot regression (follows the SAA-1871 indexed-env precedent):
 * the harness is configured only through indexed env keys, then the tools the
 * running server actually registered must observe index 0 for both affected
 * groups.
 */
const SHELL_KEY = "HARNESS__TOOLS__SHELL__ALLOWED_COMMANDS";
const WEB_KEY = "HARNESS__TOOLS__WEB_FETCH__ALLOWLIST";
const INDEXED_SHELL = "custom-shell";
const INDEXED_HOST = "127.0.0.1";

for (const key of [
  SHELL_KEY,
  WEB_KEY,
  `${SHELL_KEY}__0`,
  `${SHELL_KEY}__1`,
  `${WEB_KEY}__0`,
  `${WEB_KEY}__1`,
]) {
  delete process.env[key];
}

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-tools-env-indexed-workspace-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-tools-env-indexed-data-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-tools-env-indexed-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env[`${SHELL_KEY}__0`] = INDEXED_SHELL;
process.env[`${WEB_KEY}__0`] = INDEXED_HOST;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

function shellConfigOf(tool: unknown): { allowedCommands: unknown } {
  return (tool as { config: { allowedCommands: unknown } }).config;
}

function webAllowlistOf(tool: unknown): unknown {
  return (tool as { allowlist: unknown }).allowlist;
}

describe("harness server integration: indexed-form tools env arrays (SAA-1883 regression)", () => {
  const reporter = installReporter("integration-server-tools-env-indexed");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let loopback: Server;
  let loopbackPort = 0;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "fs",
        root: dataRoot,
        alias: "saa-1883-tools-env-indexed-boot",
      },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
    });

    loopback = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("live-indexed-allowlist-ok");
    });
    await new Promise<void>((resolve) =>
      loopback.listen(0, "127.0.0.1", () => resolve())
    );
    loopbackPort = (loopback.address() as AddressInfo).port;
  });

  afterAll(async () => {
    if (loopback) {
      await new Promise<void>((resolve, reject) =>
        loopback.close((error) => (error ? reject(error) : resolve()))
      );
    }
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(dataRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the live boot exposes indexed shell and web-fetch arrays through the env proxy",
    async () => {
      const report = newReport();
      const { env, envStringArray } = await import("../../../src/backend/core/config");

      const shell = envStringArray(env.harness.tools.shell.allowedCommands);
      const web = envStringArray(env.harness.tools.webFetch.allowlist);

      report.assertToBe(15, shell.length, "shell default count preserved");
      report.assertToBe(INDEXED_SHELL, shell[0], "indexed shell index 0");
      report.assertToBe("npm", shell[1], "seeded shell index 1 preserved");
      report.assertToEqual(
        [INDEXED_HOST],
        web,
        "indexed web-fetch allowlist observed by the env proxy"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { shell, web },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the running server's registered tools observe the indexed values",
    async () => {
      const report = newReport();
      const { normalizeStringArray } = await import(
        "../../../src/backend/core/tools/string-array"
      );
      const tools = toolsOf();

      const shell = tools.get("shell");
      const webFetch = tools.get("web_fetch");
      report.assertToBeDefined(shell, "shell tool registered");
      report.assertToBeDefined(webFetch, "web_fetch tool registered");

      const shellCommands = normalizeStringArray(
        shellConfigOf(shell!).allowedCommands
      );
      const webAllowlist = normalizeStringArray(webAllowlistOf(webFetch!));

      report.assertToBe(INDEXED_SHELL, shellCommands[0], "registered shell index 0");
      report.assertToBe(
        15,
        shellCommands.length,
        "registered shell keeps the seeded tail"
      );
      report.assertToEqual(
        [INDEXED_HOST],
        webAllowlist,
        "registered web_fetch allowlist observes index 0"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { shellCommands, webAllowlist },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - the live web_fetch tool admits a request to the indexed allowlist host",
    async () => {
      const report = newReport();
      const webFetch = toolsOf().get("web_fetch") as {
        execute(
          args: Record<string, any>,
          context: Record<string, any>
        ): Promise<{ content: string; meta?: { status?: number } }>;
      };

      const output = await webFetch.execute(
        { url: `http://127.0.0.1:${loopbackPort}/live` },
        {
          sessionId: "saa-1883-indexed-live",
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      );

      report.assertToContain(
        output.content,
        "live-indexed-allowlist-ok",
        "body served by the indexed allowlist host"
      );
      report.assertToBe(200, output.meta?.status, "fetch status");

      await submitReport(reporter, report, {
        status: 200,
        data: { content: output.content, meta: output.meta },
      });
    }
  );
});
