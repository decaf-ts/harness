// Playwright coverage for the SAA-2464 creator with-ai unlock UI driven against
// the REAL harness backend (SAA-2463), not `harness-api-mock.ts`.
//
// The SAA-2468 mock suite already proves the UI contract. This spec proves the
// UI <-> real backend seam: the compiled server boots with the creator plugin
// allowlisted and the with-ai key supplied through the documented env order,
// `/creator/*` is really mounted, and a runtime unlock decrypts the real 118
// decaf skills so the catalog grows from 5 to 123 with no restart.
//
// Run via `playwright.real-backend.config.ts`, which starts:
//   - `harness-real-server.mjs`  (real API + creator controller) on 3090
//   - `harness-fixture-server.mjs` (static client only) on 4312
// The client is pointed at the real API with `HARNESS_API_BASE_URL`.
//
// The with-ai key is read from the repo `.with-ai` (never printed) and typed
// into the UI. Traces/screenshots are disabled in this config for that reason.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  test,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_REAL_PORT ?? 3090}`;

const CREATOR_SKILL_COUNT = 5;
const DECAF_SKILL_COUNT = 118;
const TOTAL_SKILL_COUNT = CREATOR_SKILL_COUNT + DECAF_SKILL_COUNT;
const DECAF_SKILL_SAMPLES = ["as-graph", "core", "as-zod-model-bridge"];

const LOCKED_EN = "Locked. Enter the decryption key to load the with-ai skills.";
const UNLOCKED_EN = "Unlocked at runtime.";
const WRONG_KEY_EN = "The decryption key was rejected. Try again.";

interface CreatorStatus {
  unlocked: boolean;
  provider?: string | null;
  skills?: number;
  revision?: number;
  source?: "env" | "ui" | null;
}

interface CapturedLogs {
  consoleMessages: string[];
  pageErrors: string[];
}

function loadRealKey(): string {
  for (const name of [
    "CREATOR__WITH_AI__KEY",
    "ENCRYPTION_KEY",
    "CRYPTO__ENCRYPTION_KEY",
  ]) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  for (const relative of [
    ".with-ai",
    "plugins/creator/.with-ai",
    "plugins/creator/tools/.with-ai",
  ]) {
    const candidate = resolve(process.cwd(), relative);
    if (!existsSync(candidate)) continue;
    const value = readFileSync(candidate, "utf8").trim();
    if (value) return value;
  }
  throw new Error("real-backend e2e: with-ai key not found");
}

const REAL_KEY = loadRealKey();

async function creatorStatus(
  request: APIRequestContext
): Promise<CreatorStatus> {
  const response = await request.get(`${API_BASE}/creator/status`);
  return (await response.json()) as CreatorStatus;
}

function creatorCard(page: Page): Locator {
  return page.locator("article.harness-card--creator");
}

function creatorInput(page: Page): Locator {
  return page.locator("#harness-creator-key");
}

function creatorStatusText(page: Page): Locator {
  return creatorCard(page).locator(".harness-creator__status");
}

function creatorMeta(page: Page): Locator {
  return creatorCard(page).locator(".harness-creator__meta");
}

function creatorError(page: Page): Locator {
  return creatorCard(page).locator("#harness-creator-error");
}

function unlockButton(page: Page): Locator {
  return creatorCard(page).locator('button[type="submit"]');
}

function lockButton(page: Page): Locator {
  return creatorCard(page).locator(".harness-creator__lock");
}

function skillsGrid(page: Page): Locator {
  const header = page.locator("header.harness-plugins-page__header--secondary", {
    has: page.locator("h2", { hasText: /^Skills$/ }),
  });
  return header.locator(
    'xpath=following-sibling::div[contains(@class,"harness-plugins-page__grid")][1]'
  );
}

async function openPlugins(page: Page): Promise<void> {
  await page.goto("/plugins", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-plugins-page__header--secondary", {
    timeout: 30_000,
  });
}

// The SAA-3207 rewrite renders skill names as read-only headings
// (`h3.harness-card__title`) and exposes a stable `data-skill-name` attribute;
// there is no `<input>` on a skill card anymore.
async function skillNames(page: Page): Promise<string[]> {
  const cards = skillsGrid(page).locator(
    "article.harness-card--skill[data-skill-name]",
  );
  const count = await cards.count();
  const names: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const value = (await cards.nth(index).getAttribute("data-skill-name"))?.trim();
    if (value && value.length > 0) names.push(value);
  }
  return names;
}

