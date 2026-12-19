// Verification journey for SAA-2690 Phase 6.5 (UI-05) — workspace picker,
// sidebars and file UI.
//
// SAA-2729 exit assertion 2. Boots the REAL compiled harness server with the
// deterministic mock LLM provider and a RAM adapter (`harness-mock-server.mjs`),
// serves the built Angular client, creates real temp workspace directories on
// disk, and drives the surface end to end.
//
// The surface is split into focused tests so one broken control cannot hide the
// evidence for the rest:
//   1. sidebar toggle + closed-by-default, workspace switch/stale rejection,
//      lazy directory expand, preview, copy-path, @-insert, drag/drop, reorder
//      persistence, BOLA-safe file routes, close, responsive overlay, and zero
//      console/page errors.
//   2. picker round-trip that creates a subfolder and adopts it (this is the
//      required create -> "Use this folder" flow).
//   3. picker "Use this folder" against an existing directory (isolates the
//      picker's adopt path from its create path).
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";

import { homedir } from "node:os";
import { basename, join } from "node:path";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_WORKSPACE_API_PORT ?? 3097}`;
const WORKSPACE_FILE_MIME = "application/x-harness-workspace-file";

const createdRoots = new Set<string>();

test.afterAll(async () => {
  for (const root of createdRoots) {
    await rm(root, { recursive: true, force: true });
  }
  createdRoots.clear();
});

interface FileRouteHit {
  workspaceId: string;
  action: string;
  path: string;
}

interface WorkspaceSummary {
  workspaceId: string;
  path: string;
  title: string;
}

function isRelativeWorkspacePath(path: string | null): boolean {
  if (path === null || path.length === 0) return false;
  if (path.startsWith("/") || path.startsWith("\\")) return false;
  if (/^[A-Za-z]:[\\/]/.test(path)) return false;
  return !path.split(/[\\/]/).includes("..");
}

async function makeTempRoot(label: string): Promise<string> {
  const root = await realpath(await mkdtemp(join(homedir(), `harness-ui05-${label}-`)));
  createdRoots.add(root);
  return root;
}

async function createWorkspace(
  request: APIRequestContext,
  path: string,
  title: string,
): Promise<WorkspaceSummary> {
  const response = await request.post(`${API_BASE}/workspaces`, {
    data: { path, title },
    headers: { "content-type": "application/json" },
  });
  expect(response.ok(), `create workspace "${title}" status ${response.status()}`).toBeTruthy();
  const body = (await response.json()) as { workspace: WorkspaceSummary; created: boolean };
  return body.workspace;
}

async function selectWorkspace(
  request: APIRequestContext,
  workspaceId: string,
): Promise<void> {
  const response = await request.post(
    `${API_BASE}/workspaces/${encodeURIComponent(workspaceId)}/select`,
    { headers: { "content-type": "application/json" } },
  );
  expect(response.ok(), `select workspace status ${response.status()}`).toBeTruthy();
}

async function createSession(
  request: APIRequestContext,
  label: string,
): Promise<string> {  const sessionId = `${label}-${Date.now()}-${Math.floor(Math.random() * 1_000)}`;
  const created = await request.post(`${API_BASE}/sessions`, {
    data: { sessionId, title: label },
    headers: { "content-type": "application/json" },
  });
  expect(created.ok(), `create session status ${created.status()}`).toBeTruthy();
  return sessionId;
}

async function initPage(page: Page): Promise<void> {
  // The client contribution plane imports `/plugins/:id/ui/index.js` for every
  // enabled plugin. The mock API bundles no plugin UI; the files plugin probe
  // would otherwise 404 and log a console error. Serve an empty ES module: the
  // files plugin contributes no component these journeys exercise.
  await page.route(/\/plugins\/[^/]+\/ui\/index\.js(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "export {};",
    }),
  );
  await page.addInitScript((apiBase: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = apiBase;
  }, API_BASE);
}

async function openChatSidebar(
  page: Page,
  request: APIRequestContext,
  label: string,
): Promise<{ sessionId: string; toggle: ReturnType<Page["locator"]>; sidebar: ReturnType<Page["locator"]>; trigger: ReturnType<Page["locator"]>; menu: ReturnType<Page["locator"]> }> {
  const sessionId = await createSession(request, label);
  await initPage(page);
  const response = await page.goto(`/chat/${sessionId}`, { waitUntil: "domcontentloaded" });
  expect(response, "navigation response").not.toBeNull();
  expect(response?.ok(), `document status ${response?.status()}`).toBe(true);
  await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", { timeout: 30_000 });

  const toggle = page.locator(".harness-chat-page__sidebar-toggle");
  const sidebar = page.locator("#harness-chat-sidebar");
  const trigger = sidebar.locator(".harness-workspace-picker__trigger");
  const menu = sidebar.locator(".harness-workspace-picker__menu");

  // Closed by default: the default chat capture is unchanged.
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAttribute("aria-controls", "harness-chat-sidebar");
  await expect(page.locator("ngx-harness-chat-sidebar")).toHaveCount(0);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar).toBeVisible();

  return { sessionId, toggle, sidebar, trigger, menu };
}

/**
 * Navigates the directory picker from wherever it opened to `target`, driving
 * only the real UI controls (up to the root, then one folder per path segment).
 * Segment-by-segment entry avoids depending on listing order or a crowded
 * parent directory.
 */
async function navigateDirectoryPicker(
  dialog: ReturnType<Page["locator"]>,
  target: string,
): Promise<void> {
  const up = dialog.locator(".harness-directory-picker__up");
  const pathValue = dialog.locator(".harness-directory-picker__path-value");
  const loading = dialog.locator(".harness-directory-picker__status");

  await expect(loading).toHaveCount(0);

  for (let guard = 0; guard < 40; guard += 1) {
    if (await up.isDisabled()) break;
    const before = (await pathValue.innerText()).trim();
    await up.click();
    await expect(pathValue).not.toHaveText(before, { timeout: 15_000 });
    await expect(loading).toHaveCount(0, { timeout: 15_000 });
  }
  await expect(pathValue).toHaveText("/", { timeout: 15_000 });

  for (const segment of target.split("/").filter((part) => part.length > 0)) {
    const folder = dialog.getByRole("button", { name: segment, exact: true });
    await expect(folder).toBeVisible({ timeout: 15_000 });
    const before = (await pathValue.innerText()).trim();
    await folder.click();
    await expect(pathValue).not.toHaveText(before, { timeout: 15_000 });
    await expect(loading).toHaveCount(0, { timeout: 15_000 });
  }
  await expect(pathValue).toHaveText(target, { timeout: 15_000 });
}

async function openAddWorkspaceDialog(
  page: Page,
  trigger: ReturnType<Page["locator"]>,
  menu: ReturnType<Page["locator"]>,
): Promise<ReturnType<Page["locator"]>> {
  await trigger.click();
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: /Add workspace/ }).click();
  const dialog = page.locator(".harness-directory-picker");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("sidebar toggle, workspace switch, file tree/actions and responsive journey", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);

  const tempRoot = await makeTempRoot("journey");
  const alphaDir = join(tempRoot, "alpha-ws");
  const betaDir = join(tempRoot, "beta-ws");

  const fileRoutes: FileRouteHit[] = [];
  const orderRequests: URL[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  try {
    await mkdir(join(alphaDir, "alpha-dir"), { recursive: true });
    await writeFile(join(alphaDir, "alpha-only.txt"), "alpha only\n");
    await writeFile(join(alphaDir, "alpha-dir", "alpha.ts"), "alpha source\n");

    await mkdir(join(betaDir, "docs"), { recursive: true });
    await writeFile(join(betaDir, "beta-only.txt"), "beta only\n");
    await writeFile(join(betaDir, "docs", "guide.md"), "beta guide text\n");

    const alpha = await createWorkspace(request, alphaDir, "Alpha workspace");
    const beta = await createWorkspace(request, betaDir, "Beta workspace");
    await selectWorkspace(request, alpha.workspaceId);

    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => pageErrors.push(`${error.name}: ${error.message}`));
    page.on("request", (requestEvent) => {
      const url = new URL(requestEvent.url());
      const fileMatch = /^\/workspaces\/([^/]+)\/files\/(list|read|meta)$/.exec(url.pathname);
      if (fileMatch) {
        fileRoutes.push({
          workspaceId: decodeURIComponent(fileMatch[1]),
          action: fileMatch[2],
          path: url.searchParams.get("path") ?? "",
        });
      }
      if (requestEvent.method() === "POST" && /^\/workspaces\/[^/]+\/order$/.test(url.pathname)) {
        orderRequests.push(url);
      }
    });

    const { toggle, sidebar, trigger, menu } = await openChatSidebar(
      page,
      request,
      "Workspace journey",
    );

    // --- select the active workspace explicitly (independent of prior state)
    await trigger.click();
    await expect(menu).toBeVisible();
    await menu
      .locator(".harness-workspace-picker__select", { hasText: "Alpha workspace" })
      .click();
    await expect(trigger).toContainText("Alpha workspace");
    await expect(sidebar.locator('.harness-file-tree__main[title="alpha-only.txt"]')).toBeVisible();
    await expect(sidebar.locator('.harness-file-tree__main[title="alpha-dir"]')).toBeVisible();
    await expect(sidebar.locator('.harness-file-tree__main[title="beta-only.txt"]')).toHaveCount(0);

    // --- Escape closes the workspace menu -----------------------------------
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await menu.locator('input[type="search"]').focus();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    // --- workspace switch + stale-response rejection ------------------------
    await trigger.click();
    await expect(menu).toBeVisible();
    const switchMarker = fileRoutes.length;
    await menu
      .locator(".harness-workspace-picker__select", { hasText: "Beta workspace" })
      .click();
    await expect(trigger).toContainText("Beta workspace");
    await expect(sidebar.locator('.harness-file-tree__main[title="beta-only.txt"]')).toBeVisible();
    await expect(sidebar.locator('.harness-file-tree__main[title="alpha-only.txt"]')).toHaveCount(0);
    await expect(sidebar.locator('.harness-file-tree__main[title="alpha-dir"]')).toHaveCount(0);

    const afterSwitch = fileRoutes.slice(switchMarker);
    expect(afterSwitch.length, "file requests issued after the switch").toBeGreaterThan(0);
    for (const hit of afterSwitch) {
      expect(hit.workspaceId, `post-switch request targets beta, not ${hit.workspaceId}`).toBe(
        beta.workspaceId,
      );
    }

    // --- lazy directory expand + preview + copy + @-insert ------------------
    await sidebar.locator('.harness-file-tree__main[title="docs"]').click();
    const guideRow = sidebar.locator('.harness-file-tree__main[title="docs/guide.md"]');
    await expect(guideRow).toBeVisible();
    await guideRow.click();

    const preview = sidebar.locator(".harness-file-tree__preview");
    await expect(preview).toBeVisible();
    await expect(preview.locator(".harness-file-tree__preview-path")).toHaveText("docs/guide.md");
    await expect(preview.locator(".harness-file-tree__preview-text")).toContainText(
      "beta guide text",
    );

    const copyButton = sidebar.getByRole("button", {
      name: "Copy file path: docs/guide.md",
      exact: true,
    });
    await copyButton.click();
    await expect(copyButton).toHaveText("✓");
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard, "copied workspace-relative path").toBe("docs/guide.md");

    const composer = page.locator("[data-testid='chat-composer-input'] textarea:visible");

    // --- drag/drop a file row onto the composer (empty draft) ---------------
    const dropped = (await page.evaluate((mime: string) => {
      const source = document.querySelector('.harness-file-tree__main[title="beta-only.txt"]');
      const target = document.querySelector(".harness-chat-page__composer");
      if (!source || !target) return { payload: "", types: [] as string[] };
      const dataTransfer = new DataTransfer();
      source.dispatchEvent(
        new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer }),
      );
      target.dispatchEvent(
        new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer }),
      );
      target.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }),
      );
      return {
        payload: dataTransfer.getData(mime),
        types: Array.from(dataTransfer.types),
      };
    }, WORKSPACE_FILE_MIME)) as { payload: string; types: string[] };
    expect(dropped.types).toContain(WORKSPACE_FILE_MIME);
    expect(dropped.payload).toContain("beta-only.txt");
    await expect(composer).toHaveValue(/@beta-only\.txt/);

    // --- @-insert adds the selected file to the draft -----------------------
    await sidebar
      .getByRole("button", { name: "Insert mention: docs/guide.md", exact: true })
      .click();
    await expect(composer).toHaveValue(/@docs\/guide\.md/);

    // --- workspace reorder persists via POST /workspaces/:id/order ----------
    await trigger.click();
    await expect(menu).toBeVisible();
    const names = menu.locator(
      ".harness-workspace-picker__select .harness-workspace-picker__name",
    );
    const orderBefore = await names.allTextContents();
    const orderMarker = orderRequests.length;
    const firstTitle = orderBefore[0];
    await menu
      .getByRole("button", { name: `Move workspace down: ${firstTitle}`, exact: true })
      .click();
    await expect
      .poll(async () => (await names.allTextContents()).join("|"))
      .not.toBe(orderBefore.join("|"));
    const orderAfter = await names.allTextContents();
    expect(orderAfter[orderAfter.length - 1], "moved workspace is appended").toBe(firstTitle);
    expect(orderRequests.slice(orderMarker).length, "POST .../order fired").toBeGreaterThan(0);
    await trigger.click();
    await expect(menu).toHaveCount(0);

    // --- every file request is scoped + relative; server confines escapes ---
    expect(fileRoutes.length).toBeGreaterThan(0);
    for (const hit of fileRoutes) {
      expect(hit.workspaceId, "file request carries a known workspace id").toMatch(/^workspace-/);
      expect(
        isRelativeWorkspacePath(hit.path),
        `file request path is relative: ${hit.path}`,
      ).toBe(true);
    }

    const escapeRelative = await request.get(
      `${API_BASE}/workspaces/${encodeURIComponent(beta.workspaceId)}/files/read?path=${encodeURIComponent(
        "../../etc/passwd",
      )}`,
    );
    expect(escapeRelative.status(), "relative escape rejected").toBeGreaterThanOrEqual(400);
    expect(escapeRelative.status(), "relative escape is a client error").toBeLessThan(500);
    expect(await escapeRelative.text(), "escape does not leak /etc/passwd").not.toContain("root:");

    const escapeAbsolute = await request.get(
      `${API_BASE}/workspaces/${encodeURIComponent(beta.workspaceId)}/files/list?path=${encodeURIComponent(
        "/etc",
      )}`,
    );
    expect(escapeAbsolute.status(), "absolute escape rejected").toBeGreaterThanOrEqual(400);
    expect(escapeAbsolute.status(), "absolute escape is a client error").toBeLessThan(500);

    // --- close + responsive overlay -----------------------------------------
    await sidebar.getByRole("button", { name: "Close sidebar", exact: true }).click();
    await expect(page.locator("ngx-harness-chat-sidebar")).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await page.setViewportSize({ width: 480, height: 800 });
    await toggle.click();
    const narrowSidebar = page.locator("#harness-chat-sidebar");
    await expect(narrowSidebar).toBeVisible();
    const box = await narrowSidebar.boundingBox();
    expect(box, "narrow sidebar bounding box").not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(482);
    expect(box!.y + box!.height).toBeLessThanOrEqual(801);
    await page.screenshot({
      path: "/tmp/workspace-sidebar-480.png",
      animations: "disabled",
    });
    await narrowSidebar.getByRole("button", { name: "Close sidebar", exact: true }).click();
    await expect(page.locator("ngx-harness-chat-sidebar")).toHaveCount(0);

    // Give deferred work a bounded window to surface any late errors.
    await page.waitForTimeout(750);

    expect(
      pageErrors,
      `page errors:\n${pageErrors.map((entry) => `- ${entry}`).join("\n")}`,
    ).toEqual([]);
    expect(
      consoleErrors,
      `console errors:\n${consoleErrors.map((entry) => `- ${entry}`).join("\n")}`,
    ).toEqual([]);
  } finally {
    createdRoots.add(tempRoot);
  }
});

test("workspace picker creates a subfolder and adopts it", async ({ page, request }) => {
  test.setTimeout(180_000);

  const tempRoot = await makeTempRoot("picker-create");
  const pickerDir = join(tempRoot, "picker-workspace");
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  try {
    await mkdir(pickerDir, { recursive: true });
    await writeFile(join(pickerDir, "picker.txt"), "picker workspace file\n");

    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => pageErrors.push(`${error.name}: ${error.message}`));

    const anchorCreate = await createWorkspace(request, tempRoot, "Picker create anchor");
    await selectWorkspace(request, anchorCreate.workspaceId);

    const { trigger, menu } = await openChatSidebar(page, request, "Picker create journey");
    await expect(trigger).not.toHaveText("Workspace");

    const dialog = await openAddWorkspaceDialog(page, trigger, menu);
    await navigateDirectoryPicker(dialog, pickerDir);

    const pathValue = dialog.locator(".harness-directory-picker__path-value");
    await dialog.locator(".harness-directory-picker__create-input").fill("nested-e2e");
    await dialog.getByRole("button", { name: "Create", exact: true }).click();

    // REQUIRED: creating a folder navigates the picker into it.
    await expect(pathValue).toHaveText(join(pickerDir, "nested-e2e"));

    // Then adopt the parent folder (which holds a file) and verify the tree.
    await dialog.locator(".harness-directory-picker__up").click();
    await expect(pathValue).toHaveText(pickerDir);
    await dialog.getByRole("button", { name: "Use this folder", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toContainText(basename(pickerDir));

    const sidebar = page.locator("#harness-chat-sidebar");
    await expect(sidebar.locator('.harness-file-tree__main[title="picker.txt"]')).toBeVisible();

    const baseline = (await (await request.get(`${API_BASE}/workspaces/baseline`)).json()) as {
      activeWorkspaceId?: string;
      items: Array<{ workspaceId: string; path: string }>;
    };
    const createdPicker = baseline.items.find((item) => item.path === pickerDir);
    expect(createdPicker, "picker-created workspace registered").toBeTruthy();
    expect(baseline.activeWorkspaceId, "picker-created workspace is active").toBe(
      createdPicker!.workspaceId,
    );

    await page.waitForTimeout(500);
    expect(pageErrors, `page errors:\n${pageErrors.join("\n")}`).toEqual([]);
    expect(consoleErrors, `console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
  } finally {
    createdRoots.add(tempRoot);
  }
});

