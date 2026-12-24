import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  waitFor,
} from "../../unit/core/tools/support";
import { afterAll, describe, vi } from "vitest";

vi.mock("../../../src/backend/plugins/builtin/index", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../src/backend/plugins/builtin/index")
  >();
  return {
    ...actual,
    resolveBundle: (name: string) => {
      const bundle = actual.resolveBundle(name);
      if (name !== actual.baseBundle.name) return bundle;
      return {
        ...bundle,
        async register(ctx: any) {
          await bundle.register(ctx);
          const state = (globalThis as Record<string, any>)[
            "__wp1BootstrapBundleState"
          ];
          if (!state) return;
          const gate = new Promise<void>((resolve) => {
            state.release = resolve;
          });
          ctx.effect(() => {
            state.order.push("bundle-sync-first");
          });
          ctx.effect(async () => {
            state.order.push("bundle-async-start");
            await gate;
            state.order.push("bundle-async-end");
          });
          ctx.effect(() => {
            state.order.push("bundle-sync-last");
          });
        },
      };
    },
  };
});

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-bundle-unwind-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-bundle-unwind-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface EffectState {
  order: string[];
  release?: () => void;
}

describe("harness server integration: bootstrap bundle unwinders await in reverse order", () => {
  const reporter = installReporter(
    "integration-server-bootstrap-bundle-unwind"
  );

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - server.close() awaits reverse-order async bundle unwind through registerBundle",
    async () => {
      const report = newReport();
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[
        "__wp1BootstrapBundleState"
      ] = state;

      let server: HarnessServer | undefined;
      let settled = false;
      let closePromise: Promise<void> | undefined;
      let closeError: unknown;
      try {
        const { bootstrapHarnessServer } = await import(
          "../../../src/backend/server/bootstrap"
        );
        server = await bootstrapHarnessServer({
          profile: "base",
          persistence: {
            adapter: "ram",
            alias: `wp1-bundle-unwind-${randomUUID()}`,
          },
          port: 0,
          host: "127.0.0.1",
          patchPath: false,
          pluginRoots: [],
          enabledPlugins: [],
        });
        await server.listen();

        closePromise = server.close().then(
          () => {
            settled = true;
          },
          (error) => {
            closeError = error;
            settled = true;
          }
        );

        await waitFor(
          async () => state.order.length,
          (count) => count >= 2
        );
        await sleep(25);

        report.assertToBe(
          false,
          settled,
          "server.close() does not settle before the bundle async disposer resolves"
        );
        report.assertToEqual(
          ["bundle-sync-last", "bundle-async-start"],
          [...state.order],
          "bundle unwinders run in reverse order and pause at the async disposer"
        );

        state.release!();
        await closePromise;
        report.assertToBe(true, settled, "server.close() settles after release");
        report.assertToBe(
          undefined,
          closeError,
          "server.close() completes without error"
        );
        report.assertToEqual(
          [
            "bundle-sync-last",
            "bundle-async-start",
            "bundle-async-end",
            "bundle-sync-first",
          ],
          [...state.order],
          "remaining bundle sync disposer runs after the async disposer settles"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { order: state.order },
        });
      } finally {
        state.release?.();
        if (closePromise) {
          await closePromise.catch(() => undefined);
        } else if (server) {
          await server.close().catch(() => undefined);
        }
        delete (globalThis as Record<string, any>)[
          "__wp1BootstrapBundleState"
        ];
      }
    }
  );
});
