/**
 * @module harness-sandbox-bwrap/tests/integration/plugin-disabled.test
 * @summary Integration proof that the sandbox-bwrap bundle registers only its
 * runner seam and its disposal through the reversible effect collector, and
 * that disposing those effects removes the registration, so a confined call
 * fails closed instead of running logical-only, and resets the provider
 * availability probe cache.
 */
import { afterEach, beforeAll, beforeEach, describe, vi } from "vitest";
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  itReportsOnFailure,
  ReportExpect,
  TestReporter,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import "../../../../src/backend/core/tools/SandboxPolicy";
import type { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import { BwrapSandboxProvider } from "../../src/backend/BwrapSandboxProvider";
import {
  createSandboxBwrapBundle,
  sandboxBwrapBundle,
} from "../../src/backend/bundle";

function disposeAll(effects: Array<() => void>): void {
  for (const dispose of effects.splice(0).reverse()) dispose();
}

describe("SAA-4357-T - sandbox-bwrap plugin disable proof", () => {
  let reporter: TestReporter;
  let workspaceRoot: string;
  let service: SandboxPolicyService;

  beforeAll(() => {
    reporter = new TestReporter("sandbox-bwrap-integration-plugin-disabled");
    setReporter(reporter);
  });

  beforeEach(() => {
    workspaceRoot = mkdtempSync(join(tmpdir(), "sandbox-bwrap-disabled-"));
    service = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    service.configure({ defaultMode: "read-only", workspaceRoot });
  });

  afterEach(async () => {
    await service.dispose();
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  void itReportsOnFailure(
    "STEP-1 - the bundle contributes only its runner and disposal, and disabling it removes the runner and fails closed",
    async () => {
      const report = new ReportExpect();
      const probe = vi.fn(() => true);
      const providers: BwrapSandboxProvider[] = [];
      const originalRegister = service.registerProvider.bind(service);
      const registerSpy = vi
        .spyOn(service, "registerProvider")
        .mockImplementation(
          ((provider: unknown, options?: unknown, ...args: unknown[]) => {
            if (typeof provider !== "function") {
              providers.push(provider as BwrapSandboxProvider);
            }
            return originalRegister(
              provider as Parameters<typeof originalRegister>[0],
              options as Parameters<typeof originalRegister>[1],
              ...(args as Parameters<typeof originalRegister>[2][])
            );
          }) as typeof service.registerProvider
        );
      const effects: Array<() => void> = [];
      try {
        const bundle = createSandboxBwrapBundle({
          platform: "linux",
          probe,
        });
        bundle.register({
          effect(disposer: () => void): void {
            effects.push(disposer);
          },
        });

        const enabled = await service.confine(["echo", "hi"], {
          mode: "read-only",
          workspaceRoot,
        });
        report.assertToBe("full", enabled.enforcement, "enforcementEnabled");
        report.assertToBe("bwrap", enabled.argv[0], "programEnabled");
        report.assertToBe("sandbox-bwrap", bundle.name, "bundleName");
        report.assertToBe(
          sandboxBwrapBundle.name,
          bundle.name,
          "bundleMatchesExport"
        );
        report.assertToEqual(
          ["name", "register"],
          Object.keys(bundle).sort(),
          "bundleSurface"
        );
        report.assertToBe(false, "kind" in bundle, "hasKind");
        report.assertToBe(false, "rootSlot" in bundle, "hasRootSlot");
        report.assertToBe(false, "ui" in bundle, "hasUi");
        report.assertToBe(1, providers.length, "registeredProviders");
        report.assertToBe(2, effects.length, "effectCount");
        report.assertToBe(1, probe.mock.calls.length, "probeInitial");

        disposeAll(effects);

        const disabled = await (async () => {
          try {
            return {
              value: await service.confine(["echo", "hi"], {
                mode: "read-only",
                workspaceRoot,
              }),
            };
          } catch (error: unknown) {
            return { error };
          }
        })();
        const disabledError = disabled.error as {
          sandboxCode?: string;
          code?: number;
          message?: string;
        };
        report.assertToBe(undefined, disabled.value, "argvDisabled");
        report.assertToBe(
          "SANDBOX_UNAVAILABLE",
          disabledError.sandboxCode,
          "sandboxCodeDisabled"
        );
        report.assertToBe(503, disabledError.code, "httpStatusDisabled");
        report.assertToContain(
          disabledError.message,
          "unconfined",
          "messageDisabled"
        );

        await providers[0].confine(["true"], {
          mode: "read-only",
          workspaceRoot,
        });
        report.assertToBe(2, probe.mock.calls.length, "probeAfterDispose");

        await reportObjects(reporter, report, {
          probeCalls: probe.mock.calls.length,
          effectsRemaining: effects.length,
        });
      } finally {
        registerSpy.mockRestore();
        disposeAll(effects);
      }
    }
  );
});