test("workspace picker adopts an existing folder via 'Use this folder'", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const tempRoot = await makeTempRoot("picker-adopt");
  const adoptDir = join(tempRoot, "adopt-workspace");
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  try {
    await mkdir(adoptDir, { recursive: true });
    await writeFile(join(adoptDir, "adopted.txt"), "adopted workspace file\n");

    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => pageErrors.push(`${error.name}: ${error.message}`));

    const anchorAdopt = await createWorkspace(request, tempRoot, "Picker adopt anchor");
    await selectWorkspace(request, anchorAdopt.workspaceId);

    const { sidebar, trigger, menu } = await openChatSidebar(page, request, "Picker adopt journey");
    await expect(trigger).not.toHaveText("Workspace");

    const dialog = await openAddWorkspaceDialog(page, trigger, menu);
    await navigateDirectoryPicker(dialog, adoptDir);
    await dialog.getByRole("button", { name: "Use this folder", exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await expect(trigger).toContainText(basename(adoptDir));
    await expect(sidebar.locator('.harness-file-tree__main[title="adopted.txt"]')).toBeVisible();

    const baseline = (await (await request.get(`${API_BASE}/workspaces/baseline`)).json()) as {
      activeWorkspaceId?: string;
      items: Array<{ workspaceId: string; path: string }>;
    };
    const adopted = baseline.items.find((item) => item.path === adoptDir);
    expect(adopted, "adopted workspace registered").toBeTruthy();
    expect(baseline.activeWorkspaceId, "adopted workspace is active").toBe(
      adopted!.workspaceId,
    );

    await page.screenshot({ path: "/tmp/workspace-sidebar-journey.png", animations: "disabled" });
    await page.waitForTimeout(500);
    expect(pageErrors, `page errors:\n${pageErrors.join("\n")}`).toEqual([]);
    expect(consoleErrors, `console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
  } finally {
    createdRoots.add(tempRoot);
  }
});
