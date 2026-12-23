// Phase 6.9 (UI-09) settings + plugin-manager verification (SAA-2785).
//
// Drives the real built Angular client through a hermetic `page.route` fixture
// mounted under the `/harness-api` path prefix. Covers:
//  - the settings round-trip (GET -> model/select changes -> PUT body -> reload)
//  - secrets never echoing to the DOM (sentinel values + rendered mask)
//  - the plugin-manager ready/error/retry/empty states and enable/disable
//    toggles with `aria-busy`
//  - no horizontal overflow at a 390x844 viewport for both routes
//
// The static client is served by `harness-fixture-server.mjs` through
// `playwright.settings-plugins.config.ts`; every API request is intercepted.

import { test, expect, type Page, type Route } from "@playwright/test";

const PORT =
  process.env["HARNESS_FIXTURE_PORT"] ??
  process.env["HARNESS_SETTINGS_PLUGINS_PORT"] ??
  "4299";
const ORIGIN = `http://127.0.0.1:${PORT}`;
const API_PREFIX = "/harness-api";
const API_BASE = `${ORIGIN}${API_PREFIX}`;

interface PluginRow {
  name: string;
  version: string;
  directory: string;
  bundles: string[];
  enabled: boolean;
  error?: string;
}

interface SkillRow {
  name: string;
  description: string;
  source: string;
  path?: string;
}

interface MockOptions {
  settingsValues?: Record<string, unknown>;
  plugins?: PluginRow[];
  skills?: SkillRow[];
  filesSettings?: Record<string, unknown> | null;
  workflowSettings?: Record<string, unknown> | null;
  toggleDelayMs?: number;
  pluginsFailing?: boolean;
  llmProviders?: Array<Record<string, unknown>>;
  /** Open-kind `settingsSection` contributions served in the catalog byKind map. */
  settingsSections?: Array<Record<string, unknown>>;
  /** `GET /providers/default` response; omitted/null answers `null`. */
  providerDefault?: { provider: string; model: string } | null;
  /** `GET /providers` custom provider records (providers plugin). */
  customProviders?: Array<Record<string, unknown>>;
}

interface RecordedCall {
  method: string;
  path: string;
  body: unknown;
}

interface HarnessMock {
  calls: RecordedCall[];
  currentSettings(): { id: string; values: Record<string, unknown>; updatedAt: string };
  setPluginsFailing(failing: boolean): void;
}

const DEFAULT_SETTINGS: Record<string, unknown> = {
  model: "deepseek-chat",
  guard: "ask",
  theme: "system",
  language: "en",
  selfUpdate: true,
};

const DEFAULT_PLUGINS: PluginRow[] = [
  {
    name: "files",
    version: "0.1.0",
    directory: "/plugins/files",
    bundles: ["base", "web-app"],
    enabled: true,
  },
  {
    name: "workflow",
    version: "0.2.0",
    directory: "/plugins/workflow",
    bundles: ["base"],
    enabled: false,
  },
  {
    name: "broken-plugin",
    version: "0.3.0",
    directory: "/plugins/broken",
    bundles: ["base"],
    enabled: true,
    error: "Failed to load bundle",
  },
];

const DEFAULT_SKILLS: SkillRow[] = [
  {
    name: "changelog",
    description: "Keep release notes and changelog entries aligned with merged work.",
    source: "project",
    path: ".harness/skills/changelog/SKILL.md",
  },
  {
    name: "harness-release",
    description: "Walk the harness release checklist end to end.",
    source: "builtin",
  },
  {
    name: "creator-ui-contrib",
    description: "Author @panel and @page contributions the decaf way.",
    source: "creator",
    path: "with-ai://skills/harness-ui-contrib/SKILL.md",
  },
];

const DEFAULT_FILES_SETTINGS = {
  enabled: true,
  ignoreFiles: [
    "Thumbs.db",
    { kind: "regex", pattern: "^test-", caseSensitive: false },
  ],
  ignoreFilesConfigured: true,
  workspaceIgnoreFiles: [{ workspace: "/workspace", ignoreFiles: ["tmp"] }],
  ignorePastedMentions: true,
};

const DEFAULT_WORKFLOW_SETTINGS = {
  potetoDefault: true,
  budget: "500k",
  updatedAt: 1_730_000_000_000,
};

// Pre-existing baseline defect, REPRODUCED on base commit 41aa606 via the
// dedicated `plugin-config-cards.e2e.ts` suite and therefore unrelated to the
// SAA-3207 plugin-card changes: the plugin-configuration cards rendered below
// the plugin grid (FilesSettings/WorkflowPreferences) throw inside
// `ngx-decaf-model-renderer` ("Cannot read properties of undefined reading
// 'toLowerCase'"). Those messages are surfaced by the app logger as console
// errors. This suite verifies the plugin-card switch, so it ignores ONLY those
// two known model-renderer messages and still fails on every other
// console/page error.
const BASELINE_MODEL_RENDER_ERRORS = [
  "Failed to render Model FilesSettings",
  "Failed to render Model WorkflowPreferences",
];

