/**
 * @module harness/tests/unit/structure/ui-homes.test
 * @description Where the screens of the plugins live: what a plugin owns stays in its plugin, and the
 * application holds none of it.
 */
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
});
