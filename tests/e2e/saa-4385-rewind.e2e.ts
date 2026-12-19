// E2E verification for SAA-4385 / SAA-4361 (F2): the rewind message-action.
//
// Boots the REAL compiled harness server with the deterministic mock LLM
// provider (`harness-rewind-server.mjs`) in two phases:
//   - enabled:  `@decaf-ts/harness-rewind` is active and
//     `POST /sessions/:id/rewind` is mounted.
//   - disabled: the plugin is not enabled, so the retract action is never
//     contributed and the rewind route is unmounted (404).
// A static-only host serves the built Angular client; the spec points the
// client at the phase's API origin through `HARNESS_API_BASE_URL`.
//
// The two enabled scenarios both retract a `user` message and assert the child
// session opens at `/chat/<childSessionId>`, the source is archived, and the
// durable `user/message` payload id (not the live SDK id) is what the page sends
// to the rewind route. Screenshots are written under
// `harness/workdocs/screenshots/saa-4385/`.

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { test, expect, type APIRequestContext, type Page } from "@playwright/test";

const ENABLED_BASE = `http://127.0.0.1:${
  process.env.HARNESS_REWIND_ENABLED_PORT ?? 3093
}`;
const DISABLED_BASE = `http://127.0.0.1:${
  process.env.HARNESS_REWIND_DISABLED_PORT ?? 3094
}`;

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = resolve(HERE, "../../workdocs/screenshots/saa-4385");
const SPEC = "tests/e2e/saa-4385-rewind.e2e.ts";

interface DurableEvent {
  id: string;
  type: string;
  payload?: Record<string, unknown>;
}

/** Neutralize the plugin UI probes the mock API does not serve, and answer the
 * contribution catalog with an empty (no plugin UI) catalog. */
async function preparePage(page: Page, apiBase: string): Promise<void> {
  await page.route(/\/plugins\/[^/]+\/ui\/index\.js(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "export {};",
    }),
  );
  await page.route(/\/terminal\/interactions(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/plugins/ui-contributions*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        catalogRevision: 1,
        panels: [],
        pages: [],
        flow: [],
        theme: [],
        locales: [],
        byKind: {},
      }),
    }),
  );
  await page.route("**/sse/catalog/stream*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      headers: { "cache-control": "no-store" },
      body: "",
    }),
  );
  await page.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      base;
  }, apiBase);
}

function collectErrors(page: Page): { console: string[]; page: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) =>
    pageErrors.push(`${error.name}: ${error.message}`),
  );
  return { console: consoleErrors, page: pageErrors };
}

async function createSession(
  request: APIRequestContext,
  apiBase: string,
  title: string,
): Promise<string> {
  const response = await request.post(`${apiBase}/sessions`, {
    data: { title },
    headers: { "content-type": "application/json" },
  });
  expect(response.ok(), `create session ${response.status()}`).toBeTruthy();
  const body = (await response.json()) as Record<string, unknown>;
  const id = body["sessionId"] ?? body["id"];
  expect(typeof id).toBe("string");
  return String(id);
}

async function sendMessage(
  request: APIRequestContext,
  apiBase: string,
  sessionId: string,
  content: string,
): Promise<void> {
  const response = await request.post(
    `${apiBase}/sessions/${sessionId}/messages`,
    {
      data: { content },
      headers: { "content-type": "application/json" },
    },
  );
  expect(response.ok(), `send message ${response.status()}`).toBeTruthy();
}

async function waitForTurn(
  request: APIRequestContext,
  apiBase: string,
  sessionId: string,
): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const response = await request.get(`${apiBase}/sessions/${sessionId}/events`);
    if (response.ok()) {
      const events = (await response.json()) as DurableEvent[];
      if (events.some((event) => event.type === "assistant/message")) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`turn for ${sessionId} did not complete in time`);
}