function isBaselineModelRenderError(text: string): boolean {
  return BASELINE_MODEL_RENDER_ERRORS.some((known) => text.includes(known));
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Install the deterministic harness API fixture for one page.
 *
 * Call before `page.goto`. It injects `HARNESS_API_BASE_URL` for the path
 * prefix so both the REST client and the contribution-registry fetches resolve
 * to the intercepted origin.
 */
async function installHarnessMock(
  page: Page,
  options: MockOptions = {},
): Promise<HarnessMock> {
  const calls: RecordedCall[] = [];
  let settings = {
    id: "harness-settings",
    values: { ...(options.settingsValues ?? DEFAULT_SETTINGS) },
    updatedAt: new Date().toISOString(),
  };
  const plugins: PluginRow[] = (options.plugins ?? DEFAULT_PLUGINS).map(
    (plugin) => ({ ...plugin, bundles: [...plugin.bundles] }),
  );
  const skills = options.skills ?? DEFAULT_SKILLS;
  let pluginsFailing = options.pluginsFailing === true;

  await page.addInitScript((base) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, API_BASE);

  // Keep the run hermetic and quiet: the built index preloads a Google font.
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );
  await page.route("https://fonts.gstatic.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "font/woff2", body: "" }),
  );

  await page.route(`**${API_PREFIX}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(API_PREFIX.length);
    const method = request.method();

    let body: unknown;
    if (method !== "GET" && method !== "HEAD") {
      try {
        body = request.postDataJSON();
      } catch {
        body = request.postData();
      }
    }
    calls.push({ method, path, body });

    if (path === "/settings") {
      if (method === "PUT") {
        const incoming =
          body && typeof body === "object"
            ? ((body as Record<string, unknown>)["values"] as Record<string, unknown> | undefined)
            : undefined;
        settings = {
          ...settings,
          values: { ...settings.values, ...(incoming ?? {}) },
          updatedAt: new Date().toISOString(),
        };
      }
      return json(route, 200, settings);
    }

    if (path === "/plugins" && method === "GET") {
      if (pluginsFailing) {
        return json(route, 500, { message: "plugin catalog unavailable" });
      }
      return json(route, 200, plugins);
    }

    const toggle = /^\/plugins\/([^/]+)\/(enable|disable)$/.exec(path);
    if (toggle && method === "POST") {
      if (options.toggleDelayMs) await delay(options.toggleDelayMs);
      const name = decodeURIComponent(toggle[1]);
      const enabled = toggle[2] === "enable";
      const plugin = plugins.find((entry) => entry.name === name);
      if (plugin) plugin.enabled = enabled;
      return json(route, 200, plugin ?? {});
    }

    if (path === "/plugins/ui-contributions") {
      return json(route, 200, {
        catalogRevision: 0,
        panels: [],
        pages: [],
        flow: [],
        theme: [],
        locales: [],
        llmProviders: options.llmProviders ?? [],
        byKind: { settingsSection: options.settingsSections ?? [] },
      });
    }

    if (path === "/providers/default" && method === "GET") {
      return json(route, 200, options.providerDefault ?? null);
    }

    if (path === "/providers" && method === "GET") {
      return json(route, 200, options.customProviders ?? []);
    }

    if (path === "/skills" && method === "GET") {
      return json(route, 200, skills);
    }

    if (path === "/files/settings" && method === "GET") {
      return options.filesSettings === null
        ? json(route, 404, { message: "Files plugin is not mounted" })
        : json(route, 200, options.filesSettings ?? DEFAULT_FILES_SETTINGS);
    }

    if (path === "/workflow/settings" && method === "GET") {
      return options.workflowSettings === null
        ? json(route, 404, { message: "Workflow plugin is not mounted" })
        : json(route, 200, options.workflowSettings ?? DEFAULT_WORKFLOW_SETTINGS);
    }

    if (path === "/creator/status" && method === "GET") {
      return json(route, 404, { message: "Creator unlock service is not mounted" });
    }

    if (path === "/sessions" && method === "GET") return json(route, 200, []);
    if (path === "/sessions" && method === "POST") {
      return json(route, 201, {
        sessionId: "settings-plugins-fixture",
        title: "Fixture conversation",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        model: "deepseek-chat",
        status: "idle",
      });
    }
    if (path.startsWith("/sessions/")) return json(route, 200, {});

    if (path === "/sse/catalog/stream" || path === "/events/stream") {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: "",
      });
    }

    return json(route, 200, {});
  });

  return {
    calls,
    currentSettings: () => settings,
    setPluginsFailing: (failing: boolean) => {
      pluginsFailing = failing;
    },
  };
}

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  return errors;
}

test.describe("settings round-trip", () => {
  test("saves the selected model, guard, theme, language and self-update and re-renders them", async ({
    page,
  }) => {
    const mock = await installHarnessMock(page, { settingsValues: DEFAULT_SETTINGS });
    const consoleErrors = collectConsoleErrors(page);

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", { timeout: 30_000 });

    await expect(page.locator(".harness-settings-page__current-value")).toHaveText(
      "deepseek-chat",
    );

    // Choose a different model through the model selector.
    await page.locator("ngx-decaf-harness-chat-model-selector ngx-decaf-button[data-action='trigger'] button").first().click();
    const reasoner = page.locator(
      'button[data-model-id="deepseek-reasoner"]',
    );
    await expect(reasoner).toBeVisible();
    await reasoner.click();
    await expect(page.locator(".harness-settings-page__current-value")).toHaveText(
      "deepseek-reasoner",
    );

    await page.selectOption("#harness-settings-guard", "never");
    await page.selectOption("#harness-settings-theme", "dark");
    await page.selectOption("#harness-settings-language", "pt");
    const selfUpdate = page.locator("#harness-settings-self-update");
    if (await selfUpdate.isChecked()) await selfUpdate.uncheck();

    await page.locator(".harness-settings-page__save").click();

    // save() settles only after the POST-save reload, so waiting for the saved
    // state guarantees the follow-up GET has been recorded.
    await expect(page.locator(".harness-settings-page__save-state")).toContainText(
      /guardadas|saved/i,
      { timeout: 15_000 },
    );

    const putIndex = mock.calls.findIndex(
      (call) => call.method === "PUT" && call.path === "/settings",
    );
    expect(putIndex).toBeGreaterThanOrEqual(0);
    expect(mock.calls[putIndex].body).toEqual({
      values: {
        model: "deepseek-reasoner",
        provider: "deepseek",
        guard: "never",
        theme: "dark",
        language: "pt",
        selfUpdate: false,
      },
    });

    // The save() path must re-read the document, not just trust the PUT echo.
    expect(
      mock.calls
        .slice(putIndex + 1)
        .some((call) => call.method === "GET" && call.path === "/settings"),
    ).toBe(true);

    // The selected model and saved state re-render from the reloaded document.
    await expect(page.locator(".harness-settings-page__current-value")).toHaveText(
      "deepseek-reasoner",
    );
    await expect(page.locator("#harness-settings-guard")).toHaveValue("never");
    await expect(page.locator("#harness-settings-theme")).toHaveValue("dark");
    await expect(page.locator("#harness-settings-language")).toHaveValue("pt");
    await expect(selfUpdate).not.toBeChecked();

    expect(consoleErrors).toEqual([]);
  });

  test("includes providers contributed by the plugin catalog and saves their models", async ({
    page,
  }) => {
    const mock = await installHarnessMock(page, {
      settingsValues: DEFAULT_SETTINGS,
      llmProviders: [
        {
          id: "openai",
          label: "OpenAI",
          models: ["gpt-4o", "gpt-4o-mini"],
          defaultModel: "gpt-4o",
          order: 10,
          baseUrl: "https://api.openai.com/v1",
        },
      ],
    });

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", { timeout: 30_000 });

    // The catalog arrives asynchronously after bootstrap; once applied the
    // selector must offer the contributed model alongside the DeepSeek fallback.
    await page.locator("ngx-decaf-harness-chat-model-selector ngx-decaf-button[data-action='trigger'] button").first().click();
    const contributed = page.locator(
      'button[data-model-id="gpt-4o"]',
    );
    await expect(contributed).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('button[data-model-id="deepseek-chat"]'))
      .toBeVisible();
    await contributed.click();

    await expect(page.locator(".harness-settings-page__current-value")).toHaveText(
      "gpt-4o",
    );

    await page.locator(".harness-settings-page__save").click();
    await expect(page.locator(".harness-settings-page__save-state")).toContainText(
      /guardadas|saved/i,
      { timeout: 15_000 },
    );

    const put = mock.calls.find(
      (call) => call.method === "PUT" && call.path === "/settings",
    );
    expect(put).toBeTruthy();
    expect((put?.body as { values: Record<string, unknown> }).values).toMatchObject({
      model: "gpt-4o",
      provider: "openai",
    });
  });
});

test.describe("settings default provider parity (SAA-4566 N1)", () => {
  const PROVIDERS_PLUGIN: PluginRow = {
    name: "@decaf-ts/harness-providers",
    version: "0.1.0",
    directory: "/plugins/providers",
    bundles: ["base", "web-app"],
    enabled: true,
  };
  const pluginsWithProviders = [...DEFAULT_PLUGINS, PROVIDERS_PLUGIN];
  const PREFERENCE_ONLY_SETTINGS = {
    guard: "ask",
    theme: "system",
    language: "en",
    selfUpdate: true,
  };
  const noModelOrProvider = () => ({ ...PREFERENCE_ONLY_SETTINGS });

  test("uses GET /providers/default when settings omit model and provider", async ({
    page,
  }) => {
    const mock = await installHarnessMock(page, {
      settingsValues: noModelOrProvider(),
      plugins: pluginsWithProviders,
      llmProviders: [
        {
          id: "custom",
          label: "custom",
          models: ["custom-default"],
          defaultModel: "custom-default",
          order: 1,
        },
      ],
      providerDefault: { provider: "custom", model: "custom-default" },
    });

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", { timeout: 30_000 });

    const root = page.locator('[data-testid="settings-page"]');
    await expect(root.locator(".harness-settings-page__current-value")).toHaveText(
      "custom-default",
    );
    const details = root.locator(".harness-settings-page__details");
    await expect(details).toContainText("custom");
    await expect(details).toContainText("custom-default");
    expect(
      mock.calls.some(
        (call) => call.method === "GET" && call.path === "/providers/default",
      ),
    ).toBe(true);
  });

  test("falls back to the first enabled custom provider when no persisted default exists", async ({
    page,
  }) => {
    const mock = await installHarnessMock(page, {
      settingsValues: noModelOrProvider(),
      plugins: pluginsWithProviders,
      llmProviders: [
        {
          id: "custom",
          label: "custom",
          models: ["custom-first", "custom-second"],
          defaultModel: "custom-first",
          order: 1,
        },
      ],
      providerDefault: null,
      customProviders: [
        {
          id: "disabled-first",
          label: "disabled",
          models: ["disabled-model"],
          defaultModel: "disabled-model",
          enabled: false,
        },
        {
          id: "custom",
          label: "custom",
          models: ["custom-first", "custom-second"],
          defaultModel: "custom-first",
          enabled: true,
        },
      ],
    });

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", { timeout: 30_000 });

    const root = page.locator('[data-testid="settings-page"]');
    await expect(root.locator(".harness-settings-page__current-value")).toHaveText(
      "custom-first",
    );
    const details = root.locator(".harness-settings-page__details");
    await expect(details).toContainText("custom");
    await expect(details).toContainText("custom-first");
    expect(await root.innerText()).not.toContain("disabled-model");

    expect(
      mock.calls.some((call) => call.method === "GET" && call.path === "/providers"),
    ).toBe(true);

    await page.locator(".harness-settings-page__save").click();
    await expect(page.locator(".harness-settings-page__save-state")).toContainText(
      /guardadas|saved/i,
      { timeout: 15_000 },
    );
    const put = mock.calls.find(
      (call) => call.method === "PUT" && call.path === "/settings",
    );
    expect(put).toBeTruthy();
    expect((put?.body as { values: Record<string, unknown> }).values).toMatchObject({
      model: "custom-first",
      provider: "custom",
    });
  });

  test("keeps explicit saved model and provider ahead of the persisted default", async ({
    page,
  }) => {
    await installHarnessMock(page, {
      settingsValues: {
        ...PREFERENCE_ONLY_SETTINGS,
        model: "saved-model",
        provider: "saved-provider",
      },
      plugins: pluginsWithProviders,
      llmProviders: [
        {
          id: "saved-provider",
          label: "saved-provider",
          models: ["saved-model"],
          defaultModel: "saved-model",
          order: 1,
        },
        {
          id: "custom",
          label: "custom",
          models: ["custom-default"],
          defaultModel: "custom-default",
          order: 2,
        },
      ],
      providerDefault: { provider: "custom", model: "custom-default" },
    });

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", { timeout: 30_000 });

    const root = page.locator('[data-testid="settings-page"]');
    await expect(root.locator(".harness-settings-page__current-value")).toHaveText(
      "saved-model",
    );
    const details = root.locator(".harness-settings-page__details");
    await expect(details).toContainText("saved-provider");
    await expect(details).toContainText("saved-model");
    await expect(details).not.toContainText("custom-default");
  });
});

test.describe("settings secrets", () => {
  test("never echoes sentinel secret values and renders the hidden mask", async ({
    page,
  }) => {
    const sentinels = [
      "sk-test-secret-123",
      "tok-test-secret-456",
      "pw-test-secret-789",
    ];
    await installHarnessMock(page, {
      settingsValues: {
        model: "deepseek-chat",
        guard: "ask",
        theme: "system",
        language: "en",
        selfUpdate: true,
        apiKey: sentinels[0],
        llm: { provider: "openai", apiKey: sentinels[0] },
        token: sentinels[1],
        nested: { password: sentinels[2] },
      },
    });

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", { timeout: 30_000 });

    await expect(page.locator("#harness-settings-secrets")).toBeVisible();

    const innerText = await page.evaluate(() => document.body.innerText);
    const textContent = await page.evaluate(() => document.body.textContent ?? "");
    for (const sentinel of sentinels) {
      expect(innerText).not.toContain(sentinel);
      expect(textContent).not.toContain(sentinel);
    }

    const masks = page.locator(".harness-settings-page__secret-mask[data-secret]");
    expect(await masks.count()).toBeGreaterThan(0);
    await expect(masks.first()).toContainText("••••••••");
    await expect(masks.first()).toContainText("Hidden");

    // The Secrets section shows the dotted key paths, never the values.
    // `#harness-settings-secrets` is the heading id used by aria-labelledby;
    // the containing section is the actual secrets surface.
    const secretsSection = page.locator(
      'section[aria-labelledby="harness-settings-secrets"]',
    );
    await expect(secretsSection).toContainText("apiKey");
    await expect(secretsSection).toContainText("token");
    await expect(secretsSection).toContainText("nested.password");
  });
});

