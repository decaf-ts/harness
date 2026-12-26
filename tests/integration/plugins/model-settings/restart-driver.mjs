/**
 * One server life of the restart suite, in a process of its own, so that nothing survives between
 * two lives except the data root. Run as `node restart-driver.mjs <save|read|legacy> <workspaceDir>`
 * with `PERSISTENCE__ROOT`, `HOME` and `HARNESS__HOME` on temporary folders; prints one JSON line.
 */
import "reflect-metadata";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { ModelService, Service } from "@decaf-ts/core";
import { bootstrapHarnessServer } from "../../../../lib/esm/backend/server/bootstrap.js";

const [phase, workspaceDir] = process.argv.slice(2);
const server = await bootstrapHarnessServer({
  persistence: { adapter: "fs", alias: "restart" },
  port: 0,
  host: "127.0.0.1",
  patchPath: false,
  pluginRoots: [],
  // The dummy is found only by its folder (`decaf.plugin.reference`); the list replaces the own search of the server.
  pluginDirs: readdirSync("plugins").map((name) => join(process.cwd(), "plugins", name)),
  enabledPlugins: ["webhook", "hooks", "git", "core", "dummy", "genui", "memory", "modlens"].map((id) => `@decaf-ts/harness-${id}`),
});
await server.listen();
const base = `http://127.0.0.1:${server.app.getHttpServer().address().port}`;

async function call(path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, body: json };
}

const WEBHOOK = {
  enabled: true,
  source: "kept",
  path: "/webhooks/github/kept",
  secretEnv: "KEPT_SECRET_ENV",
  maxBodyBytes: 2048,
};
const HOOKS = {
  enabled: true,
  defaultTimeoutSec: 42,
  stderrSummaryMaxChars: 321,
  maxStopContinuations: 2,
  envPassthrough: ["KEPT_NAME"],
  projectDir: "",
  pluginRoot: "",
  sources: [{ id: "mine", scope: "user", dialect: "codex", path: "~/kept.json" }],
};
const SKILLS = {
  catalogDescriptionMaxLength: 123,
  excludedSkills: ["left-out"],
  customRoots: ["/tmp/a,b"],
  watch: false,
};

const WORKSPACE = { workFolder: "docs", defaultEditor: "code.desktop" };
const GENERAL = { language: "pt", fontSize: 18, heroHeadline: "Kept", connection: "websocket" };

/** Leaves groups in the general row, as an earlier version did. */
async function writeOldGroups(groups) {
  const { HARNESS_SETTINGS_ID, Settings } = await import("../../../../lib/esm/backend/server/models/Settings.js");
  const general = ModelService.forModel(Settings);
  const row = await general.read(HARNESS_SETTINGS_ID);
  await general.update(new Settings({ id: row.id, values: { ...row.values, ...groups }, updatedAt: new Date() }));
}

async function writeOldGroup(catalogDescriptionMaxLength) {
  await writeOldGroups({ skills: { ...SKILLS, catalogDescriptionMaxLength } });
}

const out = {};
/** The settings in force, then every answer of the routes, around a bad value, a save and the switch. */
const PLUGIN_SETTINGS = {
  genui: {
    bad: { fenceSection: "nope" },
    change: { renderUi: false, fenceFeedback: true },
    tool: "validate_decaf_ui",
  },
  memory: {
    bad: { maxSnapshotCharacters: -1 },
    change: { viewRoute: true, skillsCustomRoot: "" },
    tool: "mnemon_view_action",
  },
  modlens: {
    bad: { toolName: "todo_read" },
    change: { toolName: "kept_read_image", allowRemoteImages: false, model: "" },
    tool: "kept_read_image",
  },
};
/** Saves with the plugin on: the tools follow at once, also on a second save. */
const LIVE = {
  genui: [{ renderUi: false }, ["render_ui"]],
  memory: [{ viewRoute: true }, ["mnemon_view_route"]],
  modlens: [{ toolName: "live_read_image" }, ["live_read_image", "modlens_read_image"]],
};
const hasTool = (name) => Service.get("harness-tools").has(name);
const toggle = async (id, action) => { const r = await call(`/plugins/${encodeURIComponent(`@decaf-ts/harness-${id}`)}/${action}`, "POST", {}); return r.status; };
async function item(name, task) {
  try {
    out[name] = await task();
  } catch (error) {
    out[name] = { error: String(error?.stack ?? error) };
  }
}

