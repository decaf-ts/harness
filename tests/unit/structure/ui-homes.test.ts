/**
 * @module harness/tests/unit/structure/ui-homes.test
 * @description Where the screens of the plugins live: what a plugin owns stays in its plugin, and the
 * application holds none of it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const APP = "src/frontend/src";
const SIDE_MENU = ["actions", "sidebar", "folder", "filter", "pinned", "conversations", "row", "archive-dialog", "list"];
const CLASSES = [
  "DcfHarnessWorkspacesActionsComponent",
  "DcfHarnessWorkspacesSidebarComponent",
  "DcfHarnessWorkspacesFolderComponent",
  "DcfHarnessWorkspacesFilterComponent",
  "DcfHarnessWorkspacesPinnedComponent",
  "DcfHarnessWorkspacesConversationsComponent",
  "DcfHarnessWorkspacesRowComponent",
  "DcfHarnessWorkspacesArchiveDialogComponent",
  "DcfHarnessWorkspacesListComponent",
];

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");

describe("ui homes", () => {
  it("the side menu of the Workspace is in its plugin", () => {
    for (const name of SIDE_MENU) {
      const folder = `plugins/workspaces/src/ui/components/${name}`;
      expect(existsSync(join(ROOT, folder, `${name}.component.ts`)), folder).toBe(true);
      expect(existsSync(join(ROOT, folder, `${name}.component.html`)), folder).toBe(true);
      expect(existsSync(join(ROOT, folder, `${name}.component.spec.ts`)), folder).toBe(true);
      expect(existsSync(join(ROOT, folder, "theme.ts")), folder).toBe(true);
      expect(existsSync(join(ROOT, folder, "README.md")), folder).toBe(true);
    }
    expect(existsSync(join(ROOT, "plugins/workspaces/src/ui/services/session-list.store.ts"))).toBe(true);
    const api = read("plugins/workspaces/src/ui/public-api.ts");
    for (const name of CLASSES) expect(api, name).toContain(name);
    for (const gone of [
      "src/frontend/src/app/components/shell-menu-actions",
      "src/frontend/src/app/components/workspace-sidebar-host",
    ]) {
      expect(existsSync(join(ROOT, gone)), gone).toBe(false);
    }
    const frontend = readdirSync(join(ROOT, APP), { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts") && !file.startsWith("app/plugins/"))
      .map((file) => `${APP}/${file}`);
    expect(
      frontend.filter((file) =>
        /app-shell-menu-actions|app-workspace-sidebar-host|ngx-decaf-harness-workspace-sidebar|ngx-decaf-harness-workspace-sessions-list/.test(
          read(file)
        )
      )
    ).toEqual([]);
  });

  it("only the workspaces plugin and the application name WorkspaceService", () => {
    const sources = (folder: string): string[] =>
      readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
        .filter((file) => /\.(ts|html)$/.test(file) && !/\.(spec|stories)\.ts$/.test(file))
        .map((file) => `${folder}/${file}`);
    const named = (file: string): boolean => /\bWorkspaceService\b/.test(read(file));
    // Specs that start the workspaces plugin still provide the service that plugin asks for; only the plugin's own
    // sources and the application are held to this.
    const plugins = readdirSync(join(ROOT, "plugins"))
      .filter((id) => existsSync(join(ROOT, "plugins", id, "src")))
      .flatMap((id) => sources(`plugins/${id}/src`))
      .filter(named)
      .map((file) => file.split("/")[1]);
    expect([...new Set(plugins)]).toEqual(["workspaces"]);

    const application = sources(`${APP}`).filter(named);
    expect(application).toContain("src/frontend/src/app/app.config.ts");
    for (const file of [
      "src/frontend/src/app/app.config.ts",
      "src/frontend/src/app/transport/harness-agent-chat.transport.ts",
      "src/frontend/src/app/transport/harness-agent-command.transport.ts",
    ]) {
      expect(read(file), file).toContain("@decaf-ts/harness-workspaces/ui/shell");
    }
    for (const file of [
      "src/frontend/src/app/transport/harness-agent-chat.transport.ts",
      "src/frontend/src/app/transport/harness-agent-command.transport.ts",
    ]) {
      expect(read(file), file).toContain("DcfHarnessConversationService");
    }

    for (const file of [
      "plugins/workspaces/src/ui/services/workspace.service.ts",
      "plugins/workspaces/src/ui/services/leave-workspace.guard.ts",
      "plugins/workspaces/src/ui/services/workspace-branch.registry.ts",
      "plugins/workspaces/src/ui/services/workspace-worktree.registry.ts",
      "plugins/workspaces/src/ui/helpers/workspace-session-model.ts",
      "plugins/workspaces/src/ui/components/bottom/bottom.component.ts",
      "plugins/workspaces/src/ui/components/harness-new-workspace-dialog/harness-new-workspace-dialog.component.ts",
      "plugins/workspaces/src/ui/components/harness-workspace-approval-selector/harness-workspace-approval-selector.component.ts",
      "plugins/workspaces/src/ui/components/harness-workspace-topbar-host/harness-workspace-topbar-host.component.ts",
      "plugins/workspaces/src/ui/components/harness-workspace-topbar/harness-workspace-topbar.component.ts",
      "plugins/workspaces/src/ui/components/harness-workspaces-list/harness-workspaces-list.component.ts",
      "plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.component.ts",
      "plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.ts",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    expect(existsSync(join(ROOT, "plugins/workspaces/src/ui/services/workspace.service.ts"))).toBe(true);
  });

  it("src/ui holds only what belongs to no plugin", () => {
    expect(readdirSync(join(ROOT, "src/ui")).sort()).toEqual(["agent", "stories", "testing"]);
    for (const folder of ["agent", "stories", "testing"]) {
      expect(existsSync(join(ROOT, "src/ui", folder)), folder).toBe(true);
    }
  });

  it("nothing names the entries of the old place", () => {
    const old = ["@harness/" + "ui", "@harness/" + "files", "src/ui/" + "harness", "src/ui/" + "files", "src/" + "harness-ui"];
    const pattern = new RegExp(old.join("|"));
    const files = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter((file) => /\.(ts|mjs|js|json|css|scss|html|md)$/.test(file) && existsSync(join(ROOT, file)))
      .filter((file) => !/^(upstream\/|node_modules\/)/.test(file))
      .filter((file) => !/^workdocs\/ai\/(reports|specs|artifacts|analisys|tasks)\//.test(file))
      .filter((file) => !["tests/unit/frontend/harness-ui/moved-folders.json", "tests/unit/frontend/harness-ui/chat-moved-folders.ts", "tests/unit/frontend/harness-ui/b1-standards.test.ts", "tests/unit/frontend/harness-ui/b3-standards.test.ts"].includes(file))
      // The library-copy skills keep the library repository's own paths.
      .filter((file) => !file.startsWith("workdocs/ai/skills/decaf-"));
    expect(files.length).toBeGreaterThan(200);
    expect(files.filter((file) => pattern.test(read(file))).sort()).toEqual([]);
  });
});
