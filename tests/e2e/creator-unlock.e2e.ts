// Playwright coverage for the SAA-2464 with-ai creator unlock UI.
//
// The `/plugins` page renders a masked password field that submits the with-ai
// decryption key to the runtime `POST /creator/unlock` endpoint, reloads the
// skill catalog, and never stores the key. The deterministic REST fixture lives
// in `harness-api-mock.ts`; the client is served by `harness-fixture-server.mjs`
// through the shared `playwright.i18n.config.ts` runner.
//
// The backend contract (SAA-1741 parity report v2 / SAA-2463) is mocked here:
//   GET  /creator/status -> { unlocked, provider?, skills?, revision?, source? }
//   POST /creator/unlock { key } -> status | 400 { code: "WRONG_KEY" }
//   POST /creator/lock   -> locked status
// Every creator assertion below is therefore mocked-only until SAA-2463 lands.

import { test, expect, type Locator, type Page } from "@playwright/test";
import {
  mockHarnessApi,
  type HarnessApiMockOptions,
  CREATOR_PLUGIN_NAME,
  CREATOR_PLUGINS,
  CREATOR_VALID_KEY,
  CREATOR_LOCKED_SKILLS,
  CREATOR_UNLOCKED_SKILLS,
} from "./harness-api-mock";

const LOCKED_EN = "Locked. Enter the decryption key to load the with-ai skills.";
const UNLOCKED_EN = "Unlocked at runtime.";
const UNAVAILABLE_EN = "The unlock service is not available.";
const WRONG_KEY_EN = "The decryption key was rejected. Try again.";
const LOCKED_PT =
  "Bloqueado. Introduza a chave de desencriptação para carregar as skills with-ai.";
const WRONG_KEY_PT = "A chave de desencriptação foi rejeitada. Tente novamente.";

const WRONG_KEY = "with-ai-definitely-wrong-key";

const LOCKED_SKILL_NAMES = CREATOR_LOCKED_SKILLS.map((skill) => skill.name);
const UNLOCKED_SKILL_NAMES = CREATOR_UNLOCKED_SKILLS.map((skill) => skill.name);

function creatorOptions(overrides: HarnessApiMockOptions = {}): HarnessApiMockOptions {
  return {
    plugins: CREATOR_PLUGINS,
    filesSettings: null,
    workflowSettings: null,
    creatorValidKey: CREATOR_VALID_KEY,
    skills: CREATOR_LOCKED_SKILLS,
    unlockedSkills: CREATOR_UNLOCKED_SKILLS,
    ...overrides,
  };
}

function creatorCard(page: Page): Locator {
  return page.locator("article.harness-card--creator");
}

function creatorInput(page: Page): Locator {
  return page.locator("#harness-creator-key");
}

function creatorStatus(page: Page): Locator {
  return creatorCard(page).locator(".harness-creator__status");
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

function pluginGrid(page: Page): Locator {
  return page.locator(".harness-plugins-page__grid").first();
}

function skillsGrid(page: Page): Locator {
  const header = page.locator("header.harness-plugins-page__header--secondary", {
    has: page.locator("h2", { hasText: /^Skills$/ }),
  });
  return header.locator(
    'xpath=following-sibling::div[contains(@class,"harness-plugins-page__grid")][1]',
  );
}

async function openPlugins(page: Page): Promise<void> {
  await page.goto("/plugins", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-plugins-page__header--secondary", {
    timeout: 30_000,
  });
}

// The SAA-3207 rewrite renders skill/plugin names as read-only headings
// (`h3.harness-card__title`) and exposes stable `data-skill-name` /
// `data-plugin-name` attributes; there is no `<input>` on a card anymore.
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

async function pluginCardIndex(page: Page, name: string): Promise<number> {
  const cards = pluginGrid(page).locator("article.harness-card--plugin");
  const count = await cards.count();
  for (let index = 0; index < count; index += 1) {
    if ((await cards.nth(index).getAttribute("data-plugin-name")) === name) {
      return index;
    }
  }
  return -1;
}

