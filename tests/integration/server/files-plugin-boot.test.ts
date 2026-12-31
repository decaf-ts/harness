import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  postJson,
  putJson,
  request,
  serverUrl,
} from "./server-support";
import {
  bootHarnessFromLib,
  countReferences,
  FILES_PLUGIN,
  filesPluginDirectory,
  libEventBus,
  libSessionsApi,
  messageText,
  type CapturedLlmRequest,
  type LibEventBus,
  type LibSessionsApi,
} from "./files-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const SECRET_BODY = "HIDDEN_FILE_BODY_DO_NOT_LEAK";
const FILES_PLUGIN_VERSION = (
  JSON.parse(readFileSync(join(__dirname, "../../../plugins/files/package.json"), "utf8")) as {
    version: string;
  }
).version;
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-files-boot-"));
const homeRoot = mkdtempSync(join(tmpdir(), "harness-files-boot-home-"));
const previousHome = process.env.HOME;
mkdirSync(join(workspaceRoot, "src"), { recursive: true });
mkdirSync(join(workspaceRoot, "assets"), { recursive: true });
writeFileSync(join(workspaceRoot, "README.md"), "workspace readme", "utf8");
writeFileSync(join(workspaceRoot, "notes.txt"), "plain notes", "utf8");
writeFileSync(
  join(workspaceRoot, "src", "secret.txt"),
  SECRET_BODY,
  "utf8"
);
writeFileSync(join(workspaceRoot, "assets", "logo.svg"), "<svg />", "utf8");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HOME = homeRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: files plugin activation, search, settings and request rewrite", () => {
  const reporter = installReporter("integration-server-files-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let bus: LibEventBus;
  let sessionsApi: LibSessionsApi;
  let captured: CapturedLlmRequest[] = [];
  let disposeObserver: (() => void) | undefined;

  async function sendAndWait(sessionId: string, content: string): Promise<void> {
    await postJson(`${baseUrl}/sessions/${sessionId}/messages`, { content });
    await sessionsApi.whenIdle(sessionId);
    const failure = sessionsApi.failureOf(sessionId);
    if (failure) throw new Error(`turn failed: ${failure}`);
  }

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2011-files-boot" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN],
    });
    baseUrl = serverUrl(server);
    bus = await libEventBus();
    sessionsApi = await libSessionsApi();
  });

  afterAll(async () => {
    disposeObserver?.();
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(homeRoot);
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
  });

  void itReportsOnFailure(
    "STEP 1 - the real loader activates the files plugin, mounts /files and indexes the workspace",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === FILES_PLUGIN);
      report.assertToBeDefined(plugin, "files plugin discovered");
      report.assertToBe(FILES_PLUGIN_VERSION, plugin?.version, "files plugin version");
      report.assertToBe(
        filesPluginDirectory(),
        plugin?.directory,
        "files plugin resolved through the workspace symlink"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === FILES_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "files plugin enabled");
      report.assertToEqual(["files"], status?.bundles, "files bundle resolved");
      report.assertToBe("process", status?.trustModel, "files trust model");
      report.assertToBe(undefined, status?.error, "files plugin has no error");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        true,
        plugins.body.find((entry) => entry.name === FILES_PLUGIN)?.enabled,
        "GET /plugins reports enabled"
      );

      const settings = await request<Record<string, any>>(
        `${baseUrl}/files/settings`
      );
      report.assertToBe(200, settings.status, "GET /files/settings status");
      report.assertToBe(true, settings.body.enabled, "default enabled");
      report.assertToEqual(
        ["desktop.ini", "Thumbs.db", ".DS_Store"],
        settings.body.ignoreFiles,
        "default ignore files"
      );
      report.assertToBe(
        false,
        settings.body.ignoreFilesConfigured,
        "default filters are not configured"
      );
      report.assertToEqual([], settings.body.workspaceIgnoreFiles, "default workspace filters");
      report.assertToBe(
        true,
        settings.body.ignorePastedMentions,
        "default pasted mention policy"
      );

      const search = await request<Record<string, any>>(
        `${baseUrl}/files/search`
      );
      report.assertToBe(200, search.status, "GET /files/search status");
      const relatives = ((search.body.files ?? []) as Array<Record<string, any>>).map(
        (entry) => entry.relative
      );
      report.assertToEqual(
        [
          "README.md",
          "assets",
          "assets/logo.svg",
          "notes.txt",
          "src",
          "src/secret.txt",
        ],
        relatives,
        "indexed workspace paths"
      );
      report.assertToBe(
        "dir",
        ((search.body.files ?? []) as Array<Record<string, any>>).find(
          (entry) => entry.relative === "src"
        )?.kind,
        "directories are indexed"
      );
      report.assertToBe(false, search.body.truncated, "index not truncated");
      report.assertToBe(
        false,
        search.text.includes(SECRET_BODY),
        "search response never carries file bytes"
      );

      const unknown = await request<Record<string, any>>(
        `${baseUrl}/files/search?sessionId=missing-session`
      );
      report.assertToBe(404, unknown.status, "unknown session is 404");

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "files search session" }
      );
      report.assertToBe(201, created.status, "session create status");
      const sessionId = String(created.body.sessionId);
      const known = await request<Record<string, any>>(
        `${baseUrl}/files/search?sessionId=${encodeURIComponent(sessionId)}`
      );
      report.assertToBe(200, known.status, "known session is accepted");
      report.assertToBe(
        relatives.length,
        ((known.body.files ?? []) as Array<Record<string, any>>).length,
        "known session gets the same index"
      );

      await submitReport(reporter, report, {
        status: search.status,
        data: { plugin, status, settings: settings.body, relatives },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a real mock-LLM turn receives existence-only references on the last user message only",
    async () => {
      const report = newReport();
      captured = [];
      disposeObserver = bus.register<CapturedLlmRequest>(
        "agent/request",
        "serial",
        (payload) => {
          captured.push(JSON.parse(JSON.stringify(payload)));
          return payload;
        }
      );

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "files rewrite session" }
      );
      const sessionId = String(created.body.sessionId);

      await sendAndWait(sessionId, "please read @README.md");
      await sendAndWait(
        sessionId,
        "check @src/secret.txt and @README.md and @src/secret.txt"
      );

      report.assertToBe(2, captured.length, "one captured request per turn");
      const second = captured[1];
      const messages = second.messages ?? [];
      const userMessages = messages.filter((message) => message.role === "user");
      report.assertToBe(2, userMessages.length, "both user messages are present");
      const firstText = messageText(userMessages[0]);
      const lastText = messageText(userMessages[1]);
      report.assertToBe(
        false,
        firstText.includes("<workspace-reference"),
        "earlier user messages are not rewritten"
      );
      report.assertToBe(
        true,
        lastText.includes(
          '<workspace-reference path="src/secret.txt" kind="file" />'
        ),
        "file reference injected"
      );
      report.assertToBe(
        true,
        lastText.includes('<workspace-reference path="README.md" kind="file" />'),
        "second reference injected"
      );
      report.assertToBe(
        2,
        countReferences(lastText),
        "duplicate tokens deduplicate to one reference each"
      );
      report.assertToBe(
        false,
        JSON.stringify(second).includes(SECRET_BODY),
        "file body never reaches the model request"
      );
      report.assertToBe(
        "mock-model",
        second.model,
        "turn went through the real mock provider"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { lastText, firstText, model: second.model },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - PUT /files/settings updates every field, validates payloads and re-filters the index",
    async () => {
      const report = newReport();

      const ignored = await putJson<Record<string, any>>(
        `${baseUrl}/files/settings`,
        { field: "ignoreFiles", value: ["README.md"] }
      );
      report.assertToBe(200, ignored.status, "ignoreFiles status");
      report.assertToEqual(["README.md"], ignored.body.ignoreFiles, "ignoreFiles value");
      report.assertToBe(true, ignored.body.ignoreFilesConfigured, "filters marked configured");

      const withoutReadme = await request<Record<string, any>>(
        `${baseUrl}/files/search`
      );
      const afterGlobal = ((withoutReadme.body.files ?? []) as Array<Record<string, any>>).map(
        (entry) => entry.relative
      );
      report.assertToBe(false, afterGlobal.includes("README.md"), "global filter applied");

      const workspaceRules = await putJson<Record<string, any>>(
        `${baseUrl}/files/settings`,
        {
          field: "workspaceIgnoreFiles",
          value: [{ workspace: workspaceRoot, ignoreFiles: ["secret.txt"] }],
        }
      );
      report.assertToBe(200, workspaceRules.status, "workspaceIgnoreFiles status");
      report.assertToBe(
        1,
        (workspaceRules.body.workspaceIgnoreFiles as Array<Record<string, any>>)
          .length,
        "workspace filter stored"
      );

      const withoutSecret = await request<Record<string, any>>(
        `${baseUrl}/files/search`
      );
      const afterWorkspace = (
        (withoutSecret.body.files ?? []) as Array<Record<string, any>>
      ).map((entry) => entry.relative);
      report.assertToBe(
        false,
        afterWorkspace.includes("src/secret.txt"),
        "workspace filter applied"
      );
      report.assertToBe(true, afterWorkspace.includes("notes.txt"), "other files remain");

      const pastedOff = await putJson<Record<string, any>>(
        `${baseUrl}/files/settings`,
        { field: "ignorePastedMentions", value: false }
      );
      report.assertToBe(200, pastedOff.status, "ignorePastedMentions status");
      report.assertToBe(false, pastedOff.body.ignorePastedMentions, "pasted policy stored");

      for (const [label, body] of [
        ["empty body", {}],
        ["missing value", { field: "enabled" }],
        ["non-boolean enabled", { field: "enabled", value: "yes" }],
        ["non-array ignoreFiles", { field: "ignoreFiles", value: "x" }],
        [
          "nested quantifier",
          {
            field: "ignoreFiles",
            value: [{ kind: "regex", pattern: "(a+)+", caseSensitive: false }],
          },
        ],
        ["unknown field", { field: "bogus", value: true }],
      ] as const) {
        const invalid = await putJson<Record<string, any>>(
          `${baseUrl}/files/settings`,
          body
        );
        report.assertToBe(400, invalid.status, `${label} is 400`);
      }

      const disabled = await putJson<Record<string, any>>(
        `${baseUrl}/files/settings`,
        { field: "enabled", value: false }
      );
      report.assertToBe(200, disabled.status, "disable status");
      report.assertToBe(false, disabled.body.enabled, "disabled stored");

      const blocked = await request<Record<string, any>>(
        `${baseUrl}/files/search`
      );
      report.assertToBe(403, blocked.status, "disabled search is 403");

      const enabled = await putJson<Record<string, any>>(
        `${baseUrl}/files/settings`,
        { field: "enabled", value: true }
      );
      report.assertToBe(200, enabled.status, "re-enable status");
      report.assertToBe(true, enabled.body.enabled, "enabled stored");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          ignored: ignored.body,
          afterGlobal,
          afterWorkspace,
          disabled: disabled.body,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - request injection honours the enabled flag and the pasted mention policy",
    async () => {
      const report = newReport();
      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "files gating session" }
      );
      const sessionId = String(created.body.sessionId);

      await putJson(`${baseUrl}/files/settings`, {
        field: "enabled",
        value: false,
      });
      captured = [];
      await sendAndWait(sessionId, "look at @README.md");
      report.assertToBe(1, captured.length, "disabled turn captured");
      report.assertToBe(
        0,
        countReferences(messageText(
          [...(captured[0].messages ?? [])]
            .reverse()
            .find((message) => message.role === "user")
        )),
        "disabled settings skip injection"
      );

      await putJson(`${baseUrl}/files/settings`, {
        field: "enabled",
        value: true,
      });
      await putJson(`${baseUrl}/files/settings`, {
        field: "ignorePastedMentions",
        value: false,
      });
      captured = [];
      await sendAndWait(sessionId, "pasted @\u2060README.md");
      const policyOffText = messageText(
        [...(captured[0].messages ?? [])]
          .reverse()
          .find((message) => message.role === "user")
      );
      report.assertToBe(
        1,
        countReferences(policyOffText),
        "policy off treats a pasted token as a reference"
      );

      await putJson(`${baseUrl}/files/settings`, {
        field: "ignorePastedMentions",
        value: true,
      });
      captured = [];
      await sendAndWait(sessionId, "pasted @\u2060README.md");
      const policyOnText = messageText(
        [...(captured[0].messages ?? [])]
          .reverse()
          .find((message) => message.role === "user")
      );
      report.assertToBe(
        0,
        countReferences(policyOnText),
        "policy on keeps pasted tokens as prose"
      );
      report.assertToBe(
        false,
        policyOnText.includes("\u2060"),
        "policy on strips the paste marker"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { policyOffText, policyOnText },
      });
    }
  );
});
