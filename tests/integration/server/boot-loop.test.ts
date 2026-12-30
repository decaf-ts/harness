import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Model } from "@decaf-ts/decorator-validation";
import {
  FixtureWidget,
  FixtureWidgetPanel,
  installFixtureModels,
} from "./fixtures/plugins/harness-fixture-plugin/models";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  waitFor,
} from "../../unit/core/tools/support";
import {
  BROKEN_BUNDLE_PLUGIN,
  BROKEN_MANIFEST_PLUGIN,
  EXTRA_PLUGIN,
  FIXTURE_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  assistantText,
  bootHarness,
  openSseStream,
  postJson,
  promptsOf,
  putJson,
  request,
  seedWorkspaceSkill,
  serverUrl,
  sessionsApi,
  toolsOf,
  waitForSseEvents,
  waitForSseFrame,
  type SessionsApiLike,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-server-workspace-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
installFixtureModels();

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: boot, sessions, settings, skills, plugins, SSE", () => {
  const reporter = installReporter("integration-server-boot-loop");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let api: SessionsApiLike;

  beforeAll(async () => {
    seedWorkspaceSkill(
      workspaceRoot,
      "fixture-skill",
      "Fixture skill body served from the project layer.\n\nSecond paragraph.",
      "Fixture skill description"
    );
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1785-boot-loop" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [
        FIXTURE_PLUGIN,
        EXTRA_PLUGIN,
        BROKEN_MANIFEST_PLUGIN,
        BROKEN_BUNDLE_PLUGIN,
      ],
    });
    baseUrl = serverUrl(server);
    api = await sessionsApi(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the full mock turn loop lands the ordered durable events and exposes sessions and settings",
    async () => {
      const report = newReport();
      const created = await postJson(`${baseUrl}/sessions`, {
        title: "server loop",
      });
      report.assertToBe(201, created.status, "create session status");
      const sessionId = created.body.sessionId as string;
      report.assertToBeDefined(sessionId, "session id");

      const sent = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
        content: "hello harness",
      });
      report.assertToBe(201, sent.status, "send message status");
      report.assertToBe(true, sent.body.accepted, "message accepted");

      await api.whenIdle(sessionId);
      report.assertToBe(undefined, api.failureOf(sessionId), "turn failure");

      const events = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      report.assertToBe(200, events.status, "events status");
      const types = events.body.map((event) => event.type);
      for (const required of [
        "turn/start",
        "user/message",
        "assistant/message",
        "turn/end",
      ]) {
        report.assertToBeGreaterThanOrEqual(
          0,
          types.indexOf(required),
          `event ${required} present`
        );
      }
      report.assertToBe(
        true,
        types.indexOf("turn/start") < types.indexOf("user/message"),
        "turn/start precedes user/message"
      );
      report.assertToBe(
        true,
        types.indexOf("user/message") < types.indexOf("assistant/message"),
        "user/message precedes assistant/message"
      );
      report.assertToBe(
        true,
        types.indexOf("assistant/message") < types.indexOf("turn/end"),
        "assistant/message precedes turn/end"
      );

      const assistant = events.body.find(
        (event) => event.type === "assistant/message"
      );
      report.assertToBeDefined(assistant, "assistant event");
      report.assertToBe(
        "Mock response: hello harness",
        assistantText(assistant?.payload ?? {}),
        "assistant content"
      );

      const sessions = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions`
      );
      report.assertToBe(200, sessions.status, "sessions status");
      report.assertToBe(
        true,
        sessions.body.some((session) => session.sessionId === sessionId),
        "created session is listed"
      );

      const settings = await request<Record<string, any>>(`${baseUrl}/settings`);
      report.assertToBe(200, settings.status, "settings status");
      report.assertToBe("global", settings.body.id, "settings singleton id");
      report.assertToBe(
        "mock",
        settings.body.values?.llm?.provider,
        "settings llm provider"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { types, assistant: assistant?.payload ?? {} },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - skills list, load and self-update through the project layer",
    async () => {
      const report = newReport();
      const catalog = await request<Array<Record<string, any>>>(
        `${baseUrl}/skills`
      );
      report.assertToBe(200, catalog.status, "skills status");
      const skill = catalog.body.find(
        (entry) => entry.name === "fixture-skill"
      );
      report.assertToBeDefined(skill, "fixture skill listed");
      report.assertToBe("project", skill?.source, "fixture skill source");
      report.assertToBe(
        "Fixture skill description",
        skill?.description,
        "fixture skill description"
      );

      const loaded = await postJson<Record<string, any>>(
        `${baseUrl}/skills/fixture-skill`,
        {}
      );
      report.assertToBe(201, loaded.status, "skill load status");
      report.assertToContain(
        loaded.body.content,
        "Fixture skill body served from the project layer.",
        "loaded skill content"
      );

      const saved = await postJson<Record<string, any>>(
        `${baseUrl}/skills/fixture-skill`,
        {
          content: "Updated skill body written by the self-update path.",
          layer: "project",
        }
      );
      report.assertToBe(201, saved.status, "skill save status");
      report.assertToBe("project", saved.body.source, "saved skill source");
      report.assertToContain(
        saved.body.content,
        "Updated skill body written by the self-update path.",
        "saved skill content"
      );

      const reloaded = await postJson<Record<string, any>>(
        `${baseUrl}/skills/fixture-skill`,
        {}
      );
      report.assertToContain(
        reloaded.body.content,
        "Updated skill body written by the self-update path.",
        "reloaded skill content"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog: catalog.body, saved: saved.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - PUT /settings merges values into the singleton row and GET returns them",
    async () => {
      const report = newReport();
      const updated = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
        guard: "never",
        feature: { enabled: true },
      });
      report.assertToBe(200, updated.status, "settings update status");
      report.assertToBe("global", updated.body.id, "settings id");
      report.assertToBe("never", updated.body.values?.guard, "guard merged");
      report.assertToBe(
        true,
        updated.body.values?.feature?.enabled,
        "nested feature merged"
      );
      report.assertToBe(
        "mock",
        updated.body.values?.llm?.provider,
        "existing value retained"
      );

      const read = await request<Record<string, any>>(`${baseUrl}/settings`);
      report.assertToBe("global", read.body.id, "settings read id");
      report.assertToBe("never", read.body.values?.guard, "guard persisted");
      report.assertToBe(
        true,
        read.body.values?.feature?.enabled,
        "feature persisted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { settings: read.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - the plugin fixture adds a model route, tool, prompt section and observable UI metadata",
    async () => {
      const report = newReport();
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const fixture = plugins.body.find(
        (plugin) => plugin.name === FIXTURE_PLUGIN
      );
      report.assertToBeDefined(fixture, "fixture plugin discovered");
      report.assertToBe(true, fixture?.enabled, "fixture plugin enabled");
      report.assertToBe("1.2.3", fixture?.version, "fixture plugin version");
      report.assertToBe(
        "process",
        fixture?.trustModel,
        "fixture plugin trust model"
      );
      report.assertToEqual(
        ["fixture-widgets"],
        fixture?.bundles,
        "fixture plugin bundle list"
      );
      const extra = plugins.body.find((plugin) => plugin.name === EXTRA_PLUGIN);
      report.assertToBe(true, extra?.enabled, "extra plugin enabled");

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/harness-fixture-widgets`,
        { id: "widget-1", label: "Widget One", note: "created by route" }
      );
      report.assertToBe(201, created.status, "plugin model create status");
      report.assertToBe("Widget One", created.body.label, "created widget label");
      const read = await request<Record<string, any>>(
        `${baseUrl}/harness-fixture-widgets/widget-1`
      );
      report.assertToBe(200, read.status, "plugin model read status");
      report.assertToBe("created by route", read.body.note, "read widget note");

      report.assertToBe(
        true,
        Model.isModel(FixtureWidget),
        "fixture widget is a model"
      );
      report.assertToBe(
        "section",
        Model.uiModelOf(FixtureWidgetPanel)?.tag,
        "UI model extension tag"
      );
      report.assertToBe(
        "fixture-widget-panel",
        Model.uiModelOf(FixtureWidgetPanel)?.props?.class,
        "UI model extension props"
      );
      report.assertToBe(
        "ngx-decaf-crud-field",
        Model.uiElementOf(FixtureWidget, "label")?.tag,
        "UI element metadata"
      );

      report.assertToBeDefined(
        toolsOf().get("fixture_echo"),
        "fixture tool registered"
      );
      const assembled = await promptsOf().assemble({});
      report.assertToContain(
        assembled.system,
        "FIXTURE PROMPT SECTION",
        "fixture prompt section present"
      );

      const disabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${FIXTURE_PLUGIN}/disable`,
        { method: "POST" }
      );
      report.assertToBe(201, disabled.status, "disable plugin status");
      report.assertToBe(false, disabled.body.enabled, "plugin disabled");
      report.assertToBe(undefined, toolsOf().get("fixture_echo"), "tool unwound");
      report.assertToBe(
        false,
        (await promptsOf().assemble({})).system.includes(
          "FIXTURE PROMPT SECTION"
        ),
        "prompt section unwound"
      );

      const enabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${FIXTURE_PLUGIN}/enable`,
        { method: "POST" }
      );
      report.assertToBe(201, enabled.status, "enable plugin status");
      report.assertToBe(true, enabled.body.enabled, "plugin re-enabled");
      report.assertToBeDefined(
        toolsOf().get("fixture_echo"),
        "tool restored"
      );
      report.assertToContain(
        (await promptsOf().assemble({})).system,
        "FIXTURE PROMPT SECTION",
        "prompt section restored"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { plugins: plugins.body, widget: read.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - broken manifest and broken bundle surface PluginLoadError",
    async () => {
      const report = newReport();
      const { PluginLoadError } = await import(
        "../../../src/shared/errors"
      );
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      const brokenManifest = plugins.body.find(
        (plugin) => plugin.name === BROKEN_MANIFEST_PLUGIN
      );
      const brokenBundle = plugins.body.find(
        (plugin) => plugin.name === BROKEN_BUNDLE_PLUGIN
      );
      report.assertToBeDefined(brokenManifest, "broken manifest discovered");
      report.assertToBeDefined(brokenBundle, "broken bundle discovered");
      report.assertToBe(false, brokenManifest?.enabled, "broken manifest disabled");
      report.assertToBe(false, brokenBundle?.enabled, "broken bundle disabled");
      report.assertToContain(
        brokenManifest?.error,
        "PluginLoadError",
        "broken manifest error"
      );
      report.assertToContain(
        brokenBundle?.error,
        "PluginLoadError",
        "broken bundle error"
      );

      let manifestError: { name?: string } | undefined;
      try {
        await server.loader.activate(BROKEN_MANIFEST_PLUGIN);
      } catch (error) {
        manifestError = error as { name?: string };
      }
      report.assertToBeDefined(manifestError, "broken manifest threw");
      report.assertToBe(
        true,
        manifestError instanceof PluginLoadError,
        "manifest failure is a PluginLoadError"
      );

      let bundleError: { name?: string } | undefined;
      try {
        await server.loader.activate(BROKEN_BUNDLE_PLUGIN);
      } catch (error) {
        bundleError = error as { name?: string };
      }
      report.assertToBeDefined(bundleError, "broken bundle threw");
      report.assertToContain(
        String((bundleError as { message?: string })?.message ?? ""),
        "PluginLoadError",
        "bundle failure carries the PluginLoadError context"
      );
      report.assertToBe(
        true,
        bundleError instanceof PluginLoadError,
        "bundle registration failure is a real PluginLoadError instance"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { plugins: plugins.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - SSE streams live frames over loopback and filters durable events by session",
    async () => {
      const report = newReport();
      const first = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
        title: "sse first",
      });
      const second = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
        title: "sse second",
      });
      const firstId = first.body.sessionId as string;
      const secondId = second.body.sessionId as string;

      const unfiltered = await openSseStream(`${baseUrl}/sse/events/stream`);
      try {
        report.assertToBe(200, unfiltered.response.status, "sse response status");
        report.assertToContain(
          unfiltered.response.headers.get("content-type") ?? "",
          "text/event-stream",
          "sse content type"
        );
        await sleep(50);

        await postJson(`${baseUrl}/sessions/${firstId}/messages`, {
          content: "hello sse",
        });
        await api.whenIdle(firstId);
        const observed = await waitForSseEvents(unfiltered.frames, [
          "agent/created",
          "session/event",
          "turn/start",
          "assistant/message",
          "turn/end",
        ]);
        for (const type of [
          "agent/created",
          "session/event",
          "turn/start",
          "assistant/message",
          "turn/end",
        ]) {
          report.assertToContain(observed, type, `observed ${type}`);
        }

        const assistantFrame = unfiltered.frames.find(
          (frame) => frame.event === "assistant/message"
        );
        report.assertToBeDefined(assistantFrame, "live assistant/message frame");
        report.assertToContain(
          JSON.stringify(assistantFrame?.data ?? {}),
          "Mock response: hello sse",
          "live assistant content"
        );
      } finally {
        await unfiltered.close();
      }

      const filtered = await openSseStream(
        `${baseUrl}/sse/events/stream?sessionId=${firstId}`
      );
      try {
        report.assertToBe(200, filtered.response.status, "filtered sse status");
        await sleep(50);

        await server.sessions.append(firstId, "session/updated", {
          sessionId: firstId,
          note: "filter marker",
        });
        await waitForSseFrame(
          filtered.frames,
          (frame) =>
            frame.event === "session/event" &&
            frame.data?.type === "session/updated"
        );

        await postJson(`${baseUrl}/sessions/${firstId}/messages`, {
          content: "second filtered turn",
        });
        await api.whenIdle(firstId);
        const durableAssistant = await waitForSseFrame(
          filtered.frames,
          (frame) =>
            frame.event === "session/event" &&
            frame.data?.type === "assistant/message"
        );
        report.assertToBe(
          firstId,
          durableAssistant.data?.sessionId,
          "durable assistant frame session id"
        );

        const liveUser = await waitForSseFrame(
          filtered.frames,
          (frame) =>
            frame.event === "user/message" &&
            frame.data?.sessionId === firstId
        );
        report.assertToBe(
          firstId,
          liveUser.data?.sessionId,
          "live user/message session id"
        );
        report.assertToBeDefined(
          liveUser.data?.turnId,
          "live user/message turn id"
        );

        const liveAssistant = await waitForSseFrame(
          filtered.frames,
          (frame) =>
            frame.event === "assistant/message" &&
            frame.data?.sessionId === firstId
        );
        report.assertToBe(
          firstId,
          liveAssistant.data?.sessionId,
          "live assistant/message session id"
        );
        report.assertToContain(
          assistantText(liveAssistant.data ?? {}),
          "Mock response: second filtered turn",
          "live assistant/message content"
        );

        await postJson(`${baseUrl}/sessions/${secondId}/messages`, {
          content: "other session traffic",
        });
        await api.whenIdle(secondId);
        const secondHistory = await waitFor(
          async () => {
            const history = await request<Array<Record<string, any>>>(
              `${baseUrl}/sessions/${secondId}/events`
            );
            return history.body;
          },
          (history) =>
            history.some((event) => event.type === "assistant/message"),
          5000,
          25
        );
        report.assertToBe(
          true,
          secondHistory.some((event) => event.type === "assistant/message"),
          "second session turn actually ran"
        );
        await sleep(100);

        const leaked = filtered.frames.filter(
          (frame) => frame.data?.sessionId === secondId
        );
        report.assertToBe(0, leaked.length, "other session frames filtered");
        const wrongSession = filtered.frames.filter(
          (frame) =>
            frame.data?.sessionId !== undefined &&
            frame.data.sessionId !== firstId
        );
        report.assertToBe(0, wrongSession.length, "only the filtered session seen");
        report.assertToBeGreaterThan(
          0,
          filtered.frames.filter((frame) => frame.data?.sessionId === firstId)
            .length,
          "first session frames observed"
        );
        report.assertToBe(
          true,
          filtered.frames.some(
            (frame) =>
              frame.event === "session/event" &&
              frame.data?.type === "assistant/message" &&
              frame.data?.sessionId === firstId
          ),
          "filtered stream carries the durable assistant event"
        );
      } finally {
        await filtered.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { unfiltered: unfiltered.frames.map((frame) => frame.event) },
      });
    }
  );
});
