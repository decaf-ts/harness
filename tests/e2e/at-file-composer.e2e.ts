// Playwright coverage for the harness chat page's for-angular files composer
// (`ngx-decaf-at-file-composer`), the files-off fallback composer, and the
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

const SESSION_ID = "at-file-fixture";

async function openChat(page: Page): Promise<void> {
  await page.goto(`/chat/${SESSION_ID}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".at-file-composer [data-testid='chat-composer-input'] textarea", {
    timeout: 30_000,
  });
}

function composerInput(page: Page) {
  return page.locator(".at-file-composer [data-testid='chat-composer-input'] textarea");
}

async function openPicker(page: Page, token = "@"): Promise<void> {
  const input = composerInput(page);
  await input.click();
  await input.type(token);
  await page.waitForSelector(".at-file-picker", { timeout: 15_000 });
}

test.describe("at-file composer", () => {
  test("typing @ opens the picker and a selected entry lands as a docked reference", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page);
    await openChat(page);

    await openPicker(page);

    const rows = page.locator(".at-file-picker__row");
    await expect(rows).toHaveCount(FILES_SEARCH.files.length);
    await expect(
      page.locator(".at-file-picker__row", { hasText: "app.ts" })
    ).toBeVisible();

    await page.locator(".at-file-picker__row", { hasText: "app.ts" }).click();

    await expect(page.locator(".at-file-picker")).toHaveCount(0);
    await expect(composerInput(page)).toHaveValue(/@src\/app\.ts/);

    const dock = page.locator(".at-file-dock");
    await expect(dock).toBeVisible();
    await expect(dock.locator(".at-file-dock__path")).toHaveText("src/app.ts");

    // The reference is only a path; the file content never entered the draft.
    await expect(composerInput(page)).not.toHaveValue(
      /class |function |import /
    );

    // Removing the dock row removes the token from the draft.
    await dock.locator(".at-file-dock__remove").click();
    await expect(page.locator(".at-file-dock")).toHaveCount(0);
    await expect(composerInput(page)).not.toHaveValue(/@src\/app\.ts/);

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
    await mockHarnessApi(page);
    await openChat(page);
    await openPicker(page);

    const rows = page.locator(".at-file-picker__row");
    await expect(rows.nth(0)).toHaveAttribute("aria-selected", "true");

    await composerInput(page).press("ArrowDown");
    await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(rows.nth(0)).toHaveAttribute("aria-selected", "false");

    await composerInput(page).press("ArrowUp");
    await expect(rows.nth(0)).toHaveAttribute("aria-selected", "true");

    await composerInput(page).press("Escape");
    await expect(page.locator(".at-file-picker")).toHaveCount(0);

    // Reopen on an empty draft and accept the active (first) candidate with Enter.
    await composerInput(page).fill("");
    await composerInput(page).type("@");
    await expect(page.locator(".at-file-picker")).toBeVisible();
    await composerInput(page).press("Enter");

    await expect(page.locator(".at-file-picker")).toHaveCount(0);
    await expect(composerInput(page)).toHaveValue(/@README\.md/);
    await expect(page.locator(".at-file-dock__path")).toHaveText("README.md");
  });

  test("shows the picker loading state while the workspace index is in flight", async ({
    page,
  }) => {
    await mockHarnessApi(page, { searchDelayMs: 1_500 });
    await openChat(page);
    await openPicker(page);

    await expect(page.locator(".at-file-picker__status")).toContainText(
      "Indexing workspace paths"
    );

    await expect(page.locator(".at-file-picker__row").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator(".at-file-picker__status")).toHaveCount(0);
  });

  test("shows the empty state when the query matches nothing", async ({
    page,
  }) => {
    await mockHarnessApi(page);
    await openChat(page);
    await openPicker(page, "@zzzznomatch");

    await expect(page.locator(".at-file-picker__empty")).toHaveText(
      "No matching workspace paths"
    );
    await expect(page.locator(".at-file-picker__row")).toHaveCount(0);
  });

  test("shows the truncated-index notice when the server caps the index", async ({
    page,
  }) => {
    await mockHarnessApi(page, {
      filesSearch: { ...FILES_SEARCH, truncated: true },
    });
    await openChat(page);
    await openPicker(page);

    await expect(
      page.locator(".at-file-picker__status[role='note']")
    ).toContainText("The workspace index is truncated");
  });

  test("routes @ files requests through the harness API base, not the static host", async ({
    page,
  }) => {
    const allRequests: URL[] = [];
    page.on("request", (request) => allRequests.push(new URL(request.url())));

    const api = await mockHarnessApi(page);
    await openChat(page);
    await openPicker(page);
    await expect(page.locator(".at-file-picker__row").first()).toBeVisible();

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
    await mockHarnessApi(page, { filesSearch: null });
    await openChat(page);

    const error = page.locator(".at-file-composer__error");
    await expect(error).toBeVisible();
    await expect(error).toContainText("Workspace paths are unavailable.");
    await expect(error).not.toContainText("[object Object]");
    await expect(error.locator("span")).not.toHaveText(/^\s*$/);
  });

  test("falls back to the agent shell composer when the files plugin is not mounted", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page, { filesSettings: null });
    await page.goto(`/chat/${SESSION_ID}`, { waitUntil: "domcontentloaded" });

    await page.waitForSelector("ngx-decaf-dcfh-composer-shell", {
      timeout: 30_000,
    });

    await expect(page.locator(".at-file-composer")).toHaveCount(0);
    await expect(page.locator(".at-file-composer__error")).toHaveCount(0);
    await expect(
      page.locator("ngx-decaf-dcfh-composer-shell [data-testid='chat-composer-input'] textarea")
    ).toBeVisible();

    expect(api.fileRequests().map((url) => url.pathname)).toContain(
      "/harness-api/files/settings"
    );
  });
});

test.describe("at-file composer Portuguese copy", () => {
  test("resolves at.file.* strings in Portuguese with no English fallback leak", async ({
    page,
  }) => {
    await mockHarnessApi(page);
    await openChat(page);

    await page.locator("#harness-language-toggle").click();
    await expect(page.locator("#harness-language-toggle")).toContainText(
      "English"
    );

    await openPicker(page);
    await expect(page.locator(".at-file-picker__list")).toHaveAttribute(
      "aria-label",
      "Caminhos do espaço de trabalho"
    );

    await composerInput(page).fill("");
    await composerInput(page).type("@zzzznomatch");
    await expect(page.locator(".at-file-picker__empty")).toHaveText(
      "Nenhum caminho correspondente"
    );
    await expect(page.locator(".at-file-picker__empty")).not.toHaveText(
      "No matching workspace paths"
    );

    await composerInput(page).fill("");
    await composerInput(page).type("@");
    await page.locator(".at-file-picker__row", { hasText: "app.ts" }).click();

    const remove = page.locator(".at-file-dock__remove");
    await expect(remove).toHaveAttribute("aria-label", "Remover src/app.ts");
    await expect(remove).not.toHaveAttribute("aria-label", "Remove src/app.ts");
  });
});