test.describe("plugin-manager states", () => {
  test("renders each plugin's name, version and switch state, then toggles and persists across reload", async ({
    page,
  }) => {
    const mock = await installHarnessMock(page, {
      toggleDelayMs: 1_500,
    });
    const consoleErrors = collectConsoleErrors(page);

    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-plugins-page__summary", { timeout: 30_000 });

    await expect(page.locator(".harness-plugins-page__count--active")).toContainText("1");
    await expect(page.locator(".harness-plugins-page__count--inactive")).toContainText("1");
    await expect(page.locator(".harness-plugins-page__count--error")).toContainText("1");

    const cards = page.locator("article.harness-card--plugin[data-plugin-state]");
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toHaveAttribute("data-plugin-state", "active");
    await expect(cards.nth(1)).toHaveAttribute("data-plugin-state", "inactive");
    await expect(cards.nth(2)).toHaveAttribute("data-plugin-state", "error");

    // Every card renders its name and version as visible read-only text, and
    // surfaces its enabled state through an explicit role="switch".
    const expectedPlugins = [
      { name: "files", version: "0.1.0", state: "active", enabled: true },
      { name: "workflow", version: "0.2.0", state: "inactive", enabled: false },
      { name: "broken-plugin", version: "0.3.0", state: "error", enabled: true },
    ];
    for (const plugin of expectedPlugins) {
      const card = page.locator(
        `article.harness-card--plugin[data-plugin-name="${plugin.name}"]`,
      );
      await expect(card).toHaveAttribute("data-plugin-state", plugin.state);
      await expect(card.locator("h3.harness-card__title")).toHaveText(plugin.name);
      await expect(
        card.locator(".harness-card__subtitle .harness-card__meta-value"),
      ).toHaveText(plugin.version);
      const toggle = card.locator("button.harness-card__switch");
      await expect(toggle).toHaveAttribute("role", "switch");
      await expect(toggle).toHaveAttribute(
        "aria-checked",
        plugin.enabled ? "true" : "false",
      );
      await expect(toggle.locator(".harness-card__switch-label")).toHaveText(
        plugin.enabled ? "Enabled" : "Disabled",
      );
    }

    // The disabled workflow card reports its state explicitly.
    const disabledSwitch = page.locator(
      'article.harness-card--plugin[data-plugin-name="workflow"] .harness-card__switch',
    );
    await expect(disabledSwitch).toHaveAttribute("aria-checked", "false");
    await expect(disabledSwitch.locator(".harness-card__switch-label")).toHaveText(
      "Disabled",
    );

    // The error card exposes its error banner and error state.
    const errorCard = page.locator(
      'article.harness-card--plugin[data-plugin-name="broken-plugin"]',
    );
    await expect(errorCard).toHaveClass(/harness-card--error/);
    await expect(errorCard.locator(".harness-card__state--error")).toBeVisible();
    await expect(errorCard.locator(".harness-card__error")).toContainText(
      "Failed to load bundle",
    );

    // The old model renderer leaked an `#*-id` / "Package" field into the card;
    // the read-only markup must not.
    await expect(cards.locator("input")).toHaveCount(0);
    await expect(cards.locator('[id$="-id"]')).toHaveCount(0);
    for (const text of await cards.allInnerTexts()) {
      expect(text).not.toContain("Package");
    }

    // Enable the inactive workflow plugin; observe aria-busy while in flight.
    await disabledSwitch.click();
    await page.waitForFunction(
      () =>
        document
          .querySelector(
            'article.harness-card[data-plugin-name="workflow"] .harness-card__switch',
          )
          ?.getAttribute("aria-busy") === "true",
      undefined,
      { timeout: 5_000 },
    );

    await expect(page.locator(".harness-plugins-page__count--active")).toContainText(
      "2",
      { timeout: 20_000 },
    );
    await expect(
      page.locator('article.harness-card[data-plugin-state="inactive"]'),
    ).toHaveCount(0);
    await expect(page.locator(".harness-plugins-page__live")).toContainText(/updated/i);

    const workflowSwitch = page.locator(
      'article.harness-card--plugin[data-plugin-name="workflow"] .harness-card__switch',
    );
    await expect(workflowSwitch).toHaveAttribute("aria-checked", "true");
    await expect(workflowSwitch.locator(".harness-card__switch-label")).toHaveText(
      "Enabled",
    );

    const enableCall = mock.calls.find(
      (call) => call.method === "POST" && call.path === "/plugins/workflow/enable",
    );
    expect(enableCall).toBeTruthy();

    // The hermetic mock keeps the plugin state in memory across reloads, so an
    // enable must survive a full page reload. Real backend persistence is
    // covered by SAA-3206's integration tests.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-plugins-page__summary", { timeout: 30_000 });
    const reloadedWorkflowSwitch = page.locator(
      'article.harness-card--plugin[data-plugin-name="workflow"] .harness-card__switch',
    );
    await expect(reloadedWorkflowSwitch).toHaveAttribute("aria-checked", "true");
    await expect(
      reloadedWorkflowSwitch.locator(".harness-card__switch-label"),
    ).toHaveText("Enabled");

    // Disable the now-active files plugin.
    const filesSwitch = page.locator(
      'article.harness-card--plugin[data-plugin-name="files"] .harness-card__switch',
    );
    await expect(filesSwitch).toHaveAttribute("aria-checked", "true");
    await filesSwitch.click();
    await expect(page.locator(".harness-plugins-page__count--inactive")).toContainText(
      "1",
      { timeout: 20_000 },
    );
    await expect(
      page.locator('article.harness-card--plugin[data-plugin-name="files"]'),
    ).toHaveAttribute("data-plugin-state", "inactive");
    await expect(
      page.locator(
        'article.harness-card--plugin[data-plugin-name="files"] .harness-card__switch',
      ),
    ).toHaveAttribute("aria-checked", "false");

    const disableCall = mock.calls.find(
      (call) => call.method === "POST" && call.path === "/plugins/files/disable",
    );
    expect(disableCall).toBeTruthy();

    // A disable must also survive a full page reload, mirroring the enable
    // assertion above. Backend cold-reboot persistence is covered by
    // tests/integration/server/plugins-toggle-persistence.test.ts.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-plugins-page__summary", { timeout: 30_000 });
    const reloadedFilesSwitch = page.locator(
      'article.harness-card--plugin[data-plugin-name="files"] .harness-card__switch',
    );
    await expect(reloadedFilesSwitch).toHaveAttribute("aria-checked", "false");
    await expect(reloadedFilesSwitch.locator(".harness-card__switch-label")).toHaveText(
      "Disabled",
    );

    expect(consoleErrors.filter((text) => !isBaselineModelRenderError(text))).toEqual(
      [],
    );
  });

  test("shows the catalog error, retries, and recovers", async ({ page }) => {
    const mock = await installHarnessMock(page, { pluginsFailing: true });

    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-plugins-page__error", { timeout: 30_000 });
    await expect(page.locator(".harness-plugins-page__error")).toBeVisible();
    await expect(
      page.locator(".harness-plugins-page__retry"),
    ).toBeVisible();

    mock.setPluginsFailing(false);
    await page.locator(".harness-plugins-page__retry").click();

    await expect(page.locator(".harness-plugins-page__summary")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator(".harness-plugins-page__error")).toHaveCount(0);
    await expect(
      page.locator("article.harness-card[data-plugin-state]"),
    ).toHaveCount(3);
  });

  test("shows the empty state when there are no plugins or skills", async ({ page }) => {
    await installHarnessMock(page, { plugins: [], skills: [] });

    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-plugins-page__empty", { timeout: 30_000 });

    await expect(page.locator(".harness-plugins-page__summary")).toHaveCount(0);
    await expect(page.locator(".harness-plugins-page__empty").first()).toBeVisible();
    await expect(page.locator("article.harness-card[data-plugin-state]")).toHaveCount(0);
  });
});

