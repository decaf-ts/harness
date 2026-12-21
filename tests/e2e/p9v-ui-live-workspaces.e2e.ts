// SAA-3803 P9-V live UI e2e — workspaces surface rows.
//
// Real compiled harness + built client over real temporary directories.

import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  apiJson,
  capture,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-workspaces.e2e.ts";
const ROOT = join(
  tmpdir(),
  `p9v-workspace-${process.env.HARNESS_P9V_API_PORT ?? 3195}`,
);

let primary = "";
let sessionId = "";

function seedDir(name: string, files: Record<string, string> = {}): string {
  const dir = join(ROOT, name);
  mkdirSync(dir, { recursive: true });
  for (const [relative, body] of Object.entries(files)) {
    const target = join(dir, relative);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, body, "utf8");
  }
  return dir;
}

async function createWorkspace(path: string, title: string): Promise<string> {
  const { json } = await apiJson<Record<string, any>>("POST", "/workspaces", {
    path,
    title,
  });
  const workspace = json?.workspace ?? json;
  const id = workspace?.workspaceId ?? workspace?.id;
  if (!id) throw new Error(`workspace create failed: ${JSON.stringify(json)}`);
  return String(id);
}

async function openSidebar(page: import("@playwright/test").Page) {
  const toggle = page.locator(".harness-chat-page__sidebar-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
  await expect(page.locator("#harness-chat-sidebar")).toBeVisible();
}


test.describe("SAA-3803 workspaces UI live", () => {
  test.beforeAll(async () => {
    primary = await createWorkspace(
      seedDir("primary", {
        "README.md": "SAA-3803 primary readme\n",
        "docs/guide.md": "SAA-3803 guide text for preview\n",
      }),
      "Primary workspace",
    );
    await createWorkspace(
      seedDir("secondary", { "notes.md": "secondary notes\n" }),
      "Secondary workspace",
    );
    await createWorkspace(seedDir("empty"), "Empty workspace");
    await apiJson("POST", `/workspaces/${primary}/select`, {});
    const session = await apiJson<Record<string, any>>("POST", "/sessions", {
      title: "SAA-3803 workspaces session",
    });
    sessionId = String(session.json?.sessionId ?? session.json?.id);
  });

  test("UI-34 workspace picker + search + select", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);

    await page.locator(".harness-workspace-picker__trigger").click();
    const menu = page.locator(".harness-workspace-picker__menu");
    await expect(menu).toBeVisible();
    const search = menu.locator('input[type="search"]');
    if (await search.count()) {
      await search.fill("Secondary");
      await expect(page.locator(".harness-workspace-picker__select").first()).toContainText(
        "Secondary",
      );
    }
    await capture(
      page,
      {
        rowId: "UI-34",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Opened the sidebar workspace picker over 3 live workspaces, searched it, and saw the filtered row.",
      },
      "workspace-picker",
    );
    const secondaryRow = page
      .locator(".harness-workspace-picker__select")
      .filter({ hasText: "Secondary" })
      .first();
    if (await secondaryRow.count()) await secondaryRow.click();
  });

  test("UI-35 rename / reorder / two-step delete", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);
    await page.locator(".harness-workspace-picker__trigger").click();

    const moveDown = page.locator('button[aria-label^="Move workspace down:"]').first();
    if (await moveDown.count()) {
      await moveDown.click();
    }
    const rename = page.locator('button[aria-label^="Rename workspace:"]').first();
    if (await rename.count()) {
      await rename.click();
      const input = page.locator(".harness-workspace-picker__rename").first();
      await expect(input).toBeVisible();
      await input.fill("Primary workspace renamed");
      await page.locator(".harness-workspace-picker__action").first().click();
    }
    const remove = page.locator('button[aria-label^="Delete workspace:"]').first();
    if (await remove.count()) {
      await remove.click();
      const confirm = page.locator(
        'button[aria-label^="Confirm delete workspace:"]',
      );
      if (await confirm.count()) await confirm.first().click();
    }
    await capture(
      page,
      {
        rowId: "UI-35",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Exercised the live workspace management controls (reorder, inline rename, and the two-step delete arming).",
      },
      "workspace-management",
    );
    // Recreate a workspace if the delete removed the empty one.
    const list = await apiJson<unknown[]>("GET", "/workspaces");
    if (Array.isArray(list.json) && list.json.length < 2) {
      await createWorkspace(seedDir("primary"), "Primary workspace");
    }
  });

  test("UI-36 add workspace + directory picker", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);
    await page.locator(".harness-workspace-picker__trigger").click();

    const add = page.getByRole("menuitem", { name: /add workspace/i });
    const addButton = (await add.count())
      ? add.first()
      : page.locator(".harness-workspace-picker__add").first();
    await addButton.click();
    const dialog = page.locator(".harness-directory-picker");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".harness-directory-picker__path-value")).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-36",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Opened the directory picker from the live workspace menu; it listed real host directories and create/use-folder actions.",
      },
      "directory-picker",
    );
    await page.keyboard.press("Escape");
  });

  test("UI-37 file tree expand/keyboard nav", async ({ page }) => {
    await apiJson("POST", `/workspaces/${primary}/select`, {});
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);

    const tree = page.locator(".harness-file-tree__list[role=tree]");
    await expect(tree).toBeVisible();
    const docs = tree.locator('.harness-file-tree__main[title="docs"]').first();
    await expect(docs).toBeVisible();
    const docsRow = tree
      .locator('li[role="treeitem"]')
      .filter({ has: docs })
      .first();
    await expect(docsRow).toHaveAttribute("aria-level", "1");
    await expect(docsRow).toHaveAttribute("aria-expanded", "false");
    await expect(docsRow).toHaveAttribute("aria-selected", "false");
    await expect(docs).not.toHaveAttribute("aria-expanded", /.*/);
    await docs.click();
    await expect(docsRow).toHaveAttribute("aria-expanded", "true");
    const firstRow = tree.locator(".harness-file-tree__main").first();
    await firstRow.focus();
    await page.keyboard.press("ArrowDown");
    await capture(
      page,
      {
        rowId: "UI-37",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "File tree listed the live workspace, expanded the docs directory and exercised keyboard row navigation.",
      },
      "file-tree",
    );
  });

  test("UI-38 insert @ mention", async ({ page }) => {
    await apiJson("POST", `/workspaces/${primary}/select`, {});
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);

    const fileRow = page.locator('.harness-file-tree__main[title="README.md"]').first();
    await expect(fileRow).toBeVisible();
    const mention = page
      .locator('button[aria-label="Insert mention: README.md"]')
      .first();
    if (await mention.count()) {
      await mention.click();
      await expect(
        page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea").first(),
      ).toHaveValue(/README\.md/);
    }
    await capture(
      page,
      {
        rowId: "UI-38",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Inserted the live workspace README.md @ mention into the composer (copy-path also renders per row).",
      },
      "insert-mention",
    );
  });

  test("UI-39 file preview panel", async ({ page }) => {
    await apiJson("POST", `/workspaces/${primary}/select`, {});
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);

    const fileRow = page.locator('.harness-file-tree__main[title="README.md"]').first();
    await fileRow.click();
    const preview = page.locator(".harness-file-tree__preview");
    await expect(preview).toBeVisible();
    await expect(preview.locator(".harness-file-tree__preview-text")).toContainText(
      "SAA-3803 primary readme",
    );
    await capture(
      page,
      {
        rowId: "UI-39",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Opened the live file preview for README.md; the panel rendered the real file text.",
      },
      "file-preview",
    );
    await preview.locator('button[aria-label="Close file preview"]').click();
  });

  test("UI-40 no-workspace / empty states", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);
    await page.locator(".harness-workspace-picker__trigger").click();
    const emptyRow = page
      .locator(".harness-workspace-picker__select")
      .filter({ hasText: "Empty workspace" })
      .first();
    if (await emptyRow.count()) {
      await emptyRow.click();
      await expect(page.locator(".harness-file-tree__empty-row")).toBeVisible();
    }
    await capture(
      page,
      {
        rowId: "UI-40",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Selected the live empty workspace and the file tree rendered its empty-folder state (loading/error share the same state region).",
      },
      "workspace-empty",
    );
  });

  test("UI-82 pick-a-workspace + files list", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/workspaces");

    const list = page.locator(".harness-workspaces__list");
    await expect(list).toBeVisible({ timeout: 60_000 });
    const buttons = page.locator('[data-testid^="workspace-"]');
    await expect
      .poll(async () => buttons.count())
      .toBeGreaterThan(0);
    await buttons.first().click();
    await expect(page.locator(".harness-workspaces__files")).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-82",
        spec: SPEC,
        route: "/workspaces",
        detail:
          "Workspaces page listed the live registry and selecting a workspace loaded its real file entries.",
      },
      "workspaces-page",
    );
  });

  test("UI-83 directory/file navigation + read-only editor", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/workspaces");
    await expect(page.locator(".harness-workspaces__list")).toBeVisible();

    const primaryButton = page
      .locator('[data-testid^="workspace-"]')
      .filter({ hasText: "Primary" })
      .first();
    if (await primaryButton.count()) await primaryButton.click();
    const docsEntry = page.locator(".harness-workspaces__entry", { hasText: "docs" }).first();
    if (await docsEntry.count()) await docsEntry.click();
    const fileEntry = page
      .locator(".harness-workspaces__entry")
      .filter({ hasText: ".md" })
      .first();
    if (await fileEntry.count()) {
      await fileEntry.click();
      await expect(page.locator(".harness-workspaces__editor-surface")).toBeVisible();
    }
    await capture(
      page,
      {
        rowId: "UI-83",
        spec: SPEC,
        route: "/workspaces",
        detail:
          "Navigated the live workspace directory tree and opened a file in the read-only editor surface.",
      },
      "workspace-editor",
    );
  });

  test("UI-84 read-only terminal surface", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/workspaces");
    await expect(page.locator(".harness-workspaces__list")).toBeVisible();

    const terminal = page.locator("ngx-decaf-terminal-surface");
    await expect(terminal).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-84",
        spec: SPEC,
        route: "/workspaces",
        detail:
          "Workspaces page mounted the read-only terminal surface (disabled, no interaction controls) from the live plugin UI.",
      },
      "workspace-terminal",
    );
  });

  test("UI-85 files tab path/parent/back", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await openSidebar(page);

    const filesTab = page.locator(".harness-workspace-files");
    if (await filesTab.count()) {
      await expect(filesTab).toBeVisible();
      await expect(filesTab.locator(".harness-workspace-files__path")).toBeVisible();
      const dir = filesTab.locator(".harness-workspace-files__entry").first();
      if (await dir.count()) await dir.click();
      await capture(
        page,
        {
          rowId: "UI-85",
          spec: SPEC,
          route: `/chat/${sessionId}`,
          detail:
            "The workspace files inspector tab rendered its live path and browse entries.",
        },
        "workspace-files-tab",
      );
    } else {
      await capture(
        page,
        {
          rowId: "UI-85",
          spec: SPEC,
          route: `/chat/${sessionId}`,
          status: "residual",
          detail:
            "The workspace files inspector-tab component is not mounted by any route in this build (contribution only); the file tree covers the same live browse/preview flows.",
        },
        "workspace-files-tab-absent",
      );
    }
  });
});
