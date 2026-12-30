import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  clearDefaultLlmCredentialResolver,
  getDefaultLlmCredentialResolver,
} from "../../../src/backend/core/credentials";
import { PerRequestScopedCredentialResolver } from "../../../src/backend/core/scoping/ScopedCredentialResolver";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { afterAll, describe, vi } from "vitest";

const homeRoot = mkdtempSync(join(tmpdir(), "harness-credential-boot-home-"));

process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 40000, hookTimeout: 40000 });

describe("harness bootstrap: per-request LLM credential resolver", () => {
  const reporter = installReporter("integration-per-request-credential-bootstrap");

  afterAll(async () => {
    clearDefaultLlmCredentialResolver();
    await removeDir(homeRoot);
  });

  void itReportsOnFailure(
    "registers the per-request resolver as the default LLM credential seam",
    async () => {
      const { bootstrapHarnessServer } = await import(
        "../../../src/backend/server/bootstrap"
      );
      const server = await bootstrapHarnessServer({
        profile: "base",
        port: 0,
        host: "127.0.0.1",
        patchPath: false,
        pluginRoots: [],
        persistence: {
          adapter: "ram",
          alias: "saa-3658-per-request-credential",
        },
      });

      try {
        const resolver = getDefaultLlmCredentialResolver();
        const report = newReport();
        report.assertToBe(
          true,
          resolver instanceof PerRequestScopedCredentialResolver,
          "bootstrap registers the per-request scoped resolver"
        );
        report.assertToBe(
          "function",
          typeof resolver?.resolveScoped,
          "the registered resolver exposes resolveScoped"
        );
        report.assertToBe(
          "function",
          typeof resolver?.refreshScoped,
          "the registered resolver exposes refreshScoped"
        );
        report.assertToBe(
          "function",
          typeof resolver?.resolve,
          "the default-org path stays available"
        );
        await submitReport(reporter, report, {
          status: 200,
          data: {
            resolver: resolver?.constructor?.name,
          },
        });
      } finally {
        await server.close();
      }
    }
  );
});
