import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const log = {
  info: () => undefined,
  debug: () => undefined,
};

interface Failure {
  code?: number;
  message?: string;
}

async function captureAsync(
  action: () => Promise<unknown>
): Promise<Failure | undefined> {
  try {
    await action();
  } catch (error) {
    return error as Failure;
  }
  return undefined;
}

describe("harness patch overlay: atomic round-trip and plugin enable/disable", () => {
  const reporter = installReporter("unit-patch-overlay");
  let directory: string;
  let patchPath: string;

  beforeEach(async () => {
    directory = await tempDir("harness-patch-unit-");
    patchPath = join(directory, "harness.patch.json");
  });

  afterEach(async () => {
    await removeDir(directory);
  });

  it("reads the old package name of the core plugin as the new one", async () => {
    const { readHarnessPatch } = await import("../../../src/backend/server/patch");
    const old = "@decaf-ts/harness-settings";
    await writeFile(
      patchPath,
      JSON.stringify({ plugins: { enable: [old, "@decaf-ts/harness-core", "plugin-a"], disable: [old] } })
    );
    expect((await readHarnessPatch(patchPath, log))?.plugins).toEqual({
      enable: ["@decaf-ts/harness-core", "plugin-a"],
      disable: ["@decaf-ts/harness-core"],
    });
  });

  it("keeps Open with off under its new name", async () => {
    const { patchSetPluginEnabled, readHarnessPatch, writeHarnessPatch } = await import(
      "../../../src/backend/server/patch"
    );
    const old = "@decaf-ts/harness-open-with";
    const current = "@decaf-ts/harness-open-in-app";

    await writeFile(patchPath, JSON.stringify({ plugins: { disable: [old] } }));
    expect((await readHarnessPatch(patchPath, log))?.plugins).toEqual({ disable: [current] });

    await writeFile(patchPath, JSON.stringify({ plugins: { enable: [old] } }));
    expect((await readHarnessPatch(patchPath, log))?.plugins).toEqual({ enable: [current] });

    await writeFile(patchPath, JSON.stringify({ plugins: { uninstalled: [old] } }));
    expect((await readHarnessPatch(patchPath, log))?.plugins).toEqual({ uninstalled: [current] });

    // Turned on again in Settings: the file holds only the new name.
    await writeFile(patchPath, JSON.stringify({ plugins: { disable: [old] } }));
    const stored = (await readHarnessPatch(patchPath, log))!;
    await writeHarnessPatch(patchPath, patchSetPluginEnabled(stored, current, true));
    const raw = await readFile(patchPath, "utf8");
    expect(raw).not.toContain(old);
    expect(JSON.parse(raw).plugins).toEqual({ enable: [current] });
  });

  void itReportsOnFailure(
    "STEP 1 - writeHarnessPatch -> readHarnessPatch deep-equals the normalized overlay and writes stable JSON",
    async () => {
      const report = newReport();
      const { readHarnessPatch, writeHarnessPatch } = await import(
        "../../../src/backend/server/patch"
      );

      const input = {
        prompt: {
          sections: [{ name: "unit:patch", order: -700, text: "PATCH UNIT" }],
        },
        settings: { guard: "never", patch: { applied: true } },
        plugins: {
          enable: [" plugin-b ", "plugin-a", "plugin-a"],
          disable: ["plugin-c"],
        },
        agentDefaultModel: {
          provider: " mock ",
          model: " mock-model ",
          agents: {
            " agent-1 ": { provider: " mock ", model: " mock-model " },
            "   ": { model: "ignored" },
          },
        },
      } as const;

      const written = await writeHarnessPatch(patchPath, input as any);
      const firstRaw = await readFile(patchPath, "utf8");
      await writeHarnessPatch(patchPath, input as any);
      const secondRaw = await readFile(patchPath, "utf8");

      const reread = await readHarnessPatch(patchPath, log);
      const mode = (await stat(patchPath)).mode & 0o777;

      report.assertToEqual(written as any, reread as any, "write == read");
      report.assertToBe(firstRaw, secondRaw, "stable JSON across writes");
      report.assertToEqual(
        ["plugin-b", "plugin-a"],
        (reread as any)?.plugins?.enable,
        "enable list trimmed and deduped, order preserved"
      );
      report.assertToEqual(
        ["plugin-c"],
        (reread as any)?.plugins?.disable,
        "disable list"
      );
      report.assertToEqual(
        { provider: "mock", model: "mock-model" },
        {
          provider: (reread as any)?.agentDefaultModel?.provider,
          model: (reread as any)?.agentDefaultModel?.model,
        },
        "agent default model trimmed"
      );
      report.assertToEqual(
        { "agent-1": { provider: "mock", model: "mock-model" } },
        (reread as any)?.agentDefaultModel?.agents,
        "per-agent defaults trimmed and empty ids dropped"
      );
      report.assertToBe(0o600, mode, "patch file mode 0600");

      await submitReport(reporter, report, {
        status: 200,
        data: { raw: secondRaw, reread },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - updateHarnessPatch mutates the existing overlay in place",
    async () => {
      const report = newReport();
      const { readHarnessPatch, updateHarnessPatch, writeHarnessPatch } =
        await import("../../../src/backend/server/patch");

      await writeHarnessPatch(patchPath, { settings: { guard: "never" } });
      const updated = await updateHarnessPatch(
        patchPath,
        (current) => ({
          ...current,
          plugins: { enable: ["plugin-a"], disable: [] },
          agentDefaultModel: { model: "mock-model" },
        }),
        log
      );
      const reread = await readHarnessPatch(patchPath, log);

      report.assertToBe("never", updated.settings?.guard, "existing setting kept");
      report.assertToEqual(
        ["plugin-a"],
        updated.plugins?.enable,
        "plugins added by the update"
      );
      report.assertToBe(
        "mock-model",
        updated.agentDefaultModel?.model,
        "default model added by the update"
      );
      report.assertToEqual(updated as any, reread as any, "update persisted");

      await submitReport(reporter, report, { status: 200, data: { reread } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - patchSetPluginEnabled moves a name between lists and disable wins",
    async () => {
      const report = newReport();
      const { patchSetPluginEnabled } = await import("../../../src/backend/server/patch");

      const enabledPatch = { plugins: { enable: ["plugin-a"], disable: [] } };
      const disabled = patchSetPluginEnabled(enabledPatch, "plugin-a", false);
      report.assertToEqual(
        ["plugin-a"],
        disabled.plugins?.disable,
        "disable list receives the name"
      );
      report.assertToBe(
        undefined,
        disabled.plugins?.enable,
        "enable list no longer contains the name"
      );

      const reEnabled = patchSetPluginEnabled(disabled, "plugin-a", true);
      report.assertToEqual(
        ["plugin-a"],
        reEnabled.plugins?.enable,
        "enable list receives the name again"
      );
      report.assertToBe(
        undefined,
        reEnabled.plugins?.disable,
        "disable list no longer contains the name"
      );

      const both = {
        plugins: { enable: ["plugin-a", "plugin-b"], disable: ["plugin-a"] },
      };
      const normalized = patchSetPluginEnabled(both, "plugin-a", false);
      report.assertToEqual(
        ["plugin-a"],
        normalized.plugins?.disable,
        "disable wins: name stays disabled"
      );
      report.assertToEqual(
        ["plugin-b"],
        normalized.plugins?.enable,
        "disable wins: other enabled names untouched"
      );

      const blank = patchSetPluginEnabled(enabledPatch, "   ", false);
      report.assertToEqual(
        enabledPatch,
        blank,
        "a blank name leaves the overlay unchanged"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { disabled, reEnabled, normalized },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - malformed overlay JSON or shape throws HarnessPatchError",
    async () => {
      const report = newReport();
      const { readHarnessPatch, writeHarnessPatch } = await import(
        "../../../src/backend/server/patch"
      );

      await writeFile(patchPath, "not json {", "utf8");
      const badJson = await captureAsync(() => readHarnessPatch(patchPath, log));
      report.assertToBeDefined(badJson, "invalid JSON throws");
      report.assertToBe(400, badJson?.code, "invalid JSON status");
      report.assertToContain(
        String(badJson?.message ?? ""),
        "HarnessPatchError",
        "invalid JSON error name"
      );

      await writeFile(patchPath, "[]", "utf8");
      const arrayRoot = await captureAsync(() =>
        readHarnessPatch(patchPath, log)
      );
      report.assertToBeDefined(arrayRoot, "array root throws");
      report.assertToContain(
        String(arrayRoot?.message ?? ""),
        "HarnessPatchError",
        "array root error name"
      );

      await writeFile(
        patchPath,
        JSON.stringify({ plugins: { enable: "plugin-a" } }),
        "utf8"
      );
      const badPluginsShape = await captureAsync(() =>
        readHarnessPatch(patchPath, log)
      );
      report.assertToBeDefined(badPluginsShape, "string plugins.enable throws");
      report.assertToContain(
        String(badPluginsShape?.message ?? ""),
        "HarnessPatchError",
        "plugins shape error name"
      );

      await writeFile(
        patchPath,
        JSON.stringify({ agentDefaultModel: { model: 5 } }),
        "utf8"
      );
      const badModelShape = await captureAsync(() =>
        readHarnessPatch(patchPath, log)
      );
      report.assertToBeDefined(badModelShape, "non-string model throws");
      report.assertToContain(
        String(badModelShape?.message ?? ""),
        "HarnessPatchError",
        "agentDefaultModel shape error name"
      );

      const badWrite = await captureAsync(() =>
        writeHarnessPatch(patchPath, {
          prompt: {
            sections: [
              { name: "unit:bad", text: "missing order" } as unknown as {
                name: string;
                order: number;
                text: string;
              },
            ],
          },
        })
      );
      report.assertToBeDefined(badWrite, "writeHarnessPatch rejects bad shape");
      report.assertToContain(
        String(badWrite?.message ?? ""),
        "HarnessPatchError",
        "write shape error name"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          badJson,
          arrayRoot,
          badPluginsShape,
          badModelShape,
          badWrite,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - plugins.uninstalled normalizes, round-trips, and validates plugin name lists",
    async () => {
      const report = newReport();
      const {
        patchSetPluginUninstalled,
        readHarnessPatch,
        writeHarnessPatch,
      } = await import("../../../src/backend/server/patch");

      const written = await writeHarnessPatch(patchPath, {
        plugins: {
          enable: ["plugin-a"],
          disable: ["plugin-b"],
          uninstalled: [" plugin-c ", "plugin-c"],
        },
      });
      const reread = await readHarnessPatch(patchPath, log);
      report.assertToEqual(
        ["plugin-c"],
        (reread as any)?.plugins?.uninstalled,
        "uninstalled trimmed and deduped"
      );
      report.assertToEqual(written as any, reread as any, "written == reread");

      const uninstalled = patchSetPluginUninstalled(
        reread as any,
        "plugin-a",
        true
      );
      report.assertToContain(
        uninstalled.plugins?.uninstalled ?? [],
        "plugin-a",
        "uninstalled list contains plugin-a"
      );
      report.assertToBe(
        false,
        (uninstalled.plugins?.enable ?? []).includes("plugin-a"),
        "enable list removed plugin-a"
      );
      report.assertToBe(
        false,
        (uninstalled.plugins?.disable ?? []).includes("plugin-a"),
        "disable list removed plugin-a"
      );

      const reinstalled = patchSetPluginUninstalled(
        uninstalled,
        "plugin-a",
        false
      );
      report.assertToBe(
        false,
        (reinstalled.plugins?.uninstalled ?? []).includes("plugin-a"),
        "reinstall clears uninstalled"
      );

      await writeFile(
        patchPath,
        JSON.stringify({ plugins: { uninstalled: "plugin-a" } }),
        "utf8"
      );
      const badShape = await captureAsync(() =>
        readHarnessPatch(patchPath, log)
      );
      report.assertToBeDefined(badShape, "string plugins.uninstalled throws");
      report.assertToContain(
        String(badShape?.message ?? ""),
        "HarnessPatchError",
        "uninstalled shape error name"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { written, reread, uninstalled, reinstalled, badShape },
      });
    }
  );
});
