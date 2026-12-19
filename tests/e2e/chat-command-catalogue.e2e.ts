// SAA-3807 regression for SAA-3801: the `/chat` route must load cleanly while
// the plugin slash-command catalogue resolves. The original failure was a
// `TypeError: (intermediate value).filter is not a function` (plus related
// `Cannot read properties of undefined (reading 'map')` errors) while the page
// folded `GET /commands` into the composer palette.
//
// The deterministic harness API fixture lives in `harness-api-mock.ts`; the
// built client is served by `harness-fixture-server.mjs` through the shared
// `playwright.i18n.config.ts` runner.

import { test, expect, type Page } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

// One enabled plugin (its command must appear) and one disabled plugin (its
// command must be absent from the rendered catalogue).
const PLUGINS = [
  {
    name: "@decaf-ts/harness-terminal",
    version: "0.1.0",
    directory: "/plugins/terminal",
    bundles: ["base", "web-app"],
    enabled: true,
  },
  {
    name: "@decaf-ts/harness-dummy",
    version: "0.1.0",
    directory: "/plugins/dummy",
    bundles: ["base"],
    enabled: false,
  },
];

// Exact signatures the SAA-3801 regression surfaced in the browser console.
const FORBIDDEN_ERROR_FRAGMENTS = [
  "filter is not a function",
  "reading 'map'",
  "Failed to load the plugin slash-command catalog",
];

interface CapturedErrors {
  consoleErrors: string[];
  pageErrors: string[];
}

function captureErrors(page: Page): CapturedErrors {
  const errors: CapturedErrors = { consoleErrors: [], pageErrors: [] };
  page.on("console", (message) => {
    if (message.type() === "error") errors.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => errors.pageErrors.push(`${error.name}: ${error.message}`));
  return errors;
}

function forbiddenErrors(errors: CapturedErrors): string[] {
  return [...errors.consoleErrors, ...errors.pageErrors].filter((entry) =>
    FORBIDDEN_ERROR_FRAGMENTS.some((fragment) => entry.includes(fragment)),
  );
}

function formatErrors(errors: string[]): string {
  return errors.length ? errors.map((entry) => `- ${entry}`).join("\n") : "(none)";
}

/** Open `/chat` and wait for the page composer to settle. */
async function openChat(page: Page): Promise<void> {
  await page.goto("/chat", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".harness-chat-page__composer")).toBeVisible({
    timeout: 30_000,
  });
  // The page composer is either the at-file composer (files plugin enabled) or
  // the agent shell fallback; both render the shared `[data-testid='chat-composer-input'] textarea`.
  await expect(
    page.locator(".harness-chat-page__composer [data-testid='chat-composer-input'] textarea"),
  ).toBeVisible({ timeout: 30_000 });
}

/** Type the slash token into the page composer and wait for the palette. */
async function openSlashPalette(page: Page, token = "/"): Promise<void> {
  const input = page.locator(".harness-chat-page__composer [data-testid='chat-composer-input'] textarea");
  await input.click();
  await input.press(token);
  await expect(page.locator('[data-testid="chat-slash-palette"]')).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("chat slash-command catalogue", () => {
  test("SAA-3807: /chat loads cleanly and lists only enabled plugin commands", async ({
    page,
  }) => {
    const errors = captureErrors(page);
    const commandsSettled = page
      .waitForResponse(
        (response) => new URL(response.url()).pathname === "/harness-api/commands",
        { timeout: 30_000 },
      )
      .catch(() => null);

    await mockHarnessApi(page, { plugins: PLUGINS });
    await openChat(page);

    const commandsResponse = await commandsSettled;
    expect(commandsResponse, "GET /commands resolved").not.toBeNull();
    expect(commandsResponse?.ok(), `GET /commands status ${commandsResponse?.status()}`).toBe(
      true,
    );

    await openSlashPalette(page);

    const enabledCommand = page.locator(
      '[data-testid="chat-slash-command-terminal.command"]',
    );
    await expect(enabledCommand).toBeVisible();
    await expect(enabledCommand.locator("button")).toHaveAttribute("data-command", "terminal.command");
    await expect(enabledCommand).toContainText("/terminal.command");

    // The disabled plugin contributes no command, while built-ins still render.
    await expect(
      page.locator('[data-testid="chat-slash-command-dummy.command"]'),
    ).toHaveCount(0);
    await expect(page.locator('[data-command="dummy.command"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="chat-slash-command-help"]')).toBeVisible();

    // A contributed command exists, so the "no plugin commands" note must not
    // replace the palette.
    await expect(page.locator('[data-testid="chat-slash-no-plugins"]')).toHaveCount(0);

    // Let deferred session/catalogue work surface any late errors.
    await page.waitForTimeout(500);

    expect(
      forbiddenErrors(errors),
      `SAA-3801 error signatures:\n${formatErrors(forbiddenErrors(errors))}`,
    ).toEqual([]);
    expect(errors.pageErrors, `uncaught page errors:\n${formatErrors(errors.pageErrors)}`).toEqual(
      [],
    );
    expect(
      errors.consoleErrors,
      `console errors:\n${formatErrors(errors.consoleErrors)}`,
    ).toEqual([]);
  });

  test("SAA-3807: a non-array catalogue payload cannot crash the /chat load", async ({
    page,
  }) => {
    // The SAA-3801 crash came from non-array `GET /commands` and
    // `GET /terminal/interactions` responses (`.filter`/`.map` on an object).
    // The fixture now answers with arrays, so override both here to keep the
    // defensive normalization covered: dropping either `Array.isArray` guard
    // must fail this test even though the array case still passes.
    const errors = captureErrors(page);
    const requested: string[] = [];
    page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (
        pathname === "/harness-api/commands" ||
        pathname === "/harness-api/terminal/interactions"
      ) {
        requested.push(pathname);
      }
    });
    await mockHarnessApi(page, { plugins: PLUGINS });
    await page.route("**/harness-api/commands", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ commands: [] }),
      }),
    );
    await page.route("**/harness-api/terminal/interactions**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ interactions: [] }),
      }),
    );

    await openChat(page);
    await openSlashPalette(page);

    // Built-ins survive a non-array catalogue; plugin commands are dropped.
    await expect(page.locator('[data-testid="chat-slash-command-help"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="chat-slash-command-terminal.command"]'),
    ).toHaveCount(0);
    await expect(page.locator('[data-testid="chat-slash-no-plugins"]')).toBeVisible();

    // Both non-array payloads must actually have been exercised.
    await expect
      .poll(() => requested)
      .toEqual(
        expect.arrayContaining([
          "/harness-api/commands",
          "/harness-api/terminal/interactions",
        ]),
      );

    await page.waitForTimeout(500);

    expect(
      forbiddenErrors(errors),
      `SAA-3801 error signatures:\n${formatErrors(forbiddenErrors(errors))}`,
    ).toEqual([]);
    expect(errors.pageErrors, `uncaught page errors:\n${formatErrors(errors.pageErrors)}`).toEqual(
      [],
    );
    expect(
      errors.consoleErrors,
      `console errors:\n${formatErrors(errors.consoleErrors)}`,
    ).toEqual([]);
  });
});
