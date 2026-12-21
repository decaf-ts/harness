// Mandatory `decaf-ts/tests/ui-i18n-screenshots` Playwright suite.
//
// Derived from the skill's `references/navigation-test.template.ts`. It
// produces plain-view user-guide screenshots (normal mode) and bordered/
// numbered localization screenshots (report mode) for every reachable harness
// surface, in light and dark at 1440x900.
//
// Normal mode drives the app's own `#harness-language-toggle` (English <->
// Português) so both locales are captured; report mode injects
// `globalThis.DECAF__I18N__ENABLED = false` before bootstrap so every
// harness-owned key renders through `DecafTranslatePipe` as its raw key. The
// installed for-angular pipe returns the raw key as plain text (it does not
// wrap it in a `.dcf-translation-key` element), so the overlay matches visible
// text against the harness-owned key set rather than a wrapper selector. Keys
// owned by for-angular's legacy `dsw` agent surface are intentionally excluded --
// their components show fallback text in report mode by design.
//
// Completeness rule: SCENARIOS must list every page AND every distinct variant
// a user can reach (empty/populated/loading/error/running states included).
// The routed surfaces are `/chat`, `/chat/:sessionId`, `/settings`,
// `/plugins`, and `/terminal` (`/terminal/:sessionId`); the sidebar language
// control is part of the shell on every page, not a separate route or popup.

import {
  expect,
  test,
  type Page,
  type Route,
  type Request,
} from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const isReportMode = process.env["UI_REPORT_MODE"] === "true";
const API_BASE = `http://127.0.0.1:${process.env["HARNESS_FIXTURE_PORT"] ?? 4280}`;
const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUTPUT_ROOT = path.join(PROJECT_ROOT, "workdocs", "screenshots");
const I18N_DIR = path.join(PROJECT_ROOT, "src", "client", "assets", "i18n");

const TRANSLATIONS: Record<"en" | "pt", Record<string, any>> = {
  en: JSON.parse(readFileSync(path.join(I18N_DIR, "en.json"), "utf8")),
  pt: JSON.parse(readFileSync(path.join(I18N_DIR, "pt.json"), "utf8")),
};

/** Flattened harness-owned translation keys (never for-angular's `agent.*`). */
const HARNESS_KEYS = flattenKeys(TRANSLATIONS.en).filter((key) =>
  key.startsWith("harness.")
);

// Decorated settings/plugin/skill models expose their field labels as
// `harness.<area>.<field>.label` keys, but the model renderer resolves them
// through TranslateService directly instead of DecafTranslatePipe. In report
// mode those labels therefore stay translated rather than raw, so the overlay
// also recognises their English values and maps them back to the harness key.
// Scoping to the model `.label` keys avoids claiming for-angular-owned fallback
// text such as the drawer title "Settings".
const MODEL_LABEL_KEYS = HARNESS_KEYS.filter((key) =>
  /^harness\.(settings|plugins|skills)\.[^.]+\.label$/.test(key)
);
const MODEL_LABEL_VALUES: Record<string, string[]> = MODEL_LABEL_KEYS.reduce(
  (byValue, key) => {
    const value = String(readKey(TRANSLATIONS.en, key));
    (byValue[value] ??= []).push(key);
    return byValue;
  },
  {} as Record<string, string[]>
);

// The language toggle lives in always-visible topbar chrome (not the
// chat-only sidebar); its inner text is in the last span (first is the glyph).
const LANGUAGE_LABEL_SELECTOR = "#harness-language-toggle > span:last-child";

const THEMES = ["light", "dark"] as const;
const LANGUAGES = ["en", "pt"] as const;

type Theme = (typeof THEMES)[number];
type Language = (typeof LANGUAGES)[number];

interface Numbering {
  number: number;
  key: string;
}

interface Capture {
  theme: Theme;
  language: Language;
  file: string;
  numbering?: Numbering[];
}

interface ScenarioRecord {
  id: string;
  description: string;
  mode: "normal" | "report";
  /** First capture, kept as the template-compatible single-file reference. */
  file: string;
  /** Report-mode numbering for the first capture (template-compatible). */
  numbering?: Numbering[];
  captures: Capture[];
}

interface Scenario {
  /** Stable id used in screenshot filenames and the mapping file. */
  id: string;
  /** Human-readable description, preserved verbatim into the mapping file. */
  description: string;
  /** Registers any network fixtures before navigation. */
  before?: (page: Page) => Promise<void>;
  /** Reaches the exact screenshot-ready state. */
  setup: (page: Page) => Promise<void>;
}

