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
  waitFor,
} from "../../unit/core/tools/support";
import {
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
} from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { CONNECTION_TYPE } from "../../../src/shared/updates";
import { NOTICE_UPDATES, type HarnessNotice } from "../../../src/shared/notices";
import {
  CATALOG_FIXTURE,
  CATALOG_UPDATE_FIXTURE,
  CHAT_SKILL_SOURCE_PANEL,
  PLUGIN_FIXTURES_ROOT,
  SIDE_PANEL_SETTINGS_PANEL,
  type CatalogBody,
  type ContributionChange,
} from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-plugins-v2-catalog-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-plugins-v2-catalog-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: plugin v2 catalog endpoint and plugin.catalog SSE", () => {
  const reporter = installReporter("integration-server-plugins-v2-catalog");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2220-plugins-v2-catalog" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [CATALOG_FIXTURE],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - a v2 decorator/definePlugin fixture populates the revisioned catalog and supports 304 revalidation",
    async () => {
      const report = newReport();

      const catalog = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, catalog.status, "catalog status");
      report.assertToBeGreaterThan(
        0,
        catalog.body.catalogRevision,
        "catalog revision is non-zero after activation"
      );

      const panel = catalog.body.panels.find(
        (entry) => entry.id === "fixture-panel"
      );
      report.assertToBeDefined(panel, "decorated panel in catalog");
      report.assertToBe(
        "sidebar",
        panel?.slot,
        "decorated panel slot"
      );
      report.assertToBe(
        CATALOG_FIXTURE,
        panel?.pluginId,
        "decorated panel is stamped with the v2 manifest id"
      );

      const page = catalog.body.pages.find(
        (entry) => entry.id === "fixture-page"
      );
      report.assertToBeDefined(page, "decorated page in catalog");
      report.assertToBe("/fixture-page", page?.path, "decorated page path");
      report.assertToBe(
        CATALOG_FIXTURE,
        page?.pluginId,
        "decorated page is stamped with the v2 manifest id"
      );

      const flow = catalog.body.flow.find(
        (entry) => entry.id === "fixture-definition-flow"
      );
      report.assertToBeDefined(flow, "definePlugin flow contribution in catalog");
      report.assertToBe(
        CATALOG_FIXTURE,
        flow?.pluginId,
        "definePlugin contribution is stamped with the manifest id"
      );

      const notModified = await request(
        `${baseUrl}/plugins/ui-contributions?rev=${catalog.body.catalogRevision}`
      );
      report.assertToBe(304, notModified.status, "matching revision returns 304");
      report.assertToBe("", notModified.text, "304 response has an empty body");

      const stale = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions?rev=${catalog.body.catalogRevision - 1}`
      );
      report.assertToBe(200, stale.status, "stale revision returns the full catalog");
      report.assertToBe(
        catalog.body.catalogRevision,
        stale.body.catalogRevision,
        "stale response carries the current revision"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog: catalog.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - disable emits removed frames and enable emits added frames on both catalog and merged SSE streams",
    async () => {
      const report = newReport();
      const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, { baseUrl });
      const notices: HarnessNotice[] = [];
      let opened = 0;
      const stopNotices = adapter.item(NOTICE_UPDATES, "all", (data) => {
        if (data === undefined) opened += 1;
        else notices.push(data as HarnessNotice);
      });
      const eventsStream = await openSseStream(
        `${baseUrl}/sse/events/stream`
      );
      try {
        report.assertToBe(
          200,
          eventsStream.response.status,
          "events SSE status"
        );
        await waitFor(async () => opened, (count) => count >= 1, 8_000, 20);
        await sleep(100);

        const beforeDisable = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;

        const disabled = await postJson(
          `${baseUrl}/plugins/${encodeURIComponent(CATALOG_FIXTURE)}/disable`
        );
        report.assertToBe(201, disabled.status, "disable status");

        const pluginNotice = await waitFor(
          async () => notices.find((notice) => notice.type === "plugins"),
          (found) => Boolean(found),
          8_000,
          20
        );
        report.assertToBe(
          "plugins",
          pluginNotice?.type,
          "disable emits a short plugins notice"
        );
        const removed = await waitForSseFrame(
          eventsStream.frames,
          (frame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.removed ?? []).includes(`${CATALOG_FIXTURE}:panel:fixture-panel`)
        );
        const removedChange = removed.data as ContributionChange;
        report.assertToContain(
          removedChange.ids.removed,
          `${CATALOG_FIXTURE}:panel:fixture-panel`,
          "removed frame unwinds the panel contribution"
        );
        report.assertToBeGreaterThan(
          beforeDisable.catalogRevision,
          removedChange.rev,
          "removed frame revision advances past the pre-disable revision"
        );
        report.assertToBeDefined(removedChange.id, "removed change id");
        report.assertToBeDefined(removedChange.ts, "removed change timestamp");

        const removedPage = await waitForSseFrame(
          eventsStream.frames,
          (frame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.removed ?? []).includes(`${CATALOG_FIXTURE}:page:fixture-page`)
        );
        report.assertToContain(
          (removedPage.data as ContributionChange).ids.removed,
          `${CATALOG_FIXTURE}:page:fixture-page`,
          "removed frame unwinds the page contribution"
        );

        const removedOnEvents = await waitForSseFrame(
          eventsStream.frames,
          (frame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.removed ?? []).includes(`${CATALOG_FIXTURE}:panel:fixture-panel`)
        );
        report.assertToBe(
          "plugin.catalog",
          removedOnEvents.event,
          "merged stream carries plugin.catalog frames"
        );

        const afterDisable = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;
        report.assertToEqual(
          [SIDE_PANEL_SETTINGS_PANEL, CHAT_SKILL_SOURCE_PANEL],
          afterDisable.panels,
          "panels unwound on disable; the locked chat and side-panel plugins keep their own"
        );
        report.assertToEqual(
          ["workspaces"],
          afterDisable.pages.map((page) => page.id),
          "pages unwound on disable; the locked workspaces plugin keeps its own"
        );
        report.assertToEqual([], afterDisable.flow, "flow unwound on disable");
        report.assertToBeGreaterThan(
          beforeDisable.catalogRevision,
          afterDisable.catalogRevision,
          "catalog revision advanced after unwinding"
        );

        const enabled = await postJson(
          `${baseUrl}/plugins/${encodeURIComponent(CATALOG_FIXTURE)}/enable`
        );
        report.assertToBe(201, enabled.status, "enable status");

        const added = await waitForSseFrame(
          eventsStream.frames,
          (frame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.added ?? []).includes(`${CATALOG_FIXTURE}:panel:fixture-panel`)
        );
        report.assertToBe(
          "plugin.catalog",
          added.event,
          "added frame is a plugin.catalog event"
        );
        report.assertToBeGreaterThan(
          afterDisable.catalogRevision,
          (added.data as ContributionChange).rev,
          "added frame revision advances past the disable revision"
        );

        const addedOnEvents = await waitForSseFrame(
          eventsStream.frames,
          (frame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.added ?? []).includes(`${CATALOG_FIXTURE}:page:fixture-page`)
        );
        report.assertToBe(
          "plugin.catalog",
          addedOnEvents.event,
          "merged stream carries the re-added page frame"
        );

        const afterEnable = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;
        const restoredPanel = afterEnable.panels.find(
          (entry) => entry.id === "fixture-panel"
        );
        report.assertToBeDefined(restoredPanel, "panel restored after enable");
        report.assertToEqual(
          CHAT_SKILL_SOURCE_PANEL,
          afterEnable.panels.find((entry) => entry.id === "skill.source"),
          "the locked chat plugin keeps its skill source panel after enable"
        );
        report.assertToBeGreaterThan(
          afterDisable.catalogRevision,
          afterEnable.catalogRevision,
          "re-enable bumps the catalog revision"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: {
            beforeDisable,
            afterDisable,
            afterEnable,
            removed: removedChange,
          },
        });
      } finally {
        stopNotices();
        await eventsStream.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a second plugin registering the same kind:id stays partitioned and reports an added frame",
    async () => {
      const report = newReport();
      const catalogStream = await openSseStream(
        `${baseUrl}/sse/events/stream`
      );
      try {
        report.assertToBe(
          200,
          catalogStream.response.status,
          "catalog SSE status"
        );
        await sleep(100);

        const beforeUpdate = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;
        report.assertToBeDefined(
          beforeUpdate.panels.find(
            (entry) =>
              entry.id === "fixture-panel" && entry.pluginId === CATALOG_FIXTURE
          ),
          "original panel present before the second plugin enables"
        );

        const enabled = await postJson(
          `${baseUrl}/plugins/${encodeURIComponent(CATALOG_UPDATE_FIXTURE)}/enable`
        );
        report.assertToBe(201, enabled.status, "update fixture enable status");

        const updateKey = `${CATALOG_UPDATE_FIXTURE}:panel:fixture-panel`;
        const added = await waitForSseFrame(
          catalogStream.frames,
          (frame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.added ?? []).includes(updateKey)
        );
        const addedChange = added.data as ContributionChange;
        report.assertToEqual(
          [],
          addedChange.ids.updated,
          "second plugin registration is an add, not an update"
        );
        report.assertToEqual(
          [],
          addedChange.ids.removed,
          "second plugin registration is not a remove"
        );
        report.assertToBeGreaterThan(
          beforeUpdate.catalogRevision,
          addedChange.rev,
          "added frame revision advances"
        );

        const afterUpdate = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;
        const duplicatePanels = afterUpdate.panels.filter(
          (entry) => entry.id === "fixture-panel"
        );
        report.assertToBe(
          2,
          duplicatePanels.length,
          "both plugins keep their own fixture-panel entry"
        );
        const updatedPanel = duplicatePanels.find(
          (entry) => entry.pluginId === CATALOG_UPDATE_FIXTURE
        );
        report.assertToBe(
          "Fixture Sidebar Updated",
          updatedPanel?.title,
          "second plugin panel carries its own content"
        );
        const originalPanel = duplicatePanels.find(
          (entry) => entry.pluginId === CATALOG_FIXTURE
        );
        report.assertToBeDefined(
          originalPanel,
          "first plugin panel is not overwritten"
        );
        report.assertToBeGreaterThan(
          beforeUpdate.catalogRevision,
          afterUpdate.catalogRevision,
          "catalog revision advances after the add"
        );

        const disabled = await postJson(
          `${baseUrl}/plugins/${encodeURIComponent(CATALOG_UPDATE_FIXTURE)}/disable`
        );
        report.assertToBe(201, disabled.status, "update fixture disable status");
        const removed = await waitForSseFrame(
          catalogStream.frames,
          (frame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.removed ?? []).includes(updateKey)
        );
        report.assertToBeDefined(removed.data?.rev, "removal frame revision");

        const afterDisable = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;
        const remaining = afterDisable.panels.filter(
          (entry) => entry.id === "fixture-panel"
        );
        report.assertToBe(
          1,
          remaining.length,
          "only the first plugin panel remains after the second disables"
        );
        report.assertToBe(
          CATALOG_FIXTURE,
          remaining[0]?.pluginId,
          "remaining panel is owned by the first plugin"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { beforeUpdate, afterUpdate, added: addedChange },
        });
      } finally {
        await catalogStream.close();
      }
    }
  );
});
