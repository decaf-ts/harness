import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * What the person chooses on a screen survives a restart: three server processes on one data root.
 * Needs the built `lib/esm` and plugin packages, as the other server suites do.
 */
describe("plugin and skill settings are stored as models", () => {
  const root = mkdtempSync(join(tmpdir(), "harness-models-"));
  const workspace = join(root, "workspace");
  let saved: any;
  let read: any;
  let legacy: any;

  function life(phase: string): any {
    const output = execFileSync(
      process.execPath,
      [join(__dirname, "model-settings", "restart-driver.mjs"), phase, workspace],
      {
        cwd: join(__dirname, "../../.."),
        env: {
          PATH: process.env.PATH,
          HOME: join(root, "home"),
          XDG_CONFIG_HOME: join(root, "home", ".config"),
          APPDATA: join(root, "home", "AppData", "Roaming"),
          HARNESS__HOME: join(root, "harness-home"),
          PERSISTENCE__ROOT: join(root, "data"),
          HARNESS__WORKSPACE__ROOT: workspace,
          HARNESS__ATTACHMENTS__ROOT: join(root, "attachments"),
          // What holds while no row was saved; a saved row wins over it.
          GENUI__FENCE__FEEDBACK: "false",
          MEMORY__TOOLS__VIEW_ROUTE: "false",
          MODLENS__DEFAULTS__TIMEOUT_MS: "1234",
          MODLENS__DEFAULTS__MODEL: "from-the-environment",
          MODLENS__PROVIDERS__GEMINI_API__API_KEY: "not-a-real-key",
        },
        encoding: "utf8",
        timeout: 120_000,
      }
    );
    return JSON.parse(output.slice(output.lastIndexOf("\nRESULT ") + 8));
  }

  /** Whether the data root holds a row of a table. */
  function stored(table: string): boolean {
    return (readdirSync(join(root, "data"), { recursive: true }) as string[]).some((path) =>
      path.includes(table)
    );
  }

  beforeAll(() => {
    execFileSync("git", ["init", "-q", workspace]);
    saved = life("save");
    read = life("read");
    legacy = life("legacy");
  }, 400_000);

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it.each([
    ["genui", { fenceFeedback: false, renderUi: true }, { fenceFeedback: true, renderUi: false }],
    ["memory", { viewRoute: false, viewAction: true }, { viewRoute: true, skillsCustomRoot: "" }],
    ["modlens", { timeoutMs: 1234, model: "from-the-environment" }, { toolName: "kept_read_image", allowRemoteImages: false, model: "", timeoutMs: 1234 }],
  ])("%s settings: the environment until saved, then the row, also while off and after a restart", (id, environment, kept) => {
    expect(saved[id]).toMatchObject({ initial: environment, invalid: 400, unknown: 400, saved: 200, whileOff: false, tool: true });
    expect(saved[id].unchanged).toEqual(saved[id].initial);
    expect(saved[id].off).toBeLessThan(300);
    expect(saved[id].on).toBeLessThan(300);
    expect(read[id].settings).toMatchObject(kept);
    expect(read[id].settings).toEqual(saved[id].answer);
    expect(read[id].tool).toBe(true);
    expect(read[id].generated).toBe(404);
    expect(JSON.stringify([saved[id], read[id]])).not.toContain("not-a-real-key");
    expect(stored(`harness_${id}_settings`)).toBe(true);
  });

  it.each([
    ["genui", [true], [false]],
    ["memory", [false], [true]],
    ["modlens", [false, true], [true, false]],
  ])("%s settings: a save applies without a restart", (id, before, after) => {
    expect(saved[id].live).toEqual({ before, statuses: [200, 200], after });
  });

  it("webhook settings: validated, applied at once and read back", () => {
    expect(saved.webhook).toMatchObject({ invalid: 400, unknown: 400, ingress: 400 });
    expect(saved.webhook.saved).toBeLessThan(300);
    expect(read.webhook).toEqual({
      enabled: true,
      source: "kept",
      path: "/webhooks/github/kept",
      secretEnv: "KEPT_SECRET_ENV",
      maxBodyBytes: 2048,
    });
    expect(stored("harness_webhook_settings")).toBe(true);
  });

  it("hooks settings: validated, applied at once and read back", () => {
    expect(saved.hooks.invalid).toBe(400);
    expect(saved.hooks.live).toMatchObject({ defaultTimeoutSec: 42 });
    expect(read.hooks).toMatchObject({
      defaultTimeoutSec: 42,
      envPassthrough: ["KEPT_NAME"],
      sources: [{ id: "mine", scope: "user", dialect: "codex", path: "~/kept.json" }],
    });
    expect(stored("harness_hooks_settings")).toBe(true);
  });

  it("skills settings: own table, and the old group is read into it once", () => {
    expect(read.skills).toEqual({
      catalogDescriptionMaxLength: 123,
      excludedSkills: ["left-out"],
      customRoots: ["/tmp/a,b"],
      watch: false,
    });
    expect(read.seedLegacy).toBe(true);
    expect(legacy.skills).toMatchObject({ catalogDescriptionMaxLength: 77, excludedSkills: ["left-out"] });
    expect(legacy.after).toMatchObject({ catalogDescriptionMaxLength: 77 });
    expect(stored("harness_skill_settings")).toBe(true);
  });

  it("C22 general settings: own table, and the old groups are copied into it once", () => {
    expect(saved.general).toEqual({ invalid: 400, saved: 200 });
    expect(read.general).toMatchObject({ language: "pt", fontSize: 18, heroHeadline: "Kept", busySend: "queue", connection: "websocket" });
    expect(legacy.general).toMatchObject({ language: "pt", fontSize: 20, appTitle: "Old title", heroHeadline: "" });
    expect(legacy.generalAfter).toEqual(legacy.general);
    expect(stored("harness_general_settings")).toBe(true);
  });

  it("general settings: the command environment filter applies live, survives a restart and an empty list stays empty", () => {
    expect(saved.generalFilter).toEqual({
      before: ["HTTPS_PROXY", "PATH"],
      saved: 200,
      live: ["FAKE_API_KEY", "HTTPS_PROXY", "PATH"],
      emptied: 200,
      afterEmpty: ["FAKE_API_KEY", "FAKE_TOKEN", "HTTPS_PROXY", "PATH"],
    });
    expect(read.generalFilter).toEqual({
      stored: [],
      keys: ["FAKE_API_KEY", "FAKE_TOKEN", "HTTPS_PROXY", "PATH"],
    });
    expect(legacy.general.commandEnvFilter).toEqual(["KEY", "PASSWORD", "SECRET", "TOKEN"]);
  });

  it("workspace settings: own table, and the old group is copied into it once", () => {
    // The driver does not list the plugin: it can not be turned off.
    expect(saved.workspace).toEqual({ invalid: 400, saved: 200 });
    expect(read.workspace).toMatchObject({ workFolder: "docs", defaultEditor: "code.desktop", sidebarActions: "icons" });
    expect(legacy.workspace).toMatchObject({ workFolder: "old", sidebarActions: "list", defaultEditor: null });
    expect(legacy.workspaceAfter).toEqual(legacy.workspace);
    expect(stored("harness_workspace_settings")).toBe(true);
  });

  it("settings and notes of the reference plugin: validated and read back", () => {
    expect(saved.dummy).toEqual({ invalid: 400, saved: 200, note: 200 });
    expect(read.dummy.settings).toEqual({ id: "dummy", reply: "kept", repeat: 2, letters: "upper", lines: true });
    expect(read.dummy.notes).toEqual([expect.objectContaining({ text: "kept", order: 1 })]);
    expect(stored("harness_dummy_notes")).toBe(true);
    expect(stored("harness_dummy_settings")).toBe(true);
  });

  it("git: secrets stay shown after the settings page saves and the server restarts", () => {
    expect(saved.git).toMatchObject({ before: true });
    expect(read.git).toBe(false);
  });

  it("no generated route reaches what decides what may run or enter", () => {
    expect(read.generated).toEqual({ control: 200, webhook: 404, hooks: 404, skills: 404, general: 404, workspace: 404, dummy: 404, dummyNotes: 404 });
  });
});