const workspaceId =
  (await call("/workspaces", "POST", { path: workspaceDir })).body?.workspace?.workspaceId;
const git = `/workspaces/${workspaceId}/git`;

if (phase === "save") {
  for (const [id, { bad, change, tool }] of Object.entries(PLUGIN_SETTINGS)) {
    await item(id, async () => {
      const path = `/${id}/settings`;
      const initial = (await call(path)).body;
      const invalid = (await call(path, "PUT", bad)).status;
      const unknown = (await call(path, "PUT", { apiKey: "x" })).status;
      const unchanged = (await call(path)).body;
      const [patch, tools] = LIVE[id];
      const before = tools.map(hasTool);
      const statuses = [(await call(path, "PUT", patch)).status, (await call(path, "PUT", patch)).status];
      const live = { before, statuses, after: tools.map(hasTool) };
      const off = await toggle(id, "disable");
      const saved = await call(path, "PUT", change);
      const whileOff = hasTool(tool);
      const on = await toggle(id, "enable");
      return { live, initial, invalid, unknown, unchanged, off, saved: saved.status, whileOff, on, tool: hasTool(tool), answer: saved.body };
    });
  }
  await item("webhook", async () => ({
    invalid: (await call("/webhooks/settings", "POST", { ...WEBHOOK, secretEnv: "not a name" })).status,
    unknown: (await call("/webhooks/settings", "POST", { ...WEBHOOK, secret: "value" })).status,
    saved: (await call("/webhooks/settings", "POST", WEBHOOK)).status,
    // Applied without a restart: the new path is served (400 for the missing headers, not 404).
    ingress: (await call(WEBHOOK.path, "POST", {})).status,
  }));
  await item("hooks", async () => ({
    invalid: (await call("/hooks/settings", "POST", { ...HOOKS, defaultTimeoutSec: "42" })).status,
    saved: (await call("/hooks/settings", "POST", HOOKS)).status,
    live: (await call("/hooks/sources")).body?.settings,
  }));
  await item("general", async () => ({
    invalid: (await call("/general-settings", "PUT", { language: "en", fontSize: 99 })).status,
    saved: (await call("/general-settings", "PUT", GENERAL)).status,
  }));
  await item("generalFilter", async () => {
    const { childEnvironment } = await import("../../../../lib/esm/backend/core/tools/childEnvironment.js");
    const source = {
      PATH: "/bin",
      HTTPS_PROXY: "http://proxy.test:3128",
      FAKE_API_KEY: "fake-key",
      FAKE_TOKEN: "fake-token",
      HARNESS__X: "fake-internal",
    };
    const keys = () => Object.keys(childEnvironment({}, { source })).sort();
    const before = keys();
    const saved = (await call("/general-settings", "PUT", { commandEnvFilter: ["FAKE_TOKEN"] })).status;
    const live = keys();
    const emptied = (await call("/general-settings", "PUT", { commandEnvFilter: [] })).status;
    const afterEmpty = keys();
    return { before, saved, live, emptied, afterEmpty };
  });
  await item("workspace", async () => ({
    invalid: (await call("/workspace-settings", "PUT", { sidebarActions: "list", workFolder: "/abs" })).status,
    saved: (await call("/workspace-settings", "PUT", WORKSPACE)).status,
  }));
  await item("dummy", async () => ({
    invalid: (await call("/dummy/settings", "PUT", { repeat: "2" })).status,
    saved: (await call("/dummy/settings", "PUT", { reply: "kept", repeat: 2, letters: "upper", lines: true })).status,
    note: (await call("/dummy/notes", "POST", { text: "kept" })).status,
  }));
  await item("skills", async () => (await call("/settings", "PUT", { skills: SKILLS })).status);
  await item("git", async () => {
    const before = (await call(`${git}/config`)).body?.redactDiff;
    const saved = (await call(`${git}/redaction`, "POST", { redactDiff: false })).status;
    // The settings page saves the other fields through the plugin configuration.
    const page = (await call("/plugins/git/config", "POST", { config: { autoIsolate: true }, merge: true })).status;
    return { before, saved, page };
  });
}

