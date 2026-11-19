// Functional Playwright coverage for the harness `/terminal` page and the
// for-angular terminal components it mounts.
//
// The fixture host serves the built client plus deterministic pending terminal
// interactions for `chat-fixture`. Every decision request is intercepted and
// fulfilled locally so these tests never mutate the shared fixture state the
// mandatory i18n screenshot suite depends on.

import { test, expect, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env["HARNESS_FIXTURE_PORT"] ?? 4280}`;

async function openTerminal(page: Page): Promise<void> {
  await page.addInitScript((baseUrl) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      baseUrl;
  }, API_BASE);
  await page.goto("/terminal/chat-fixture", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".terminal-surface", { timeout: 30_000 });
}

async function selectApproval(page: Page): Promise<void> {
  await page
    .locator(".terminal-surface__item", { hasText: "shell" })
    .first()
    .click();
  await page.waitForSelector(".terminal-approval", { timeout: 30_000 });
}

test.describe("terminal page", () => {
  test("renders the pending question and serializes the ordered answer", async ({
    page,
  }) => {
    const requests: Array<Record<string, any>> = [];
    await page.route(
      "**/terminal/interactions/*/answer",
      async (route) => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            id: "terminal-question-fixture",
            sessionId: "chat-fixture",
            kind: "question",
            status: "answered",
            payload: {},
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }),
        });
      }
    );

    await openTerminal(page);
    await expect(page.locator(".terminal-question")).toBeVisible();
    await expect(page.locator(".terminal-surface__count-value")).toHaveText("2");

    await page.locator(".terminal-question__option", { hasText: "Staging" }).click();
    await page.locator("#terminal-question-1-answer").fill("ship after review");
    await page.locator(".terminal-question__button--primary").click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0].answer).toEqual({
      answers: [
        { selected: ["Staging"] },
        { selected: [], custom: "ship after review" },
      ],
    });
    await expect(page.locator(".terminal-question")).toHaveCount(0);
  });

  test("approving a tool posts the approve decision", async ({ page }) => {
    const requests: Array<Record<string, any>> = [];
    await page.route(
      "**/terminal/interactions/*/answer",
      async (route) => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            id: "terminal-approval-fixture",
            sessionId: "chat-fixture",
            kind: "approval",
            status: "approved",
            payload: { toolName: "shell" },
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }),
        });
      }
    );

    await openTerminal(page);
    await selectApproval(page);
    await expect(page.locator(".terminal-approval__value--code")).toHaveText(
      "shell"
    );
    await expect(page.locator(".terminal-approval__command")).toHaveText(
      "npm run build"
    );
    await page.locator(".terminal-approval__button--allow").click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({ answer: { approved: true } });
  });

  test("rejecting a tool posts the deny decision", async ({ page }) => {
    const requests: Array<Record<string, any>> = [];
    await page.route(
      "**/terminal/interactions/*/answer",
      async (route) => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            id: "terminal-approval-fixture",
            sessionId: "chat-fixture",
            kind: "approval",
            status: "rejected",
            payload: { toolName: "shell" },
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }),
        });
      }
    );

    await openTerminal(page);
    await selectApproval(page);
    await page.locator(".terminal-approval__button--deny").click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({ answer: { approved: false } });
  });

  test("cancelling a question posts to the cancel route", async ({ page }) => {
    let cancelledUrl = "";
    await page.route("**/terminal/interactions/*/cancel", async (route) => {
      cancelledUrl = route.request().url();
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: "terminal-question-fixture",
          sessionId: "chat-fixture",
          kind: "question",
          status: "cancelled",
          payload: {},
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }),
      });
    });

    await openTerminal(page);
    await expect(page.locator(".terminal-question")).toBeVisible();
    await page
      .locator(".terminal-question__button", { hasText: "Cancel" })
      .click();

    await expect.poll(() => cancelledUrl).toContain(
      "/terminal/interactions/terminal-question-fixture/cancel"
    );
  });

  test("shows the empty state when no interaction is pending", async ({ page }) => {
    await page.route("**/terminal/interactions?*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    });

    await openTerminal(page);
    await expect(page.locator(".terminal-surface__empty")).toBeVisible();
    await expect(page.locator(".terminal-surface__empty-title")).toContainText(
      "No pending questions or approvals"
    );
  });

  test("shows the error state when the interactions cannot be loaded", async ({
    page,
  }) => {
    await page.route("**/terminal/interactions?*", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "unavailable" }),
      });
    });

    await openTerminal(page);
    await expect(page.locator(".harness-terminal-page__error")).toBeVisible();
  });
});
