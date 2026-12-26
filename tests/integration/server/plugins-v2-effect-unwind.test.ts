import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import {
  CHAT_SKILL_SOURCE_PANEL,
  EFFECT_FIXTURE,
  PLUGIN_FIXTURES_ROOT,
  SIDE_PANEL_SETTINGS_PANEL,
  libEventBus,
  type CatalogBody,
} from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const STATE_KEY = "__harnessEffectFixture";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-plugins-v2-effect-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-plugins-v2-effect-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface FixtureState {
  ticks: number;
  pings: number;
}

function fixtureState(): FixtureState {
  const holder = globalThis as Record<string, any>;
  return holder[STATE_KEY] as FixtureState;
}

describe("harness server integration: plugin v2 effect unwind on disable", () => {
  const reporter = installReporter("integration-server-plugins-v2-effect-unwind");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2220-plugins-v2-effect" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - disable unwinds the catalog entry, the bus subscription, and the timer; re-enable restores all three",
    async () => {
      const report = newReport();
      const bus = await libEventBus();
      const baselineHandlers = bus.handlerCount("fixture/ping");
      (globalThis as Record<string, any>)[STATE_KEY] = {
        ticks: 0,
        pings: 0,
      } satisfies FixtureState;

      const emptyCatalog = (
        await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
      ).body;
      report.assertToEqual(
        [CHAT_SKILL_SOURCE_PANEL, SIDE_PANEL_SETTINGS_PANEL],
        emptyCatalog.panels,
        "only the locked chat and side-panel plugin panels are in the catalog before the effect plugin activates"
      );

      const enabled = await postJson(
        `${baseUrl}/plugins/${encodeURIComponent(EFFECT_FIXTURE)}/enable`
      );
      report.assertToBe(201, enabled.status, "effect plugin enable status");

      const activeCatalog = (
        await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
      ).body;
      const activePanel = activeCatalog.panels.find(
        (entry) => entry.id === "effect-panel"
      );
      report.assertToBeDefined(activePanel, "effect panel in catalog");
      report.assertToBe(
        EFFECT_FIXTURE,
        activePanel?.pluginId,
        "effect panel owned by the fixture"
      );
      report.assertToBe(
        baselineHandlers + 1,
        bus.handlerCount("fixture/ping"),
        "enable registers one bus listener"
      );

      await sleep(120);
      report.assertToBeGreaterThan(
        2,
        fixtureState().ticks,
        "timer advances while the plugin is enabled"
      );

      await bus.dispatch("fixture/ping", { source: "test" });
      report.assertToBe(1, fixtureState().pings, "bus listener receives pings");

      const disabled = await postJson(
        `${baseUrl}/plugins/${encodeURIComponent(EFFECT_FIXTURE)}/disable`
      );
      report.assertToBe(201, disabled.status, "effect plugin disable status");

      const afterDisable = (
        await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
      ).body;
      report.assertToBe(
        undefined,
        afterDisable.panels.find((entry) => entry.id === "effect-panel"),
        "catalog entry unwound on disable"
      );
      report.assertToBe(
        baselineHandlers,
        bus.handlerCount("fixture/ping"),
        "bus listener unwound back to the pre-activation count"
      );

      const frozenTicks = fixtureState().ticks;
      await sleep(140);
      report.assertToBe(
        frozenTicks,
        fixtureState().ticks,
        "timer stops advancing after disable"
      );

      const reEnabled = await postJson(
        `${baseUrl}/plugins/${encodeURIComponent(EFFECT_FIXTURE)}/enable`
      );
      report.assertToBe(201, reEnabled.status, "effect plugin re-enable status");

      const restoredCatalog = (
        await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
      ).body;
      report.assertToBeDefined(
        restoredCatalog.panels.find((entry) => entry.id === "effect-panel"),
        "catalog entry restored on re-enable"
      );
      report.assertToBe(
        baselineHandlers + 1,
        bus.handlerCount("fixture/ping"),
        "bus listener restored on re-enable"
      );

      const resumedTicks = fixtureState().ticks;
      await sleep(120);
      report.assertToBeGreaterThan(
        resumedTicks + 1,
        fixtureState().ticks,
        "timer advances again after re-enable"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          baselineHandlers,
          afterDisable,
          restoredCatalog,
          state: fixtureState(),
        },
      });
    }
  );
});