test.describe("with-ai skills", () => {
  test("renders a with-ai skill card with its tag, name and description", async ({
    page,
  }) => {
    await installHarnessMock(page, {});

    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-plugins-page__summary", { timeout: 30_000 });

    const card = page.locator(
      'article.harness-card--skill[data-skill-name="creator-ui-contrib"]',
    );
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("data-skill-source", "creator");
    await expect(card.locator("h3.harness-card__title")).toHaveText(
      "creator-ui-contrib",
    );
    await expect(card.locator(".harness-card__description")).toContainText(
      "Author @panel and @page contributions the decaf way.",
    );
    await expect(card.locator(".harness-card__tag--with-ai")).toBeVisible();

    // A non-with-ai skill keeps the plain source tag instead.
    const plain = page.locator(
      'article.harness-card--skill[data-skill-name="changelog"]',
    );
    await expect(plain.locator(".harness-card__tag--with-ai")).toHaveCount(0);
    await expect(plain.locator(".harness-card__tag")).toHaveText("project");
  });
});

test.describe("settings section mount", () => {
  // SAA-3707: the settings host must mount open-kind `settingsSection`
  // contributions from the catalog's `byKind` map. Both `/settings` and the
  // section reuse route `/settings/projects` render the same SettingsPage.
  const SECTIONS = [
    {
      kind: "settingsSection",
      id: "project-settings",
      pluginId: "projects",
      component: "HarnessProjectSettings",
      title: "harness.projects.settingsTitle",
      order: 10,
    },
  ];

  for (const route of ["/settings", "/settings/projects"]) {
    test(`mounts the projects settingsSection on ${route}`, async ({ page }) => {
      const mock = await installHarnessMock(page, {
        settingsSections: SECTIONS,
      });
      // The project settings contribution loads its project list; keep it a
      // valid (empty) array so the host renders its empty state instead of
      // surfacing a parse error.
      await page.route("**/harness-api/projects", (request) =>
        json(request, 200, []),
      );

      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".harness-settings-page__save", {
        timeout: 30_000,
      });

      const section = page.locator(
        '[data-testid="settings-contribution"][data-contribution-id="project-settings"]',
      );
      await expect(section).toBeVisible();
      await expect(section).toHaveAttribute("data-plugin-id", "projects");
      // Resolved from the statically registered `projects` plugin module.
      await expect(
        section.locator("ngx-decaf-harness-project-settings"),
      ).toBeVisible();

      expect(
        mock.calls.some(
          (call) =>
            call.method === "GET" && call.path === "/plugins/ui-contributions",
        ),
      ).toBe(true);
    });
  }

  // SAA-3739: regression for the SAA-3625 workspace-confirm freeze. While a
  // reassign confirmation is pending the picker must be frozen; Confirm applies
  // the target the dialog named (never a re-read of a picker the user forced
  // behind the dialog), and the persisted project + the picker both end on it.
  test("confirms a workspace reassign while the picker stays frozen", async ({
    page,
  }) => {
    const project = {
      id: "p1",
      name: "Alpha",
      key: "ALP",
      description: "First project",
      workspaceId: "ws-1",
      defaultBranch: "main",
      visibility: "private",
      createdAt: 1,
      updatedAt: 1,
    };
    const workspaces = [
      { workspaceId: "ws-1", title: "Main workspace", path: "/main", sessionIds: [], createdAt: "", updatedAt: "" },
      { workspaceId: "ws-2", title: "Scratch workspace", path: "/scratch", sessionIds: [], createdAt: "", updatedAt: "" },
      { workspaceId: "ws-3", title: "Other workspace", path: "/other", sessionIds: [], createdAt: "", updatedAt: "" },
    ];
    let current = { ...project };
    const workspaceCalls: Array<{ workspaceId: string; reassign?: boolean }> = [];

    const mock = await installHarnessMock(page, { settingsSections: SECTIONS });

    // Register after `installHarnessMock` so these handlers take precedence;
    // every other `/harness-api` request falls back to the shared fixture.
    await page.route("**/harness-api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/harness-api", "");
      const method = request.method();

      if (path === "/projects" && method === "GET") {
        return json(route, 200, [current]);
      }
      if (path === "/workspaces" && method === "GET") {
        return json(route, 200, workspaces);
      }
      if (path === "/projects/p1" && method === "PATCH") {
        const body = request.postDataJSON() as Record<string, unknown>;
        current = { ...current, ...body };
        return json(route, 200, current);
      }
      if (path === "/projects/p1/workspaces" && method === "PUT") {
        const body = request.postDataJSON() as {
          workspaceId: string;
          reassign?: boolean;
        };
        workspaceCalls.push(body);
        current = { ...current, workspaceId: body.workspaceId };
        return json(route, 200, current);
      }
      if (path === "/projects/p1/workspaces" && method === "DELETE") {
        current = { ...current, workspaceId: undefined };
        return json(route, 200, current);
      }
      return route.fallback();
    });

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", {
      timeout: 30_000,
    });

    const section = page.locator(
      '[data-testid="settings-contribution"][data-contribution-id="project-settings"]',
    );
    await expect(section).toBeVisible();

    // Open the edit panel and choose the W2 target.
    await section.getByTestId("settings-edit").click();
    const select = section.locator(
      '[data-testid="settings-workspace-picker-select"] [role="combobox"]',
    );
    const search = section
      .getByTestId("settings-workspace-picker-search")
      .locator("input");
    await expect(select).toHaveAttribute("tabindex", "0");
    await select.click();
    const scratchOption = section.locator(
      '[data-testid="settings-workspace-picker-select"] [role="option"]',
      { hasText: "Scratch workspace" },
    );
    await expect(scratchOption).toHaveCount(1);
    await scratchOption.click();
    await section.getByTestId("settings-save").click();

    // The confirm dialog names the chosen target and freezes the picker.
    const confirm = section.getByTestId("settings-workspace-confirm");
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText("ws-1");
    await expect(confirm).toContainText("ws-2");
    await expect(select).toHaveAttribute("aria-disabled", "true");
    await expect(select).toHaveAttribute("tabindex", "-1");
    await expect(search).toBeDisabled();
    expect(workspaceCalls).toHaveLength(0);

    // Attempting to change the frozen picker must not move it off W2.
    await select.click({ timeout: 1_500 }).catch(() => undefined);
    await expect(
      section.locator(
        '[data-testid="settings-workspace-picker-select"] [role="option"]',
        { hasText: "Other workspace" },
      ),
    ).toHaveCount(0);
    await expect(select).toContainText("Scratch workspace");
    await expect(confirm).toContainText("ws-2");
    expect(workspaceCalls).toHaveLength(0);

    // Confirm applies W2 (reassign:true) and never the forced W3.
    await section.getByTestId("settings-workspace-confirm-button").click();
    await expect.poll(() => workspaceCalls.length).toBe(1);
    expect(workspaceCalls[0]).toEqual({ workspaceId: "ws-2", reassign: true });

    // Persisted project summary and the picker both show the confirmed target.
    const workspaceFact = section
      .locator(".harness-project-settings__fact")
      .first();
    await expect(workspaceFact.locator("dd")).toHaveText("ws-2");
    await section.getByTestId("settings-edit").click();
    await expect(select).toHaveAttribute("tabindex", "0");
    await expect(select).toContainText("Scratch workspace");

    // The reachable settings fact label meets WCAG AA on its real background.
    const contrast = await section
      .locator(".harness-project-settings__fact dt")
      .first()
      .evaluate((element) => {
        const parse = (value: string): { r: number; g: number; b: number; a: number } | null => {
          const rgb = value.match(/rgba?\(([^)]+)\)/);
          if (rgb) {
            const parts = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
            return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
          }
          const srgb = value.match(/color\(srgb\s+([^)]+)\)/);
          if (srgb) {
            const parts = srgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
            return { r: parts[0] * 255, g: parts[1] * 255, b: parts[2] * 255, a: parts[3] ?? 1 };
          }
          return null;
        };
        const luminance = ({ r, g, b }: { r: number; g: number; b: number }): number => {
          const channel = (v: number): number => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
          };
          return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
        };
        const foreground = parse(getComputedStyle(element).color);
        let background = null as { r: number; g: number; b: number; a: number } | null;
        let node: Element | null = element;
        while (node) {
          const candidate = parse(getComputedStyle(node).backgroundColor);
          if (candidate && candidate.a > 0.9) {
            background = candidate;
            break;
          }
          node = node.parentElement;
        }
        if (!foreground || !background) return { ratio: 0, foreground: "", background: "" };
        const lighter = Math.max(luminance(foreground), luminance(background));
        const darker = Math.min(luminance(foreground), luminance(background));
        return {
          ratio: (lighter + 0.05) / (darker + 0.05),
          foreground: getComputedStyle(element).color,
          background: `rgb(${background.r}, ${background.g}, ${background.b})`,
        };
      });
    expect(
      contrast.ratio,
      `fact label contrast ${contrast.ratio.toFixed(2)}:1 (fg ${contrast.foreground} on ${contrast.background})`,
    ).toBeGreaterThanOrEqual(4.5);

    expect(
      mock.calls.some(
        (call) =>
          call.method === "GET" && call.path === "/plugins/ui-contributions",
      ),
    ).toBe(true);
  });
});

test.describe("responsive layout", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("settings and plugins do not overflow horizontally at 390x844", async ({
    page,
  }) => {
    await installHarnessMock(page, {});

    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-settings-page__save", { timeout: 30_000 });
    const settingsOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(settingsOverflow).toBeLessThanOrEqual(1);

    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-plugins-page__summary", { timeout: 30_000 });
    const pluginsOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(pluginsOverflow).toBeLessThanOrEqual(1);
  });
});