async function pluginCard(page: Page, name: string): Promise<Locator> {
  await expect.poll(() => pluginCardIndex(page, name)).toBeGreaterThanOrEqual(0);
  const index = await pluginCardIndex(page, name);
  return pluginGrid(page).locator("article.harness-card--plugin").nth(index);
}

test.describe("creator with-ai unlock", () => {
  test("renders a masked password field for the installed creator plugin", async ({
    page,
  }) => {
    await mockHarnessApi(page, creatorOptions());
    await openPlugins(page);

    const card = creatorCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator("h3")).toHaveText("With-AI skills");
    await expect(creatorStatus(page)).toHaveText(LOCKED_EN);

    const input = creatorInput(page);
    await expect(input).toHaveAttribute("type", "password");
    await expect(input).toHaveAttribute("autocomplete", "off");

    // The mocked name must be the real package name, and another plugin is
    // installed alongside it.
    await expect(await pluginCard(page, CREATOR_PLUGIN_NAME)).toBeVisible();
    await expect(await pluginCard(page, "files")).toBeVisible();
    await expect(pluginGrid(page).locator("article.harness-card")).toHaveCount(2);
  });

  test("submits the key in the JSON body only and reloads the skill catalog", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page, creatorOptions());
    await openPlugins(page);

    await expect(creatorCard(page)).toBeVisible();
    await expect(creatorStatus(page)).toHaveText(LOCKED_EN);
    await expect.poll(() => skillNames(page)).toEqual(LOCKED_SKILL_NAMES);

    const networkUrls: string[] = [];
    page.on("request", (request) => networkUrls.push(request.url()));

    const skillsBefore = api.skillsRequests().length;
    await creatorInput(page).fill(CREATOR_VALID_KEY);
    await unlockButton(page).click();

    await expect(creatorStatus(page)).toHaveText(UNLOCKED_EN);
    await expect(lockButton(page)).toBeVisible();
    await expect.poll(() => skillNames(page)).toEqual(UNLOCKED_SKILL_NAMES);
    expect(api.skillsRequests().length).toBeGreaterThan(skillsBefore);

    const unlocks = api.creatorUnlockCalls();
    expect(unlocks).toHaveLength(1);
    expect(unlocks[0].method).toBe("POST");
    expect(unlocks[0].body).toEqual({ key: CREATOR_VALID_KEY });
    expect(Object.keys(unlocks[0].body as Record<string, unknown>)).toEqual(["key"]);
    expect(unlocks[0].url.search).toBe("");
    expect(unlocks[0].url.href).not.toContain(CREATOR_VALID_KEY);
    for (const url of networkUrls) {
      expect(url).not.toContain(CREATOR_VALID_KEY);
    }

    await expect(creatorInput(page)).toHaveValue("");
  });

  test("rejects a wrong key with a localized alert and stays locked", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page, creatorOptions());
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await openPlugins(page);
    await expect(creatorCard(page)).toBeVisible();

    await creatorInput(page).fill(WRONG_KEY);
    await unlockButton(page).click();

    const alert = creatorError(page);
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toHaveText(WRONG_KEY_EN);
    await expect(creatorStatus(page)).toHaveText(LOCKED_EN);
    await expect(lockButton(page)).toHaveCount(0);
    await expect(creatorInput(page)).toHaveValue("");

    expect(api.creatorUnlockCalls()).toHaveLength(1);
    expect(api.creatorUnlockCalls()[0].body).toEqual({ key: WRONG_KEY });
    expect(api.creatorLockCalls()).toHaveLength(0);
    expect(pageErrors).toEqual([]);
  });

  test("never persists the submitted key client-side", async ({ page, context }) => {
    const api = await mockHarnessApi(page, creatorOptions());
    const consoleMessages: string[] = [];
    const pageErrors: string[] = [];
    const requestUrls: string[] = [];
    page.on("console", (message) => consoleMessages.push(message.text()));
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("request", (request) => requestUrls.push(request.url()));

    await openPlugins(page);
    await expect(creatorCard(page)).toBeVisible();

    // Exercise both the rejected and the accepted path. Wait for the settled
    // state after each submit: the component clears the field in its `finally`,
    // so filling the next key before the wrong-key response lands would race
    // that clear and leave Unlock disabled.
    await creatorInput(page).fill(WRONG_KEY);
    await unlockButton(page).click();
    await expect(creatorError(page)).toBeVisible();
    await expect(creatorError(page)).toHaveText(WRONG_KEY_EN);
    await expect(creatorInput(page)).toHaveValue("");

    // The password must never reach the address bar. A native form submit
    // appends the named password field to the query string.
    expect(page.url(), "submitted key leaked into the page URL").not.toContain(
      WRONG_KEY,
    );

    await creatorInput(page).fill(CREATOR_VALID_KEY);
    await unlockButton(page).click();
    await expect(creatorStatus(page)).toHaveText(UNLOCKED_EN);
    expect(page.url(), "submitted key leaked into the page URL").not.toContain(
      CREATOR_VALID_KEY,
    );

    expect(api.creatorUnlockCalls()).toHaveLength(2);
    expect(api.creatorUnlockCalls().map((call) => call.body)).toEqual([
      { key: WRONG_KEY },
      { key: CREATOR_VALID_KEY },
    ]);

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
    const cookies = await context.cookies();
    const cookieJar = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("\n");
    const consoleText = consoleMessages.join("\n");
    const pageErrorText = pageErrors.join("\n");
    const requestText = requestUrls.join("\n");
    const recordedText = api.requests.map((url) => url.href).join("\n");

    for (const secret of [WRONG_KEY, CREATOR_VALID_KEY]) {
      expect(storage.local).not.toContain(secret);
      expect(storage.session).not.toContain(secret);
      expect(storage.cookie).not.toContain(secret);
      expect(cookieJar).not.toContain(secret);
      expect(storage.href).not.toContain(secret);
      expect(consoleText).not.toContain(secret);
      expect(pageErrorText).not.toContain(secret);
      expect(requestText).not.toContain(secret);
      expect(recordedText).not.toContain(secret);
    }

    // A key may only travel in the unlock JSON body, never in a URL or another
    // request body.
    for (const call of api.calls) {
      const serializedBody = JSON.stringify(call.body ?? null);
      for (const secret of [WRONG_KEY, CREATOR_VALID_KEY]) {
        if (serializedBody.includes(secret)) {
          expect(call.method).toBe("POST");
          expect(call.url.pathname.endsWith("/creator/unlock")).toBe(true);
        }
      }
    }
  });

  test("locks again on demand and reloads the skill catalog", async ({ page }) => {
    const api = await mockHarnessApi(page, creatorOptions());
    await openPlugins(page);

    await expect(creatorCard(page)).toBeVisible();
    await creatorInput(page).fill(CREATOR_VALID_KEY);
    await unlockButton(page).click();
    await expect(creatorStatus(page)).toHaveText(UNLOCKED_EN);
    await expect.poll(() => skillNames(page)).toEqual(UNLOCKED_SKILL_NAMES);

    const skillsBefore = api.skillsRequests().length;
    await lockButton(page).click();

    await expect(creatorStatus(page)).toHaveText(LOCKED_EN);
    await expect(lockButton(page)).toHaveCount(0);
    await expect.poll(() => skillNames(page)).toEqual(LOCKED_SKILL_NAMES);
    expect(api.creatorLockCalls()).toHaveLength(1);
    expect(api.skillsRequests().length).toBeGreaterThan(skillsBefore);
    await expect(creatorInput(page)).toHaveValue("");
  });

  test("disabling the creator plugin clears the field/state and locks the catalog", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page, creatorOptions());
    await openPlugins(page);

    await expect(creatorCard(page)).toBeVisible();
    await creatorInput(page).fill(CREATOR_VALID_KEY);
    await unlockButton(page).click();
    await expect(creatorStatus(page)).toHaveText(UNLOCKED_EN);

    const card = await pluginCard(page, CREATOR_PLUGIN_NAME);
    const creatorSwitch = card.locator("button.harness-card__switch");
    await expect(creatorSwitch).toHaveAttribute("aria-checked", "true");
    await creatorSwitch.click();

    await expect.poll(() => api.creatorLockCalls().length).toBe(1);
    await expect(creatorStatus(page)).toHaveText(LOCKED_EN);
    await expect(creatorInput(page)).toHaveValue("");
    const disabled = await pluginCard(page, CREATOR_PLUGIN_NAME);
    const disabledSwitch = disabled.locator("button.harness-card__switch");
    await expect(disabledSwitch).toHaveAttribute("aria-checked", "false");
    await expect(disabledSwitch.locator(".harness-card__switch-label")).toHaveText(
      "Disabled",
    );
  });

  test("omits the creator card when the plugin is not installed", async ({ page }) => {
    await mockHarnessApi(page, {
      plugins: [
        {
          name: "files",
          version: "0.1.0",
          directory: "/plugins/files",
          bundles: ["base"],
          enabled: true,
        },
      ],
      filesSettings: null,
      workflowSettings: null,
      skills: CREATOR_LOCKED_SKILLS,
      creatorStatus: null,
    });
    await openPlugins(page);

    await expect(pluginGrid(page).locator("article.harness-card")).toHaveCount(1);
    await expect(creatorCard(page)).toHaveCount(0);
  });

  test("shows the unavailable state when /creator/status responds 404", async ({
    page,
  }) => {
    const api = await mockHarnessApi(page, creatorOptions({ creatorStatus: null }));
    await openPlugins(page);

    await expect(creatorCard(page)).toBeVisible();
    await expect(creatorStatus(page)).toHaveText(UNAVAILABLE_EN);
    await expect(unlockButton(page)).toBeDisabled();
    expect(
      api.creatorCalls().some((call) => call.url.pathname.endsWith("/creator/status")),
    ).toBe(true);
  });

  test("renders the creator copy in English and Portuguese", async ({ page }) => {
    await mockHarnessApi(page, creatorOptions());
    await openPlugins(page);

    const card = creatorCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator("h3")).toHaveText("With-AI skills");
    await expect(creatorStatus(page)).toHaveText(LOCKED_EN);
    await expect(card.locator(".harness-creator__label")).toHaveText("Decryption key");
    await expect(card.locator(".harness-creator__meta")).toContainText("Unlocked skills");
    await expect(card.locator(".harness-creator__meta")).toContainText(
      "Skill catalog revision",
    );
    await expect(card.locator(".harness-creator__meta")).toContainText("Unlock source");
    await expect(unlockButton(page)).toHaveText("Unlock");

    await creatorInput(page).fill(WRONG_KEY);
    await unlockButton(page).click();
    await expect(creatorError(page)).toHaveText(WRONG_KEY_EN);

    await page.locator("#harness-language-toggle").click();
    await expect(page.locator("#harness-language-toggle")).toContainText("English");

    await expect(card.locator("h3")).toHaveText("Skills with-ai");
    await expect(creatorStatus(page)).toHaveText(LOCKED_PT);
    await expect(card.locator(".harness-creator__label")).toHaveText(
      "Chave de desencriptação",
    );
    await expect(card.locator(".harness-creator__meta")).toContainText(
      "Skills desbloqueadas",
    );
    await expect(card.locator(".harness-creator__meta")).toContainText(
      "Revisão do catálogo de skills",
    );
    await expect(card.locator(".harness-creator__meta")).toContainText(
      "Origem do desbloqueio",
    );
    await expect(unlockButton(page)).toHaveText("Desbloquear");

    await creatorInput(page).fill(WRONG_KEY);
    await unlockButton(page).click();
    await expect(creatorError(page)).toHaveText(WRONG_KEY_PT);
  });
});
