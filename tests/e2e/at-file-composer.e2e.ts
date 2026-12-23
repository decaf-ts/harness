// Playwright coverage for the harness workspace chat page's `@path` picker
// (`ngx-decaf-harness-chat-at-file-picker`) wired into the workspace chat composer
// (`[data-testid='workspace-composer']`), the files-off composer, and the
// `harnessApiBaseInterceptor` routing of root-relative `/files` requests.
//
// The deterministic harness API fixture lives in `harness-api-mock.ts`; the
// client itself is served by `harness-fixture-server.mjs` through the shared
// `playwright.i18n.config.ts` runner.

import { test, expect, type Page } from "@playwright/test";
import {
  FILES_SEARCH,
  FIXTURE_ORIGIN,
  mockHarnessApi,
} from "./harness-api-mock";

const WORKSPACE_ID = "at-file-fixture";
const WORKSPACES = [
  { workspaceId: WORKSPACE_ID, title: "at-file fixture", path: "/workspace" },
];
const COMPOSER_INPUT =
  "[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea";
const PICKER = "[data-testid='harness-at-file-picker']";
const PICKER_ROWS = `${PICKER} [role='option']`;

async function openChat(page: Page): Promise<void> {
  await page.goto(`/workspace/${WORKSPACE_ID}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(COMPOSER_INPUT, {
    timeout: 30_000,
  });
}

function composerInput(page: Page) {
  return page.locator(COMPOSER_INPUT);
}

async function openPicker(page: Page, token = "@"): Promise<void> {
  const input = composerInput(page);
  await input.click();
  await input.type(token);
  await page.waitForSelector(PICKER, { timeout: 15_000 });
}

test.describe("at-file composer", () => {
  test("typing @ opens the picker and a selected entry lands in the composer draft", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page, { workspaces: WORKSPACES });
    await openChat(page);

    await openPicker(page);

    const rows = page.locator(PICKER_ROWS);
    await expect(rows).toHaveCount(FILES_SEARCH.files.length);
    await expect(
      page.locator(PICKER_ROWS, { hasText: "app.ts" })
    ).toBeVisible();

    await page.locator(PICKER_ROWS, { hasText: "app.ts" }).click();

    await expect(page.locator(PICKER)).toHaveCount(0);
    await expect(composerInput(page)).toHaveValue(/@src\/app\.ts/);

    // The reference is only a path; the file content never entered the draft.
    await expect(composerInput(page)).not.toHaveValue(
      /class |function |import /
    );

    expect(api.fileRequests().map((url) => url.pathname)).toEqual(
      expect.arrayContaining([
        "/harness-api/files/settings",
        "/harness-api/files/search",
      ])
    );
  });

  test("supports ArrowDown/ArrowUp/Enter/Escape keyboard navigation", async ({
    page,
  }) => {
    await mockHarnessApi(page, { workspaces: WORKSPACES });
    await openChat(page);
    await openPicker(page);

    const rows = page.locator(PICKER_ROWS);
    await expect(rows.nth(0)).toHaveAttribute("aria-selected", "true");

    await composerInput(page).press("ArrowDown");
    await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(rows.nth(0)).toHaveAttribute("aria-selected", "false");

    await composerInput(page).press("ArrowUp");
    await expect(rows.nth(0)).toHaveAttribute("aria-selected", "true");

    await composerInput(page).press("Escape");
    await expect(page.locator(PICKER)).toHaveCount(0);

    // Reopen on an empty draft and accept the active (first) candidate with Enter.
    await composerInput(page).fill("");
    await composerInput(page).type("@");
    await expect(page.locator(PICKER)).toBeVisible();
    await composerInput(page).press("Enter");

    await expect(page.locator(PICKER)).toHaveCount(0);
    await expect(composerInput(page)).toHaveValue(/@README\.md/);
  });

  test("shows the picker loading state while the workspace index is in flight", async ({
    page,
  }) => {
    await mockHarnessApi(page, { workspaces: WORKSPACES, searchDelayMs: 1_500 });
    await openChat(page);
    await openPicker(page);

    await expect(
      page.locator("[data-testid='harness-at-file-picker-loading']")
    ).toContainText("Indexing workspace paths");

    await expect(page.locator(PICKER_ROWS).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.locator("[data-testid='harness-at-file-picker-loading']")
    ).toHaveCount(0);
  });

  test("shows the empty state when the query matches nothing", async ({
    page,
  }) => {
    await mockHarnessApi(page, { workspaces: WORKSPACES });
    await openChat(page);
    await openPicker(page, "@zzzznomatch");

    await expect(
      page.locator("[data-testid='harness-at-file-picker-empty']")
    ).toHaveText("No matching workspace paths");
    await expect(page.locator(PICKER_ROWS)).toHaveCount(0);
  });

  test("shows the truncated-index notice when the server caps the index", async ({
    page,
  }) => {
    await mockHarnessApi(page, {
      workspaces: WORKSPACES,
      filesSearch: { ...FILES_SEARCH, truncated: true },
    });
    await openChat(page);
    await openPicker(page);

    await expect(
      page.locator("[data-testid='harness-at-file-picker-truncated']")
    ).toContainText("The workspace index is truncated");
  });

  test("routes @ files requests through the harness API base, not the static host", async ({
    page,
  }) => {
    const allRequests: URL[] = [];
    page.on("request", (request) => allRequests.push(new URL(request.url())));

    const api = await mockHarnessApi(page, { workspaces: WORKSPACES });
    await openChat(page);
    await openPicker(page);
    await expect(page.locator(PICKER_ROWS).first()).toBeVisible();

    const fileRequests = api.fileRequests();
    expect(fileRequests.length).toBeGreaterThanOrEqual(2);
    for (const url of fileRequests) {
      expect(url.origin).toBe(FIXTURE_ORIGIN);
      expect(url.pathname.startsWith("/harness-api/files")).toBe(true);
    }

    // Nothing was requested from the static host's bare `/files` route.
    const bareFileRequests = allRequests.filter(
      (url) => url.pathname === "/files" || url.pathname.startsWith("/files/")
    );
    expect(bareFileRequests).toEqual([]);
  });

  test("renders a readable error message when the index request fails", async ({
    page,
  }) => {
    await mockHarnessApi(page, { workspaces: WORKSPACES, filesSearch: null });
    await openChat(page);
    await openPicker(page);

    const error = page.locator(
      "[data-testid='harness-at-file-picker-error']"
    );
    await expect(error).toBeVisible();
    await expect(error).toContainText("Workspace paths are unavailable.");
    await expect(error).not.toContainText("[object Object]");
    await expect(error.locator("span")).not.toHaveText(/^\s*$/);
  });

  test("keeps the workspace composer without a picker when the files plugin is not mounted", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page, { workspaces: WORKSPACES, filesSettings: null });
    await openChat(page);

    await expect(page.locator("[data-testid='workspace-composer']")).toBeVisible();
    await expect(page.locator(PICKER)).toHaveCount(0);

    await composerInput(page).click();
    await composerInput(page).type("@");
    await expect(page.locator(PICKER)).toHaveCount(0);
    await expect(
      page.locator("[data-testid='harness-at-file-picker-error']")
    ).toHaveCount(0);

    expect(api.fileRequests().map((url) => url.pathname)).toContain(
      "/harness-api/files/settings"
    );
  });
});

test.describe("at-file composer Portuguese copy", () => {
  test("resolves at.file.* strings in Portuguese with no English fallback leak", async ({
    page,
  }) => {
    // The workspace route hides the shell language toggle; seed the persisted
    // language key (`DCF_LANG_STORAGE_KEY`) so the client boots in Portuguese.
    await page.addInitScript(() => {
      localStorage.setItem("dcf-lang", "pt");
    });
    await mockHarnessApi(page, { workspaces: WORKSPACES });
    await openChat(page);

    await openPicker(page);
    await expect(
      page.locator(`${PICKER} [role='listbox']`)
    ).toHaveAttribute("aria-label", "Caminhos do espaço de trabalho");

    await composerInput(page).fill("");
    await composerInput(page).type("@zzzznomatch");
    await expect(
      page.locator("[data-testid='harness-at-file-picker-empty']")
    ).toHaveText("Nenhum caminho do espaço de trabalho corresponde");
    await expect(
      page.locator("[data-testid='harness-at-file-picker-empty']")
    ).not.toHaveText("No matching workspace paths");

    await composerInput(page).fill("");
    await composerInput(page).type("@");
    await page.locator(PICKER_ROWS, { hasText: "app.ts" }).click();
    await expect(composerInput(page)).toHaveValue(/@src\/app\.ts/);
  });
});
