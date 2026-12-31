import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evaluateCreatorPolicy } from "../../../plugins/creator/src/backend/console/policy";
import { assertNamesFree, inferParts, scaffoldFiles } from "../../../plugins/creator/src/backend/console/scaffold";
import { describe, it, expect } from "vitest";

const NONE = { screen: false, settings: false, tool: false };
const ALL = { screen: true, settings: true, tool: true };

/** Files of a plugin folder, built and local ones left out. */
function files(directory: string, base = ""): string[] {
  return readdirSync(join(directory, base), { withFileTypes: true }).flatMap((entry) => {
    const path = base ? `${base}/${entry.name}` : entry.name;
    if (["node_modules", "dist", "coverage"].includes(entry.name)) return [];
    return entry.isDirectory() ? files(directory, path) : [path];
  });
}

describe("creator scaffold", () => {
  it.each([
    ["create a notes plugin", { screen: false, settings: true, tool: false }],
    ["create a plugin with a panel and a tool", ALL],
    ["a plugin with a tool, without settings", { screen: false, settings: false, tool: true }],
    ["um plugin sem tela, com ferramenta", { screen: false, settings: true, tool: true }],
    ["a plugin with no screen and no settings", NONE],
  ])("reads the parts of %j", (prompt, parts) => {
    expect(inferParts(prompt)).toEqual(parts);
  });

  it("has the structure of the smallest plugin of the harness, without its reference mark", () => {
    const written = scaffoldFiles({ name: "harness-notes", parts: ALL });
    const manifest = JSON.parse(written["package.json"]);
    expect(manifest.decaf.plugin).not.toHaveProperty("reference");
    expect(manifest.decaf.plugin).toMatchObject({ id: "harness-notes", settings: { id: "harness-notes.settings" } });
    // What the reference plugin has and a new plugin does not take: an example theme, empty folders, the
    // documents of the reference itself, the specs that need the whole workspaces plugin, and the example
    // button of the board bar (a slot of another plugin, not a part a request asks a new plugin for).
    const notTaken = /^(theme|assets|skills)\/|\.spec\.ts$|^(LICENSE\.md|eslint\.config\.js|\.decaf-scaffold\.json)$|components\/(ping\/README\.md|board-button\/)/;
    // The list of notes and the settings layout: a plugin made from a prompt has the form of its model only.
    const layoutExample =
      /^src\/(backend\/notes\.|shared\/(models\/DummyNote|notes\.ts)|ui\/(layout|models|handlers|slots\.ts|transport\/notes\.|components\/(notes|guest|ping-card)\/))|^tests\/unit\/notes\.test\.ts$/;
    const expected = files(join(process.cwd(), "plugins", "dummy"))
      .filter((path) => !notTaken.test(path) && !layoutExample.test(path))
      .map((path) => path.replace("DummySettings", "Settings"));
    expect(Object.keys(written)).toEqual(expect.arrayContaining(expected));
  });

  it.each([
    ["no part", NONE, []],
    ["settings", { ...NONE, settings: true }, ["panels", "models"]],
    ["a tool", { ...NONE, tool: true }, ["tools"]],
    ["a screen", { ...NONE, screen: true }, ["panels"]],
  ])("writes only what %s asks for", (_label, parts, capabilities) => {
    const written = scaffoldFiles({ name: "@acme/2-notes", parts });
    const paths = Object.keys(written);
    expect(JSON.parse(written["package.json"]).decaf.plugin.capabilities.sort()).toEqual(
      [...capabilities, "controllers"].sort()
    );
    expect(paths.some((path) => path.includes("settings."))).toBe(parts.settings);
    expect(paths.includes("src/ui/panels.ts")).toBe(parts.screen);
    expect(paths.includes("src/backend/ping.tool.ts")).toBe(parts.tool);
    expect(paths.includes("src/ui/plugin.ts")).toBe(parts.screen || parts.settings);
  });

  it.each([
    ["harness-workspace", "harness-workspace", "HarnessWorkspaceSettings"],
    ["harness-general", "harness-general", "HarnessGeneralSettings"],
    ["@acme/harness-git", "acme-harness-git", "AcmeHarnessGitSettings"],
  ])("takes the names of %s from the whole package name", (name, id, model) => {
    const written = scaffoldFiles({ name, parts: ALL });
    expect(JSON.parse(written["package.json"]).decaf.plugin.id).toBe(id);
    expect(written["src/shared/models/Settings.ts"]).toContain(`class ${model} `);
    expect(written["src/shared/constants/tables.ts"]).toContain(`"harness_${id.replaceAll("-", "_")}_settings"`);
    expect(written["src/backend/settings.service.ts"]).toContain(`@service("harness-${id}-settings")`);
  });

  // A name nothing in the harness has: `assertNamesFree` reads the built harness first, and a name taken there
  // answers before the other plugin is read.
  it.each([
    ["id", "", 'plugin id "probe-taken"'],
    ["table", 'export const T = "harness_probe_taken_settings";', 'table "harness_probe_taken_settings"'],
    ["service key", '__decorate([service("harness-probe-taken-settings")], X);', 'service key "harness-probe-taken-settings"'],
    ["class", "export class ProbeTakenSettings extends Model {}", "class name ProbeTakenSettings"],
    ["route", '__decorate([Controller("probe-taken")], X);', 'plugin id "probe-taken"'],
  ])("refuses a name whose %s another plugin already uses", async (label, code, message) => {
    const directory = mkdtempSync(join(tmpdir(), "creator-taken-"));
    try {
      mkdirSync(join(directory, "dist"));
      writeFileSync(join(directory, "dist", "index.js"), code);
      const other = { name: "harness-other", id: label === "id" ? "probe-taken" : "other", directory };
      await expect(assertNamesFree("probe-taken", ALL, [other])).rejects.toThrow(`The ${message} is already in use by harness-other`);
      // Its own installed version is not in the way of an update.
      await expect(assertNamesFree("harness-other", ALL, [other])).resolves.toBeUndefined();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("writes for the console no screen, which its policy would refuse", async () => {
    const written = scaffoldFiles({ name: "harness-notes", parts: ALL, ui: false });
    expect(Object.keys(written).filter((path) => path.startsWith("src/ui/"))).toEqual([]);
    const sources = Object.entries(written).map(([path, content]) => ({ path, content, sha256: "" }));
    await expect(evaluateCreatorPolicy({ pluginName: "harness-notes", sourceFiles: sources })).resolves.toMatchObject({
      violations: [],
    });
  });
});