/** Assert a secret is absent from every client-side persistence/observability surface. */
async function expectNoClientPersistence(
  page: Page,
  secrets: string[],
  logs: CapturedLogs
): Promise<void> {
  const storage = await page.evaluate(() => {
    const dump = (storage: Storage) =>
      Object.keys(storage)
        .map((key) => `${key}=${storage.getItem(key) ?? ""}`)
        .join("\n");
    return {
      local: dump(window.localStorage),
      session: dump(window.sessionStorage),
      cookie: document.cookie,
      href: window.location.href,
    };
  });
  const cookies = await page.context().cookies();
  const cookieJar = cookies
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("\n");
  const consoleText = logs.consoleMessages.join("\n");
  const errorText = logs.pageErrors.join("\n");
  for (const secret of secrets) {
    // Boolean assertions keep the secret out of failure messages.
    expect(storage.local.includes(secret)).toBe(false);
    expect(storage.session.includes(secret)).toBe(false);
    expect(storage.cookie.includes(secret)).toBe(false);
    expect(cookieJar.includes(secret)).toBe(false);
    expect(storage.href.includes(secret)).toBe(false);
    expect(consoleText.includes(secret)).toBe(false);
    expect(errorText.includes(secret)).toBe(false);
  }
}

test.describe("creator with-ai unlock against the real backend", () => {
  test.beforeEach(async ({ page, request }) => {
    await page.addInitScript((base) => {
      (
        globalThis as unknown as Record<string, unknown>
      )["HARNESS_API_BASE_URL"] = base;
    }, API_BASE);

    // Deterministic locked start. Lock also clears the rate-limit window.
    const lock = await request.post(`${API_BASE}/creator/lock`, { data: {} });
    expect(lock.ok()).toBeTruthy();
    expect(await creatorStatus(request)).toMatchObject({
      unlocked: false,
      source: null,
      skills: 0,
    });
  });

  test("unlocks against the real backend and exposes decrypted skills without a restart", async ({
    page,
    request,
  }) => {
    const logs: CapturedLogs = { consoleMessages: [], pageErrors: [] };
    const requestUrls: string[] = [];
    const unlockRequests: Array<{
      url: string;
      method: string;
      postData: string | null;
    }> = [];
    page.on("console", (message) => logs.consoleMessages.push(message.text()));
    page.on("pageerror", (error) => logs.pageErrors.push(error.message));
    page.on("request", (request_) => {
      requestUrls.push(request_.url());
      if (request_.method() === "POST" && request_.url().includes("/creator/unlock")) {
        unlockRequests.push({
          url: request_.url(),
          method: request_.method(),
          postData: request_.postData(),
        });
      }
    });

    await openPlugins(page);
    await expect(creatorCard(page)).toBeVisible();
    await expect(creatorStatusText(page)).toHaveText(LOCKED_EN);

    const lockedNames = await skillNames(page);
    expect(lockedNames).toHaveLength(CREATOR_SKILL_COUNT);
    expect(lockedNames).toContain("creator-mode");
    expect(lockedNames.includes("as-graph")).toBe(false);
    expect(await creatorStatus(request)).toMatchObject({
      unlocked: false,
      source: null,
      skills: 0,
    });

    await page.evaluate(() => {
      (
        globalThis as unknown as Record<string, unknown>
      )["__realBackendNoReload"] = "kept";
    });

    await creatorInput(page).fill(REAL_KEY);
    await unlockButton(page).click();

    await expect(creatorStatusText(page)).toHaveText(UNLOCKED_EN);
    await expect(creatorMeta(page)).toContainText(
      `Unlocked skills: ${DECAF_SKILL_COUNT}`
    );
    await expect(creatorMeta(page)).toContainText("Unlock source: Runtime");
    await expect
      .poll(async () => (await skillNames(page)).length)
      .toBe(TOTAL_SKILL_COUNT);

    const unlockedNames = await skillNames(page);
    for (const sample of DECAF_SKILL_SAMPLES) {
      expect(unlockedNames).toContain(sample);
    }

    // No navigation/reload: SPA state set before unlocking is still present.
    expect(
      await page.evaluate(
        () =>
          (globalThis as unknown as Record<string, unknown>)[
            "__realBackendNoReload"
          ]
      )
    ).toBe("kept");

    // Real backend status reflects a runtime (ui) unlock with 118 real skills.
    expect(await creatorStatus(request)).toMatchObject({
      unlocked: true,
      provider: "harness-creator-decaf",
      skills: DECAF_SKILL_COUNT,
      source: "ui",
    });

    // Field cleared after success.
    await expect(creatorInput(page)).toHaveValue("");

    // The key traveled only in the POST body, never in any URL.
    expect(unlockRequests).toHaveLength(1);
    expect(unlockRequests[0].method).toBe("POST");
    expect(unlockRequests[0].url.includes(REAL_KEY)).toBe(false);
    expect(unlockRequests[0].url.includes("?")).toBe(false);
    expect((unlockRequests[0].postData ?? "").includes(REAL_KEY)).toBe(true);
    const parsedBody = JSON.parse(
      unlockRequests[0].postData ?? "{}"
    ) as Record<string, unknown>;
    expect(Object.keys(parsedBody)).toEqual(["key"]);
    for (const url of requestUrls) {
      expect(url.includes(REAL_KEY)).toBe(false);
    }

    await expectNoClientPersistence(page, [REAL_KEY], logs);
    expect(logs.pageErrors).toEqual([]);
  });

  test("rejects a wrong key against the real backend, stays locked, and clears the field", async ({
    page,
    request,
  }) => {
    const logs: CapturedLogs = { consoleMessages: [], pageErrors: [] };
    page.on("console", (message) => logs.consoleMessages.push(message.text()));
    page.on("pageerror", (error) => logs.pageErrors.push(error.message));

    await openPlugins(page);
    await expect(creatorCard(page)).toBeVisible();
    await expect(creatorStatusText(page)).toHaveText(LOCKED_EN);

    const wrongKey = `with-ai-real-backend-wrong-${Date.now()}`;
    await creatorInput(page).fill(wrongKey);
    await unlockButton(page).click();

    const alert = creatorError(page);
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toHaveText(WRONG_KEY_EN);
    await expect(creatorStatusText(page)).toHaveText(LOCKED_EN);
    await expect(lockButton(page)).toHaveCount(0);
    await expect(creatorInput(page)).toHaveValue("");

    expect(await creatorStatus(request)).toMatchObject({
      unlocked: false,
      source: null,
      skills: 0,
    });
    expect(page.url().includes(wrongKey)).toBe(false);
    await expectNoClientPersistence(page, [wrongKey], logs);
    expect(logs.pageErrors).toEqual([]);
  });

  test("locks against the real backend, removes decrypted skills, and clears the field", async ({
    page,
    request,
  }) => {
    await openPlugins(page);
    await expect(creatorCard(page)).toBeVisible();
    await expect(creatorStatusText(page)).toHaveText(LOCKED_EN);

    await creatorInput(page).fill(REAL_KEY);
    await unlockButton(page).click();
    await expect(creatorStatusText(page)).toHaveText(UNLOCKED_EN);
    await expect
      .poll(async () => (await skillNames(page)).length)
      .toBe(TOTAL_SKILL_COUNT);

    await page.evaluate(() => {
      (
        globalThis as unknown as Record<string, unknown>
      )["__realBackendNoReload"] = "kept";
    });

    await lockButton(page).click();
    await expect(creatorStatusText(page)).toHaveText(LOCKED_EN);
    await expect(lockButton(page)).toHaveCount(0);
    await expect
      .poll(async () => (await skillNames(page)).length)
      .toBe(CREATOR_SKILL_COUNT);

    const namesAfterLock = await skillNames(page);
    expect(namesAfterLock.includes("as-graph")).toBe(false);
    await expect(creatorInput(page)).toHaveValue("");
    expect(
      await page.evaluate(
        () =>
          (globalThis as unknown as Record<string, unknown>)[
            "__realBackendNoReload"
          ]
      )
    ).toBe("kept");

    expect(await creatorStatus(request)).toMatchObject({
      unlocked: false,
      source: null,
      skills: 0,
    });
  });
});