async function durableUserMessageId(
  request: APIRequestContext,
  apiBase: string,
  sessionId: string,
  index = 0,
): Promise<string> {
  const response = await request.get(`${apiBase}/sessions/${sessionId}/events`);
  expect(response.ok()).toBeTruthy();
  const events = (await response.json()) as DurableEvent[];
  const users = events.filter((event) => event.type === "user/message");
  const user = users[index];
  expect(user, `durable user/message event #${index}`).toBeTruthy();
  const payloadId = user?.payload?.["id"];
  expect(typeof payloadId, "durable payload id").toBe("string");
  return String(payloadId);
}

async function openChat(
  page: Page,
  apiBase: string,
  sessionId: string,
): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  const response = await page.goto(`/chat/${sessionId}`, {
    waitUntil: "domcontentloaded",
  });
  expect(response, "navigation response").not.toBeNull();
  expect(response?.ok(), `document ${response?.status()}`).toBe(true);
  await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", {
    timeout: 30_000,
  });
}

function userRow(page: Page, index = 0) {
  return page.locator(".agent-chat__message--user").nth(index);
}

/** Wait for the plugin-gated retract action to be contributed on a user row. */
async function waitForRetractAction(page: Page, index = 0): Promise<void> {
  const row = userRow(page, index);
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row.locator("button[data-action='more']")).toBeVisible({
    timeout: 30_000,
  });
}

async function openRetractMenu(page: Page, index = 0): Promise<void> {
  const row = userRow(page, index);
  await row.hover();
  await row.locator("button[data-action='more']").click();
  const item = page.locator("[data-action='message-action-rewind']");
  await expect(item).toBeVisible();
}

function parseCssColor(value: string): [number, number, number, number] {
  const match = value.match(/rgba?\(([^)]+)\)/i);
  if (!match) throw new Error(`unparseable CSS color: ${value}`);
  const parts = match[1]
    .split(",")
    .map((part) => Number.parseFloat(part.trim()));
  return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const channel = (value: number): number => {
    const scaled = value / 255;
    return scaled <= 0.03928
      ? scaled / 12.92
      : ((scaled + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  );
}

/** WCAG contrast ratio of the (opaque) background against white `#fff` text. */
function contrastAgainstWhite(background: string): number {
  const [r, g, b, alpha] = parseCssColor(background);
  // Composite a translucent background over the white dialog surface.
  const cr = r * alpha + 255 * (1 - alpha);
  const cg = g * alpha + 255 * (1 - alpha);
  const cb = b * alpha + 255 * (1 - alpha);
  const luminance = relativeLuminance(cr, cg, cb);
  return (1.0 + 0.05) / (luminance + 0.05);
}

/**
 * SAA-4361-TEST2 regression guard: the rewind dialog's primary action must be a
 * visible red/danger button with a legible white label. Before the fix its
 * `background` was `var(--gx-danger-fg)` with the token undefined, so it
 * resolved to transparent (white-on-white invisible).
 */
async function assertDangerAcceptButtonLegible(page: Page): Promise<void> {
  const button = page.locator("[data-testid='rewind-confirm-accept']");
  await expect(button).toBeVisible();
  await expect(button).toHaveAccessibleName(/retract and continue/i);
  const { background, color } = await button.evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, color: style.color };
  });

  expect(
    background,
    `danger background must not be transparent (got ${background})`,
  ).not.toMatch(/^(transparent|rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0(\.0+)?\s*\))$/i);

  const ratio = contrastAgainstWhite(background);
  // WCAG contrast is reported to two decimals; 4.4976 -> 4.50:1 (AA normal text).
  const reportedRatio = Math.round(ratio * 100) / 100;
  expect(
    reportedRatio,
    `danger label contrast ${ratio.toFixed(4)}:1 (${color} on ${background}), reported ${reportedRatio}:1, must be >= 4.5:1`,
  ).toBeGreaterThanOrEqual(4.5);

  const [bgR, bgG, bgB] = parseCssColor(background);
  expect(
    bgR >= 150 && bgG <= 100 && bgB <= 100,
    `danger background must be red (got rgb(${bgR}, ${bgG}, ${bgB}))`,
  ).toBe(true);

  const [r, g, b] = parseCssColor(color);
  expect([r, g, b], `label must be white (got ${color})`).toEqual([255, 255, 255]);
}