const SCENARIOS: Scenario[] = [
  {
    id: "chat-empty",
    description: "Chat -- new conversation before the first message",
    setup: async (page) => {
      await page.goto("/chat", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", {
        timeout: 30_000,
      });
      await page.waitForTimeout(500);
    },
  },
  {
    id: "chat-conversation",
    description:
      "Chat -- completed exchange with reasoning, tools, and assistant answer",
    setup: async (page) => {
      await page.goto("/chat/chat-fixture", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", {
        timeout: 30_000,
      });
      await sendMessage(page, "Show me the harness status.");
      await page.waitForSelector(".agent-chat__message--assistant", {
        timeout: 30_000,
      });
      await page.waitForFunction(
        () => !document.querySelector("[data-testid='chat-composer'][data-running='true']"),
        undefined,
        { timeout: 30_000 }
      );
      await page.waitForTimeout(400);
    },
  },
  {
    id: "chat-running",
    description: "Chat -- response in flight (running composer state)",
    setup: async (page) => {
      await page.goto("/chat/running-fixture", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", {
        timeout: 30_000,
      });
      await sendMessage(page, "Keep working on the harness status.");
      // The page renders the files-aware composer when the files surface is
      // mounted and the agent shell otherwise; both expose the running state on
      // the underlying chat composer, so wait on that page-composer marker
      // instead of a wrapper-specific class.
      await page.waitForSelector(
        ".harness-chat-page__composer [data-testid='chat-composer'][data-running='true']",
        {
          timeout: 30_000,
        }
      );
      await page.waitForTimeout(250);
    },
  },
  {
    id: "settings",
    description: "Settings -- standalone settings page in its ready state",
    setup: async (page) => {
      await page.goto("/settings", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-testid="settings-page"]', {
        timeout: 30_000,
      });
      // Settings is a real page now, not the retired settings drawer.
      await expect(page.locator("ngx-decaf-dcfh-settings-drawer")).toHaveCount(
        0
      );
      await page.waitForSelector(".harness-settings-page__save", {
        timeout: 30_000,
      });
      await page.waitForTimeout(400);
    },
  },
  {
    id: "settings-loading",
    description:
      "Settings -- loading state before the settings document resolves",
    before: async (page) => {
      await delaySettingsResponse(page, 15_000);
    },
    setup: async (page) => {
      await page.goto("/settings", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".harness-settings-page__status", {
        timeout: 30_000,
      });
      await page.waitForTimeout(150);
    },
  },
  {
    id: "settings-error",
    description:
      "Settings -- error state when the settings document cannot be loaded",
    before: async (page) => {
      await failSettingsRequest(page);
    },
    setup: async (page) => {
      await page.goto("/settings", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".harness-settings-page__status--error", {
        timeout: 30_000,
      });
      await page.waitForTimeout(200);
    },
  },
  {
    id: "plugins-populated",
    description:
      "Plugins -- installed plugins and catalogued skills (populated)",
    setup: async (page) => {
      await page.goto("/plugins", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".harness-plugins-page__grid", {
        timeout: 30_000,
      });
      await page.waitForFunction(
        () => document.querySelectorAll(".harness-card").length >= 3,
        undefined,
        { timeout: 30_000 }
      );
      await page.waitForTimeout(400);
    },
  },
  {
    id: "plugins-empty",
    description: "Plugins -- empty state with no plugins or skills installed",
    before: async (page) => {
      await emptyCatalog(page);
    },
    setup: async (page) => {
      await page.goto("/plugins", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".harness-plugins-page__empty", {
        timeout: 30_000,
      });
      await page.waitForTimeout(250);
    },
  },
  {
    id: "terminal-question",
    description: "Terminal -- pending agent question with labelled options",
    setup: async (page) => {
      await page.goto("/terminal/chat-fixture", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".terminal-question", { timeout: 30_000 });
      await page.waitForTimeout(400);
    },
  },
  {
    id: "terminal-approval",
    description:
      "Terminal -- pending tool approval selected from the interaction rail",
    setup: async (page) => {
      await page.goto("/terminal/chat-fixture", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".terminal-surface__item", {
        timeout: 30_000,
      });
      await page
        .locator(".terminal-surface__item", { hasText: "shell" })
        .first()
        .click();
      await page.waitForSelector(".terminal-approval", { timeout: 30_000 });
      await page.waitForTimeout(300);
    },
  },
  {
    id: "terminal-empty",
    description: "Terminal -- no pending questions or approvals",
    before: async (page) => {
      await emptyTerminalInteractions(page);
    },
    setup: async (page) => {
      await page.goto("/terminal/chat-fixture", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".terminal-surface__empty", {
        timeout: 30_000,
      });
      await page.waitForTimeout(250);
    },
  },
  {
    id: "terminal-loading",
    description:
      "Terminal -- loading state before the pending interactions resolve",
    before: async (page) => {
      await delayTerminalResponse(page, 15_000);
    },
    setup: async (page) => {
      await page.goto("/terminal/chat-fixture", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".harness-terminal-page__loading", {
        timeout: 30_000,
      });
      await page.waitForTimeout(150);
    },
  },
  {
    id: "terminal-error",
    description:
      "Terminal -- error state when the pending interactions cannot be loaded",
    before: async (page) => {
      await failTerminalInteractions(page);
    },
    setup: async (page) => {
      await page.goto("/terminal/chat-fixture", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".harness-terminal-page__error", {
        timeout: 30_000,
      });
      await page.waitForTimeout(200);
    },
  },
  {
    id: "plugins-error",
    description:
      "Plugins -- error state when the plugin catalog cannot be loaded",
    before: async (page) => {
      await failCatalog(page);
    },
    setup: async (page) => {
      await page.goto("/plugins", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".harness-plugins-page__error", {
        timeout: 30_000,
      });
      await page.waitForTimeout(250);
    },
  },
  {
    id: "creator-console",
    description: "Creator console -- populated request list with approval channel diagnostics",
    before: async (page) => {
      await emptyApprovals(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("ngx-harness-creator-console", { timeout: 30_000 });
      await page.waitForSelector('ngx-harness-creator-console .plugin-list__item', {
        timeout: 30_000,
      });
      await page.waitForTimeout(400);
    },
  },
  {
    id: "creator-console-detail",
    description: "Creator console -- preview request detail with plan, digest, policy, build, diff, and audit",
    before: async (page) => {
      await emptyApprovals(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('ngx-harness-creator-console .plugin-list__item', {
        timeout: 30_000,
      });
      await page
        .locator("ngx-harness-creator-console")
        .getByRole("button", { name: "Open", exact: true })
        .first()
        .click();
      await page.waitForSelector("#creator-plan-title", { timeout: 30_000 });
      await page.waitForTimeout(400);
    },
  },
  {
    id: "creator-console-approval-unavailable",
    description: "Creator console -- unavailable approval channel warning banner",
    before: async (page) => {
      await emptyApprovals(page);
      await unavailableApprovalChannel(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-testid="creator-approval-warning"]', {
        timeout: 30_000,
      });
      await page.waitForTimeout(300);
    },
  },
  {
    id: "approval-broker-pending",
    description: "Approval broker -- pending approval row with digest, diff, surfaces, arguments, and decision controls",
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("ngx-harness-approval-broker", { timeout: 30_000 });
      await page.waitForSelector('[data-approval-id="approval-fixture-1"]', {
        timeout: 30_000,
      });
      await page.waitForTimeout(400);
    },
  },
  {
    id: "creator-console-confirm",
    description: "Creator console -- explicit approve confirmation dialog over a preview request",
    before: async (page) => {
      await emptyApprovals(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('ngx-harness-creator-console .plugin-list__item', {
        timeout: 30_000,
      });
      await page
        .locator("ngx-harness-creator-console")
        .getByRole("button", { name: "Open", exact: true })
        .first()
        .click();
      await page.waitForSelector("#creator-plan-title", { timeout: 30_000 });
      await page
        .locator("ngx-harness-creator-console")
        .getByRole("button", { name: "Approve", exact: true })
        .click();
      await page.waitForSelector('[data-testid="creator-confirm"]', {
        timeout: 30_000,
      });
      await page.waitForTimeout(300);
    },
  },
  {
    id: "creator-console-applied",
    description: "Creator console -- applied request with approval digest mismatch, rollback availability, and result",
    before: async (page) => {
      await emptyApprovals(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('ngx-harness-creator-console .plugin-list__item', {
        timeout: 30_000,
      });
      await page
        .locator("ngx-harness-creator-console")
        .getByRole("button", { name: "Open", exact: true })
        .nth(1)
        .click();
      await page.waitForSelector('[data-testid="creator-approval"]', {
        timeout: 30_000,
      });
      await page.waitForTimeout(400);
    },
  },
  {
    id: "creator-console-empty",
    description: "Creator console -- empty request list with empty approval broker",
    before: async (page) => {
      await emptyApprovals(page);
      await emptyCreatorRequests(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#creator-prompt", { timeout: 30_000 });
      await page.waitForSelector("ngx-harness-creator-console .plugin-empty", {
        timeout: 30_000,
      });
      await page.waitForTimeout(250);
    },
  },
  {
    id: "creator-console-loading",
    description: "Creator console -- loading state before creator requests resolve",
    before: async (page) => {
      await emptyApprovals(page);
      await delayCreatorRequests(page, 15_000);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(
        "ngx-harness-creator-console .plugin-surface__state",
        { timeout: 30_000 },
      );
      await page.waitForTimeout(150);
    },
  },
  {
    id: "creator-console-error",
    description: "Creator console -- error state with retry when requests cannot be loaded",
    before: async (page) => {
      await emptyApprovals(page);
      await failCreatorRequests(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(
        "ngx-harness-creator-console .plugin-surface__state--error",
        { timeout: 30_000 },
      );
      await page.waitForTimeout(250);
    },
  },
  {
    id: "creator-console-disabled",
    description: "Creator console -- disabled state when the creator console is not mounted",
    before: async (page) => {
      await emptyApprovals(page);
      await disabledCreatorRequests(page);
    },
    setup: async (page) => {
      await page.goto("/creator", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(
        "ngx-harness-creator-console .plugin-surface__banner",
        { timeout: 30_000 },
      );
      await page.waitForTimeout(250);
    },
  },
];

test.describe("UI i18n screenshots", () => {
  const records: ScenarioRecord[] = [];

  for (const scenario of SCENARIOS) {
    test(`${scenario.id} -- ${scenario.description}`, async ({ page }) => {
      await installBootstrapFlags(page);
      if (scenario.before) await scenario.before(page);
      await scenario.setup(page);
      await waitForLocale(page, "en");

      if (isReportMode) {
        records.push(await captureReport(page, scenario));
      } else {
        records.push(await captureNormal(page, scenario));
      }
    });
  }

  test.afterAll(async () => {
    const missing = SCENARIOS.filter(
      (scenario) => !records.some((record) => record.id === scenario.id)
    );
    if (missing.length > 0) {
      throw new Error(
        `UI i18n screenshot test did not cover: ${missing.map((scenario) => scenario.id).join(", ")}`
      );
    }

    const mode = isReportMode ? "report" : "normal";
    const outDir = path.join(OUTPUT_ROOT, mode);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(
      path.join(outDir, "mapping.json"),
      JSON.stringify(records, null, 2)
    );
  });
});

async function installBootstrapFlags(page: Page): Promise<void> {
  await page.addInitScript(
    ({ baseUrl, reportMode }) => {
      const scope = globalThis as unknown as Record<string, unknown>;
      if (baseUrl) scope["HARNESS_API_BASE_URL"] = baseUrl;
      if (reportMode) scope["DECAF__I18N__ENABLED"] = false;
    },
    { baseUrl: API_BASE, reportMode: isReportMode }
  );
}

async function captureNormal(
  page: Page,
  scenario: Scenario
): Promise<ScenarioRecord> {
  const mode = "normal";
  const outDir = path.join(OUTPUT_ROOT, mode);
  mkdirSync(outDir, { recursive: true });
  const captures: Capture[] = [];

  for (const language of LANGUAGES) {
    await waitForLocale(page, language);
    for (const theme of THEMES) {
      await setTheme(page, theme);
      await page.waitForTimeout(250);
      const file = path.join(outDir, `${scenario.id}.${language}.${theme}.png`);
      await page.screenshot({ path: file, animations: "disabled" });
      captures.push({
        theme,
        language,
        file: path.relative(OUTPUT_ROOT, file),
      });
    }
  }

  return {
    id: scenario.id,
    description: scenario.description,
    mode,
    file: captures[0].file,
    captures,
  };
}

async function captureReport(
  page: Page,
  scenario: Scenario
): Promise<ScenarioRecord> {
  const mode = "report";
  const outDir = path.join(OUTPUT_ROOT, mode);
  mkdirSync(outDir, { recursive: true });
  const captures: Capture[] = [];

  for (const theme of THEMES) {
    await setTheme(page, theme);
    await page.waitForTimeout(250);
    const numbering = await applyReportOverlay(page);
    const file = path.join(outDir, `${scenario.id}.${theme}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    captures.push({
      theme,
      language: "en",
      file: path.relative(OUTPUT_ROOT, file),
      numbering,
    });
    await clearReportOverlay(page);
  }

  return {
    id: scenario.id,
    description: scenario.description,
    mode,
    file: captures[0].file,
    numbering: captures[0].numbering,
    captures,
  };
}

async function setTheme(page: Page, theme: Theme): Promise<void> {
  await page.evaluate((next) => {
    if (next === "dark") document.body.setAttribute("data-ds-dark-theme", "");
    else document.body.removeAttribute("data-ds-dark-theme");
  }, theme);
}

async function waitForLocale(page: Page, language: Language): Promise<void> {
  if (isReportMode) return;
  const expected = TRANSLATIONS[language].harness.language.toggle as string;
  const label = page.locator(LANGUAGE_LABEL_SELECTOR);
  await label.waitFor({ state: "visible", timeout: 30_000 });
  const known = [
    TRANSLATIONS.en.harness.language.toggle,
    TRANSLATIONS.pt.harness.language.toggle,
  ];
  await page.waitForFunction(
    ({ selector, values }) =>
      values.includes(
        (document.querySelector(selector)?.textContent ?? "").trim()
      ),
    { selector: LANGUAGE_LABEL_SELECTOR, values: known },
    { timeout: 30_000 }
  );
  if ((await label.innerText()).trim() !== expected) {
    await page.locator("#harness-language-toggle").click();
    await page.waitForFunction(
      ({ selector, text }) =>
        (document.querySelector(selector)?.textContent ?? "").trim() === text,
      { selector: LANGUAGE_LABEL_SELECTOR, text: expected },
      { timeout: 30_000 }
    );
  }
  await page.waitForTimeout(250);
}

async function applyReportOverlay(page: Page): Promise<Numbering[]> {
  return page.evaluate(
    ({ keys, labelValues }) => {
      const keySet = new Set(keys as string[]);
      const labelMap = labelValues as Record<string, string[]>;
      const all = Array.from(document.querySelectorAll("*"));
      const matches = all.filter((element) => {
        const text = (element.textContent ?? "").trim();
        if (!text || (!keySet.has(text) && !labelMap[text])) return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      const innermost = matches.filter(
        (element) =>
          !matches.some((other) => other !== element && element.contains(other))
      );

      return innermost.map((element, index) => {
        const number = index + 1;
        const text = (element.textContent ?? "").trim();
        const key = keySet.has(text)
          ? text
          : pickLabelKey(element, text, labelMap);
        const rect = element.getBoundingClientRect();

        const badge = document.createElement("div");
        badge.textContent = String(number);
        badge.setAttribute("data-ui-report-badge", "true");
        badge.style.position = "absolute";
        badge.style.left = `${rect.left + window.scrollX}px`;
        badge.style.top = `${rect.top + window.scrollY - 14}px`;
        badge.style.background = "#ff0055";
        badge.style.color = "#fff";
        badge.style.font = "10px/1.2 monospace";
        badge.style.padding = "1px 4px";
        badge.style.zIndex = "999999";
        document.body.appendChild(badge);

        const outline = document.createElement("div");
        outline.setAttribute("data-ui-report-outline", "true");
        outline.style.position = "absolute";
        outline.style.left = `${rect.left + window.scrollX}px`;
        outline.style.top = `${rect.top + window.scrollY}px`;
        outline.style.width = `${rect.width}px`;
        outline.style.height = `${rect.height}px`;
        outline.style.boxSizing = "border-box";
        outline.style.border = "1px solid #ff0055";
        outline.style.pointerEvents = "none";
        outline.style.zIndex = "999998";
        document.body.appendChild(outline);

        return { number, key };
      });

      function pickLabelKey(
        element: Element,
        text: string,
        map: Record<string, string[]>
      ): string {
        const candidates = map[text] ?? [];
        if (candidates.length <= 1) return candidates[0] ?? text;
        const grid = element.closest(".harness-plugins-page__grid");
        if (grid) {
          const grids = Array.from(
            document.querySelectorAll(".harness-plugins-page__grid")
          );
          const area = grids.indexOf(grid) === 0 ? "plugins" : "skills";
          return (
            candidates.find((candidate) =>
              candidate.startsWith(`harness.${area}.`)
            ) ?? candidates[0]
          );
        }
        return candidates[0];
      }
    },
    { keys: HARNESS_KEYS, labelValues: MODEL_LABEL_VALUES }
  );
}

async function clearReportOverlay(page: Page): Promise<void> {
  await page.evaluate(() => {
    document
      .querySelectorAll("[data-ui-report-badge], [data-ui-report-outline]")
      .forEach((node) => node.remove());
  });
}

async function sendMessage(page: Page, message: string): Promise<void> {
  await page.fill("[data-testid='chat-composer-input'] textarea:visible", message);
  await page.click('[data-action="send"]:visible');
}

async function delaySettingsResponse(
  page: Page,
  delayMs: number
): Promise<void> {
  await page.route("**/settings", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    try {
      await new Promise((done) => setTimeout(done, delayMs));
      await route.continue();
    } catch {
      // The scenario finishes and closes the page before the delayed response.
    }
  });
}

async function delayTerminalResponse(
  page: Page,
  delayMs: number
): Promise<void> {
  await page.route(
    "**/terminal/interactions*",
    async (route: Route, request: Request) => {
      if (request.resourceType() === "document") {
        await route.continue();
        return;
      }
      try {
        await new Promise((done) => setTimeout(done, delayMs));
        await route.continue();
      } catch {
        // The scenario finishes and closes the page before the delayed response.
      }
    }
  );
}

async function failTerminalInteractions(page: Page): Promise<void> {
  await page.route(
    "**/terminal/interactions*",
    async (route: Route, request: Request) => {
      if (request.resourceType() === "document") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "terminal interactions unavailable" }),
      });
    }
  );
}

async function emptyTerminalInteractions(page: Page): Promise<void> {
  await page.route(
    "**/terminal/interactions*",
    async (route: Route, request: Request) => {
      if (request.resourceType() === "document") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    }
  );
}

async function failSettingsRequest(page: Page): Promise<void> {
  await page.route("**/settings", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ message: "settings unavailable" }),
    });
  });
}

async function emptyApprovals(page: Page): Promise<void> {
  await page.route("**/approvals", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    });
  });
}

async function unavailableApprovalChannel(page: Page): Promise<void> {
  await page.route("**/plugins", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          name: "@decaf-ts/harness-creator",
          version: "0.1.0",
          directory: "/plugins/creator",
          bundles: ["base"],
          enabled: true,
          approvalChannel: "unavailable",
        },
      ]),
    });
  });
}

async function emptyCreatorRequests(page: Page): Promise<void> {
  await page.route("**/creator/requests", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    });
  });
}

async function failCreatorRequests(page: Page): Promise<void> {
  await page.route("**/creator/requests", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ message: "creator requests unavailable" }),
    });
  });
}

async function disabledCreatorRequests(page: Page): Promise<void> {
  await page.route("**/creator/requests", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ message: "creator console not mounted" }),
    });
  });
}

async function delayCreatorRequests(page: Page, delayMs: number): Promise<void> {
  await page.route("**/creator/requests", async (route: Route, request: Request) => {
    if (request.resourceType() === "document") {
      await route.continue();
      return;
    }
    try {
      await new Promise((done) => setTimeout(done, delayMs));
      await route.continue();
    } catch {
      // The scenario finishes and closes the page before the delayed response.
    }
  });
}

async function emptyCatalog(page: Page): Promise<void> {
  for (const route of ["**/plugins", "**/skills"]) {
    await page.route(route, async (handler: Route, request: Request) => {
      if (request.resourceType() === "document") {
        await handler.continue();
        return;
      }
      await handler.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    });
  }
}

async function failCatalog(page: Page): Promise<void> {
  for (const route of ["**/plugins", "**/skills"]) {
    await page.route(route, async (handler: Route, request: Request) => {
      if (request.resourceType() === "document") {
        await handler.continue();
        return;
      }
      await handler.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "catalog unavailable" }),
      });
    });
  }
}

function readKey(value: Record<string, any>, key: string): unknown {
  return key.split(".").reduce<unknown>((current, segment) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[segment];
  }, value);
}

function flattenKeys(value: Record<string, any>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, nested] of Object.entries(value)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (nested && typeof nested === "object")
      keys.push(...flattenKeys(nested, next));
    else keys.push(next);
  }
  return keys;
}
