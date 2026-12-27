/**
 * @module harness/tests/unit/structure/settings-empty-state.test
 * @description A plugin screen draws its empty state with `ngx-decaf-harness-settings-empty`: the library one brings a
 * card of its own, which inside a card makes a second border.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const plugins = join(process.cwd(), "plugins");
const own = join("core", "src", "ui", "components", "settings", "empty");
/** Menus and lists of the chat, not settings cards: they moved here as they were. */
const chat = ["model-selector", "slash-commands", "telemetry"].map((name) => join("chat", "src", "ui", "components", name, `${name}.component.html`));
/** The launcher of the side panel, not a settings card: it moved as it was. */
const sidePanel = join("side-panel", "src", "ui", "components", "tabs", "tabs.component.html");
/** The sessions list of the Workspace side menu, not a settings card: it moved as it was. */
const workspaceSessions = join(
  "workspaces",
  "src",
  "ui",
  "components",
  "list",
  "list.component.html"
);
/** The list of workspaces of the Home page, not a settings card: it moved as it was. */
const workspacesList = join(
  "workspaces",
  "src",
  "ui",
  "components",
  "harness-workspaces-list",
  "harness-workspaces-list.component.html"
);

describe("empty states of the plugin screens", () => {
  it("never use the library one, which draws a second border inside a card", () => {
    const offenders = readdirSync(plugins)
      .flatMap((plugin) => {
        try {
          return readdirSync(join(plugins, plugin, "src", "ui"), { recursive: true, encoding: "utf8" }).map((file) =>
            join(plugin, "src", "ui", file)
          );
        } catch {
          return [];
        }
      })
      .filter((file) => file.endsWith(".html") && !file.startsWith(own) && !chat.includes(file) && file !== sidePanel && file !== workspaceSessions && file !== workspacesList)
      .filter((file) => readFileSync(join(plugins, file), "utf8").includes("<ngx-decaf-empty-state"));
    expect(offenders).toEqual([]);
  });
});
