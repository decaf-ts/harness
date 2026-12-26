/**
 * The texts our code asks for are in OUR catalogues, in English and Portuguese: the catalogue of the application and those of the
 * plugins, never the one of `@decaf-ts/for-angular`, which may drop them. Read from the files the application loads: a spec with no
 * catalogue shows the key and passes.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

/** First segments of the keys that are ours. A key of another family is the library's. */
const OURS = "harness|component\\.agent|settings|main|rewind|goal|resume|message|agent|at|shell|login|theme\\.toggle";
/** A whole key between quotes. */
const KEY = new RegExp(`["'\`]((?:${OURS})(?:\\.[\\w-]+)*)["'\`]`, "g");
/** The fixed start of a key built from parts: `'harness.x.' + part` or `` `harness.x.${part}` ``. */
const PREFIX = new RegExp(`["'\`]((?:${OURS})(?:\\.[\\w-]+)*)\\.(?=["'\`]|\\$\\{)`, "g");

/** The plugins the application loads: one marked as a reference is an example to copy, and neither its code nor its texts count. */
const plugins = readdirSync("plugins").filter(
  (id) => existsSync(`plugins/${id}/package.json`) && !JSON.parse(readFileSync(`plugins/${id}/package.json`, "utf8")).decaf?.plugin?.reference,
);

