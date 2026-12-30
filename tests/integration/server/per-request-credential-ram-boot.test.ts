import "reflect-metadata";
import { inspect } from "node:util";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { it, vi } from "vitest";

const harnessHome = mkdtempSync(join(tmpdir(), "harness-f5-ram-home-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-f5-ram-ws-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-f5-ram-data-"));

process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "deepseek";
process.env.HARNESS__LLM__API_KEY = "${credential:LLM_KEY}";
process.env.HARNESS__LLM__BASE_URL = "https://api.deepseek.invalid";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

/**
 * H1/RAM regression proof (SAA-3686 -> SAA-3701).
 *
 * Boots `bootstrapHarnessServer` with a `${credential:LLM_KEY}` provider
 * config against an empty **RAM** store and expects the server to start,
 * deferring the unresolved reference. The boot-time credential lookup runs
 * inside `BaseLlmService.initialize`, and `bootstrap.ts` now registers each
 * `HARNESS_SERVER_MODELS` repository against `adapter.alias` **before**
 * `Service.boot()`. That flips the model's flavour onto the active RAM adapter
 * so the lookup reaches it; before the fix `ModelService` resolved the default
 * `fs` flavour and threw `InternalError: No Adapter registered under fs`,
 * aborting boot. The default fs persistence boots and defers correctly (see
 * per-request-credential-end-to-end.test.ts).
 *
 * This was previously `it.failing` while the boot-ordering defect was open;
 * it is a normal passing test now that the ordering is fixed.
 */
it(
  "reference-config boot on an empty RAM store defers instead of failing",
  async () => {
    let server: Awaited<ReturnType<typeof bootHarness>> | undefined;
    try {
      server = await bootHarness({
        profile: "base",
        port: 0,
        host: "127.0.0.1",
        patchPath: false,
        pluginRoots: [],
        persistence: {
          adapter: "ram",
          alias: "saa-3686-f5-reference-config-boot-ram",
        },
      });
    } catch (error: unknown) {
      // The desired behavior is a successful boot; surface the detailed error
      // and fail the test if boot still throws.
      console.error(
        "SAA-3686 H1/RAM boot failure:",
        inspect(error, { depth: 6, breakLength: 120 })
      );
      throw error;
    } finally {
      await server?.close();
      await removeDir(harnessHome);
      await removeDir(workspaceRoot);
      await removeDir(dataRoot);
    }
  }
);