if (phase === "read") {
  for (const [id, { tool }] of Object.entries(PLUGIN_SETTINGS)) {
    await item(id, async () => ({ settings: (await call(`/${id}/settings`)).body, tool: hasTool(tool), generated: (await call(`/harness-${id}-settings/${id}`)).status }));
  }
  await item("webhook", async () => (await call("/webhooks/settings")).body?.settings);
  await item("hooks", async () => (await call("/hooks/sources")).body?.settings);
  await item("skills", async () => (await call("/settings")).body?.values?.skills);
  await item("git", async () => (await call(`${git}/config`)).body?.redactDiff);
  await item("general", async () => (await call("/general-settings")).body);
  await item("generalFilter", async () => {
    const { childEnvironment } = await import("../../../../lib/esm/backend/core/tools/childEnvironment.js");
    const source = {
      PATH: "/bin",
      HTTPS_PROXY: "http://proxy.test:3128",
      FAKE_API_KEY: "fake-key",
      FAKE_TOKEN: "fake-token",
      HARNESS__X: "fake-internal",
    };
    const answer = (await call("/general-settings")).body;
    return {
      stored: answer?.commandEnvFilter,
      keys: Object.keys(childEnvironment({}, { source })).sort(),
    };
  });
  await item("workspace", async () => (await call("/workspace-settings")).body);
  await item("dummy", async () => ({ settings: (await call("/dummy/settings")).body, notes: (await call("/dummy/notes")).body }));
  await item("generated", async () => {
    const status = async (path) => (await call(path)).status;
    return {
      control: await status("/harness-git-settings/git"),
      webhook: await status("/harness-webhook-settings/webhook"),
      hooks: await status("/harness-hooks-settings/hooks"),
      skills: await status("/harness-skill-settings/skills"),
      general: await status("/harness-general-settings/general"),
      workspace: await status("/harness-workspace-settings/workspace"),
      dummy: await status("/harness-dummy-settings/dummy"),
      dummyNotes: await status("/harness-dummy-notes/kept"),
    };
  });
  // What an earlier version left: the group inside the general row, and no row of its own.
  await item("seedLegacy", async () => {
    const { SkillSettings } = await import("../../../../lib/esm/shared/settings/SkillSettings.js");
    await ModelService.forModel(SkillSettings).delete("skills");
    await writeOldGroup(77);
    const { GeneralSettings } = await import("@decaf-ts/harness-core/shared");
    await ModelService.forModel(GeneralSettings).delete("general");
    const { WorkspaceSettings } = await import("@decaf-ts/harness-workspaces/shared");
    await ModelService.forModel(WorkspaceSettings).delete("workspace");
    await writeOldGroups({
      workspace: { sidebarActions: "list", workFolder: "old", defaultEditor: null },
      preferences: { language: "pt", fontSize: 20 },
      branding: { appTitle: "Old title", logoVersion: 2 },
    });
    return true;
  });
}

if (phase === "legacy") {
  await item("skills", async () => (await call("/settings")).body?.values?.skills);
  await item("general", async () => (await call("/general-settings")).body);
  await item("generalFilter", async () => {
    const { childEnvironment } = await import("../../../../lib/esm/backend/core/tools/childEnvironment.js");
    const source = {
      PATH: "/bin",
      HTTPS_PROXY: "http://proxy.test:3128",
      FAKE_API_KEY: "fake-key",
      FAKE_TOKEN: "fake-token",
      HARNESS__X: "fake-internal",
    };
    const answer = (await call("/general-settings")).body;
    return {
      stored: answer?.commandEnvFilter,
      keys: Object.keys(childEnvironment({}, { source })).sort(),
    };
  });
  await item("workspace", async () => (await call("/workspace-settings")).body);
  await item("generalAfter", async () => {
    await writeOldGroups({ preferences: { fontSize: 11 }, workspace: { workFolder: "ignored" } });
    return (await call("/general-settings")).body;
  });
  await item("workspaceAfter", async () => (await call("/workspace-settings")).body);
  // Moved once: what the general row says from now on is ignored.
  await item("after", async () => {
    await writeOldGroup(5);
    return (await call("/settings")).body?.values?.skills;
  });
}

await server.close();
process.stdout.write(`\nRESULT ${JSON.stringify(out)}\n`, () => process.exit(0));