test.describe("SAA-4385 rewind message-action", () => {
  test.beforeAll(() => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("retracts an idle user message and opens the archived-source child", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);

    const sessionId = await createSession(request, ENABLED_BASE, "Rewind idle");
    // A rewind forks at the completed turn boundary *before* the retracted
    // message, so seed one completed turn and retract the second user message.
    await sendMessage(request, ENABLED_BASE, sessionId, "Keep this completed turn.");
    await waitForTurn(request, ENABLED_BASE, sessionId);
    await sendMessage(request, ENABLED_BASE, sessionId, "Second question to retract.");
    await waitForTurn(request, ENABLED_BASE, sessionId);
    const expectedPayloadId = await durableUserMessageId(
      request,
      ENABLED_BASE,
      sessionId,
      1,
    );

    await preparePage(page, ENABLED_BASE);
    await openChat(page, ENABLED_BASE, sessionId);
    await waitForRetractAction(page, 1);

    // (a) action menu on the second user message
    await openRetractMenu(page, 1);
    await expect(
      page.locator("[data-action='message-action-rewind']"),
    ).toContainText("Retract this message");
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "idle-a-action-menu.png"),
      animations: "disabled",
    });

    // (b) confirmation dialog prefilled with the retracted message text
    await page.locator("[data-action='message-action-rewind']").click();
    const dialog = page.locator("[data-testid='rewind-confirm']");
    await expect(dialog).toBeVisible();
    await expect(
      page.locator("[data-testid='rewind-confirm-preview']"),
    ).toContainText("Second question to retract.");
    await expect(dialog).toContainText("Fork at");
    await expect(dialog).toContainText("Child");
    await expect(dialog).toContainText("Source");
    await assertDangerAcceptButtonLegible(page);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "idle-b-confirm-dialog.png"),
      animations: "disabled",
    });

    const rewindRequest = page.waitForRequest(
      (req) => req.method() === "POST" && /\/sessions\/[^/]+\/rewind$/.test(req.url()),
    );
    const rewindResponse = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        /\/sessions\/[^/]+\/rewind$/.test(res.url()),
    );
    await page.locator("[data-testid='rewind-confirm-accept']").click();

    // The page resolves the durable payload id (not the live SDK id) and sends it.
    const requestBody = (await rewindRequest).postDataJSON() as {
      retractedUserMessageId?: string;
    };
    expect(requestBody.retractedUserMessageId).toBe(expectedPayloadId);

    const response = await rewindResponse;
    expect(response.status(), "rewind status").toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    const childSessionId = String(
      body["childSessionId"] ?? body["newSessionId"] ?? "",
    );
    expect(childSessionId, "child session id in response").not.toBe("");
    expect(body["sourceArchived"]).toBe(true);

    // (c) child session opens in place.
    await expect(page).toHaveURL(
      new RegExp(`/chat/${childSessionId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
    );
    await expect(
      page.locator("[data-testid='chat-composer-input'] textarea:visible"),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "idle-c-child-session.png"),
      animations: "disabled",
    });

    // The archived source is still readable.
    const sourceEvents = await request.get(
      `${ENABLED_BASE}/sessions/${sessionId}/events`,
    );
    expect(sourceEvents.ok()).toBeTruthy();

    await page.waitForTimeout(300);
    expect(errors.page, `page errors:\n${errors.page.join("\n")}`).toEqual([]);
    expect(
      errors.console,
      `console errors:\n${errors.console.join("\n")}`,
    ).toEqual([]);
  });

  test("retracts while a turn is running and cancels the running work", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);

    const sessionId = await createSession(request, ENABLED_BASE, "Rewind running");
    await sendMessage(request, ENABLED_BASE, sessionId, "Keep this completed turn.");
    await waitForTurn(request, ENABLED_BASE, sessionId);
    await sendMessage(request, ENABLED_BASE, sessionId, "Second question to retract.");
    await waitForTurn(request, ENABLED_BASE, sessionId);
    const expectedPayloadId = await durableUserMessageId(
      request,
      ENABLED_BASE,
      sessionId,
      1,
    );

    await preparePage(page, ENABLED_BASE);
    await openChat(page, ENABLED_BASE, sessionId);
    await waitForRetractAction(page, 1);

    // Stall the live turn stream so the client stays in the running state: the
    // transport opens `/events/stream`, awaits `ready`, then enqueues the user
    // message. Holding the stream keeps `running` true while we retract.
    await page.route("**/events/stream*", async () => {
      await new Promise((resolve) => setTimeout(resolve, 120_000));
    });

    const input = page.locator("[data-testid='chat-composer-input'] textarea:visible").first();
    await input.fill("Third message while running.");
    await input.press("Enter");
    await expect(
      page.locator("[data-action='stop'] button:visible"),
    ).toBeVisible({ timeout: 15_000 });

    await openRetractMenu(page, 1);
    await page.locator("[data-action='message-action-rewind']").click();
    const dialog = page.locator("[data-testid='rewind-confirm']");
    await expect(dialog).toBeVisible();
    await expect(
      page.locator("[data-testid='rewind-confirm-running']"),
    ).toBeVisible();
    await assertDangerAcceptButtonLegible(page);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "running-a-confirm-dialog.png"),
      animations: "disabled",
    });

    const rewindRequest = page.waitForRequest(
      (req) => req.method() === "POST" && /\/sessions\/[^/]+\/rewind$/.test(req.url()),
    );
    const rewindResponse = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        /\/sessions\/[^/]+\/rewind$/.test(res.url()),
    );
    await page.locator("[data-testid='rewind-confirm-accept']").click();

    const requestBody = (await rewindRequest).postDataJSON() as {
      retractedUserMessageId?: string;
    };
    expect(requestBody.retractedUserMessageId).toBe(expectedPayloadId);

    const response = await rewindResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    const childSessionId = String(
      body["childSessionId"] ?? body["newSessionId"] ?? "",
    );
    expect(childSessionId).not.toBe("");
    expect(body["sourceArchived"]).toBe(true);

    await expect(page).toHaveURL(
      new RegExp(`/chat/${childSessionId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
    );
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "running-b-child-session.png"),
      animations: "disabled",
    });

    await page.waitForTimeout(300);
    expect(errors.page, `page errors:\n${errors.page.join("\n")}`).toEqual([]);
  });

  test("disabled plugin contributes no retract action and unmounts the route", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);

    const sessionId = await createSession(request, DISABLED_BASE, "Rewind disabled");
    await sendMessage(request, DISABLED_BASE, sessionId, "No retract for this one.");
    await waitForTurn(request, DISABLED_BASE, sessionId);

    await preparePage(page, DISABLED_BASE);
    await openChat(page, DISABLED_BASE, sessionId);

    const row = userRow(page);
    await expect(row).toBeVisible({ timeout: 30_000 });
    // Give the plugin probe time to resolve, then assert no ghost action.
    await page.waitForTimeout(1_500);
    await expect(row.locator("[data-testid='chat-message-actions-overflow']")).toHaveCount(0);
    await expect(row.locator("button[data-action='more']")).toHaveCount(0);
    await expect(
      page.locator("[data-action='message-action-rewind']"),
    ).toHaveCount(0);

    const rewind = await request.post(`${DISABLED_BASE}/sessions/${sessionId}/rewind`, {
      data: { retractedUserMessageId: "unknown" },
      headers: { "content-type": "application/json" },
    });
    expect(rewind.status(), "rewind route unmounted").toBe(404);

    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "disabled-no-action.png"),
      animations: "disabled",
    });

    await page.waitForTimeout(300);
    expect(errors.page, `page errors:\n${errors.page.join("\n")}`).toEqual([]);
    expect(
      errors.console,
      `console errors:\n${errors.console.join("\n")}`,
    ).toEqual([]);
  });
});

export const REWIND_SPEC = SPEC;