/** Every source file of the screens and of what they share with the server. `src/ui/agent` is drawn by no screen. */
const sources = ["src/ui", "src/frontend/src", "src/shared", ...plugins.flatMap((id) => [`plugins/${id}/src/ui`, `plugins/${id}/src/shared`])]
  .filter((root) => existsSync(root))
  .flatMap((root) => readdirSync(root, { recursive: true, encoding: "utf8" }).map((file) => join(root, file)))
  .filter((file) => /\.(ts|html)$/.test(file) && !/\.(spec|test|stories|d)\.ts$/.test(file))
  .filter((file) => !/\/(testing|stories|node_modules|dist)\//.test(file) && !file.startsWith("src/ui/agent/"))
  // Comments, the names of injection tokens and the names of the slots of the shell are no keys.
  .map((file) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$|InjectionToken(<[^(]*>)?\([^,)]*|["']shell\.(top|bottom|footer|right|absolute|actions)["']/gm, ""));

const found = (pattern: RegExp): string[] => [...new Set(sources.flatMap((code) => [...code.matchAll(pattern)].map(([, key]) => key)))].sort();
const keys = found(KEY).filter((key) => key.includes("."));
const prefixes = found(PREFIX);

/**
 * Quoted names that look like a key and have no text: names of storage, of events or of files, and keys that no catalogue ever had
 * (the screen shows the key today). This list only goes down.
 */
const NO_TEXT: readonly string[] = [
  // Storage keys, file names, slot names and ids: nothing a person reads.
  "harness.api-token", "harness.keybindings.v1", "harness.shell-layout.v1", "settings.json", "settings.local.json",
  "settings.providers.tab",
  "harness.command.compact", "harness.command.custom", "harness.command.export", "harness.command.feedback", "harness.command.goal",
  "harness.command.model", "harness.command.permission", "harness.command.plan",
  // Stored as the content of a message and replaced by the screen.
  "agent.chat.status.cancelled", "agent.chat.status.failed",
  // Attributes of decorated models that no form draws.
  "message.attachments", "message.content", "message.createdAt", "message.id", "message.role", "message.trigger.kind",
  "harness.session.id.label", "harness.session.title.label", "harness.session.title.placeholder", "harness.session.createdAt.label",
  "harness.session.updatedAt.label", "harness.session.model.label", "harness.session.model.placeholder", "harness.session.status.label",
  "harness.sessionEvent.id.label", "harness.sessionEvent.sessionId.label", "harness.sessionEvent.seq.label",
  "harness.sessionEvent.type.label", "harness.sessionEvent.payload.label", "harness.sessionEvent.ts.label",
  "harness.git.settings.id.label", "harness.terminal.interaction.actor.label",
  "harness.terminal.interaction.credentialSource.label", "settings.terminal.id.label",
  // Asked for by a screen and in no catalogue, ours or the library's (BUG-26-12-2026-07).
  "harness.approvals.errors.expired", "harness.approvals.errors.unauthorized", "harness.sessionPanel.activities",
  "harness.sessionPanel.activityStatus", "rewind.confirm.running.label", "rewind.confirm.running.value",
];

/** Quoted keys that are the start of other keys, not a text: a layout, a translate service or a model completes them. */
const GROUPS: readonly string[] = [
  "goal.phase", "harness.ai.providers", "harness.workspaces.list.table", "settings.commands", "settings.fields",
  "settings.genui.fenceSections", "settings.preferences.busySend.options", "settings.preferences.connection.options",
  "settings.preferences.language.options", "settings.preferences.sideMenu.options", "settings.preferences.workDetail.options",
  "settings.workspace.sidebarActions.options", "settings.workspace.sidebarCollapse.options",
  // Drawn as a text by the Workspaces page (BUG-26-12-2026-08).
  "harness.workspaces.files", "harness.workspaces.list",
];

const isText = (value: unknown): boolean => typeof value === "string" && value.trim() !== "";
const isGroup = (value: unknown): boolean => !!value && typeof value === "object";

/**
 * Every text and group of our catalogues, by its dotted key, as the screen gets them: the application wins over the plugins,
 * except that a group of a plugin wins over a string.
 */
function catalogue(language: string): Map<string, unknown> {
  const entries = new Map<string, unknown>();
  const visit = (node: unknown, path: string): void => {
    if (path && (!entries.has(path) || (isGroup(node) && !isGroup(entries.get(path))))) entries.set(path, node);
    if (node && typeof node === "object") for (const [key, child] of Object.entries(node)) visit(child, path ? `${path}.${key}` : key);
  };
  for (const folder of ["src/frontend/src/assets", ...plugins.map((id) => `plugins/${id}/src/ui`)]) {
    const file = `${folder}/i18n/${language}.json`;
    if (existsSync(file)) visit(JSON.parse(readFileSync(file, "utf8")), "");
  }
  return entries;
}

describe.each(["en", "pt"])("our texts: %s", (language) => {
  const texts = catalogue(language);

  it("finds the keys, those of a screen of the application, of a plugin and built from parts among them", () => {
    expect(keys).toEqual(expect.arrayContaining(["settings.failure.save", "component.agent.composer.send", "harness.ai.providers.apiKeyLabel"]));
    expect(prefixes).toEqual(expect.arrayContaining(["component.agent.chat_tool.state", "harness.graph.status"]));
  });

  it("has a text that is not blank for every key that our code uses", () => {
    expect(keys.filter((key) => !NO_TEXT.includes(key) && !GROUPS.includes(key) && !isText(texts.get(key)))).toEqual([]);
  });

  it("lists as a group only a group that our code quotes", () => {
    expect(GROUPS.filter((key) => !isGroup(texts.get(key)) || !keys.includes(key))).toEqual([]);
  });

  it("has texts under every key built from parts", () => {
    expect(prefixes.filter((prefix) => typeof texts.get(prefix) !== "object" && !NO_TEXT.includes(prefix))).toEqual([]);
  });

  it("has no empty name in the list of what has no text", () => {
    expect(NO_TEXT.filter((key) => texts.has(key) || !(keys.includes(key) || prefixes.includes(key)))).toEqual([]);
  });
});

/** The core is on every screen: its texts are in the catalogue of the application, which no switch of a plugin takes away. */
const CORE = "plugins/core/src/ui";
const coreKeys = [
  ...new Set(
    readdirSync(CORE, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"))
      .map((file) => readFileSync(join(CORE, file), "utf8"))
      .concat(readFileSync("src/frontend/src/app/components/main/main.component.html", "utf8"))
      .flatMap((code) => [...code.matchAll(/["']((?:settings|main)\.[a-zA-Z.]+[a-zA-Z])["']/g)].map(([, key]) => key)),
  ),
].sort();

describe.each(["en", "pt"])("texts of the settings parts of the core: %s", (language) => {
  const application = JSON.parse(readFileSync(`src/frontend/src/assets/i18n/${language}.json`, "utf8"));

  it("finds the keys, the ones of the row of the plugin and of a failure among them", () => {
    expect(coreKeys).toEqual(expect.arrayContaining(["settings.active.label", "settings.failure.save", "settings.retry"]));
  });

  it.each(coreKeys)("has %s in the application", (key) => {
    expect(isText(key.split(".").reduce((node, part) => node?.[part], application))).toBe(true);
  });
});
