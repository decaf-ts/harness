/**
 * @description End-to-end spec for the SAA-4622 clean first-open flow.
 * @summary Covers configuring `pdm.ai` with a one-time raw API key, creating a
 * new-session draft, creating a project and workspace on disk, browsing and
 * previewing workspace files (including image blobs), and referencing a file
 * with `@` so the agent resolves its content. Screenshots are written to
 * `workdocs/screenshots/SAA-4567-first-open`.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = resolve(
  HERE,
  "../../workdocs/screenshots/SAA-4567-first-open"
);
const A11Y_DIR = resolve(HERE, "../../workdocs/reports/saa-4664-a11y");
const AXE_SCRIPT = (() => {
  const override = process.env["HARNESS_AXE_SCRIPT"];
  if (override) return override;
  const candidates = [
    join(
      process.cwd(),
      "..",
      "for-angular",
      "node_modules",
      "axe-core",
      "axe.min.js"
    ),
    join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
})();
const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

interface AxeViolationEvidence {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{
    target: string[];
    html: string;
    failureSummary?: string;
  }>;
}

interface AxeEvidence {
  name: string;
  selector: string;
  url: string;
  score: number;
  baselineReason?: string;
  violations: AxeViolationEvidence[];
  passes: string[];
  incomplete: string[];
  inapplicable: string[];
}

interface AxeAuditOptions {
  baselineReason?: string;
  baselineRuleIds?: string[];
  baselineTargetPatterns?: RegExp[];
}

const API_PORT = Number(process.env.HARNESS_FIRST_OPEN_API_PORT ?? 3171);
const HTTPS_PORT = Number(process.env.HARNESS_FIRST_OPEN_HTTPS_PORT ?? 8471);
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const HTTPS_BASE = `https://127.0.0.1:${HTTPS_PORT}/v1`;
const MODEL = process.env.HARNESS_FIRST_OPEN_MODEL ?? "e2e-pdm-model";
const SYNTHETIC_API_KEY =
  process.env.HARNESS_FIRST_OPEN_SYNTHETIC_KEY ??
  "saa-4622-synthetic-pdm-key-not-a-real-secret";
const ROOT =
  process.env.HARNESS_FIRST_OPEN_ROOT ??
  join(tmpdir(), `saa4622-first-open-${API_PORT}`);
const WORKSPACE_ROOT =
  process.env.HARNESS_FIRST_OPEN_WORKSPACE_ROOT ??
  join(ROOT, "workspace");
const FIXTURE_LOG =
  process.env.HARNESS_FIRST_OPEN_FIXTURE_LOG ??
  join(ROOT, "fixture-requests.json");

const PROJECT_NAME = "SAA-4622 First Open Project";
const PROJECT_KEY = "SAA4622";
const PROJECT_DESCRIPTION =
  "Project created by the SAA-4622 clean first-open E2E flow.";
const PROJECT_BRANCH = "main";
const WORKSPACE_TITLE = "SAA-4622 Workspace";

/**
 * @description One request recorded by the HTTPS mock provider fixture.
 * @interface FixtureRequestRecord
 */
interface FixtureRequestRecord {
  at: number;
  path: string;
  model: string;
  authorized: boolean;
  marker: string | null;
  userText: string;
  messages: Array<{ role?: string; content: string }>;
}

/**
 * @description Capture a full-page screenshot into the SAA-4567 directory.
 * @param {Page} page - Playwright page to capture.
 * @param {string} name - screenshot file name.
 * @returns {Promise<void>} resolves once the PNG is written.
 */
async function shot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: join(SCREENSHOT_DIR, name),
    fullPage: true,
    animations: "disabled",
  });
}

/**
 * @description Run axe-core on one surface and record its numeric score.
 * @summary Injects the shared axe-core bundle, audits the selected element
 * with the WCAG A/AA/2.2 tags, computes the rule-level pass rate over rules
 * axe could decide (passes + violations), writes the full evidence JSON under
 * `workdocs/reports/saa-4664-a11y/`, and enforces a zero-violation gate when
 * no recorded baseline is supplied (while keeping the recorded score).
 * @param {Page} page - Playwright page under audit.
 * @param {string} selector - CSS selector for the surface to audit.
 * @param {string} name - stable evidence file name and label.
 * @returns {Promise<AxeEvidence>} the scored axe evidence.
 */
async function auditAxe(
  page: Page,
  selector: string,
  name: string,
  options: AxeAuditOptions = {}
): Promise<AxeEvidence> {
  const present = await page.evaluate(
    () => typeof (window as unknown as { axe?: unknown }).axe !== "undefined"
  );
  if (!present) await page.addScriptTag({ path: AXE_SCRIPT });
  const raw = await page.evaluate(
    async ({ selector, tags }) => {
      const target =
        selector === "document"
          ? document
          : selector === "body"
            ? document.body
            : document.querySelector(selector);
      if (!target) throw new Error(`axe target not found: ${selector}`);
      const { axe } = window as unknown as {
        axe: {
          run: (
            context: Document | Element,
            options: { runOnly: { type: string; values: string[] } }
          ) => Promise<{
            violations: AxeViolationEvidence[];
            passes: Array<{ id: string }>;
            incomplete: Array<{ id: string }>;
            inapplicable: Array<{ id: string }>;
          }>;
        };
      };
      const result = await axe.run(target, {
        runOnly: { type: "tag", values: tags },
      });
      return {
        violations: result.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact ?? null,
          help: violation.help,
          nodes: violation.nodes.map((node) => ({
            target: node.target,
            html: node.html,
            failureSummary: node.failureSummary,
          })),
        })),
        passes: result.passes.map((rule) => rule.id),
        incomplete: result.incomplete.map((rule) => rule.id),
        inapplicable: result.inapplicable.map((rule) => rule.id),
      };
    },
    { selector, tags: A11Y_TAGS }
  );
  const failing = raw.violations.map((violation) => violation.id);
  const applicable = [...raw.passes, ...failing];
  const score = applicable.length
    ? Math.round((100 * raw.passes.length) / applicable.length)
    : 0;
  const evidence: AxeEvidence = {
    name,
    selector,
    url: page.url(),
    score,
    ...(options.baselineReason
      ? { baselineReason: options.baselineReason }
      : {}),
    ...raw,
  };
  const detail = raw.violations
    .map(
      (violation) =>
        `${violation.id} [${violation.impact ?? "n/a"}]: ${violation.help} :: ` +
        violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")
    )
    .join(" | ");
  const summary =
    `A11Y SAA-4664 ${name} (${selector}) score=${score}%` +
    (detail ? `; failing: ${detail}` : "");
  console.log(summary);
  await mkdir(A11Y_DIR, { recursive: true });
  await writeFile(
    resolve(A11Y_DIR, `${name}.json`),
    JSON.stringify(evidence, null, 2)
  );
  if (options.baselineReason) {
    const allowedRules = new Set(options.baselineRuleIds ?? []);
    const patterns = options.baselineTargetPatterns ?? [];
    const unexpected = raw.violations.filter(
      (violation) =>
        !allowedRules.has(violation.id) ||
        violation.nodes.some(
          (node) =>
            !patterns.some((pattern) =>
              pattern.test(node.target.join(" "))
            )
        )
    );
    expect(
      unexpected,
      `${summary}; unexpected violations outside recorded baseline: ${JSON.stringify(unexpected)}`
    ).toEqual([]);
  } else {
    expect(
      raw.violations,
      `${summary}; baseline-free axe gate requires zero violations`
    ).toEqual([]);
  }
  return evidence;
}

/**
 * @description Seed browser globals before the app boots.
 * @summary Points the harness client at the test API and disables dynamic
 * plugin UI loading.
 * @param {Page} page - Playwright page to initialize.
 * @returns {Promise<void>} resolves after the init script is registered.
 */
async function initPage(page: Page): Promise<void> {
  await page.addInitScript(
    (apiBase: string) => {
      const scope = globalThis as unknown as Record<string, unknown>;
      scope["HARNESS_API_BASE_URL"] = apiBase;
      scope["HARNESS_PLUGIN_UI_DYNAMIC"] = "false";
    },
    API_BASE
  );
}

/**
 * @description Perform a JSON API request against the test harness server.
 * @template T The expected JSON response type.
 * @param {APIRequestContext} request - Playwright API request context.
 * @param {string} method - HTTP method.
 * @param {string} path - API path, appended to `API_BASE`.
 * @param {unknown} [data] - optional JSON request body.
 * @returns {Promise<T>} the parsed response body.
 * @throws {Error} when the response status is not OK.
 */
async function apiJson<T>(
  request: APIRequestContext,
  method: string,
  path: string,
  data?: unknown
): Promise<T> {
  const response = await request.fetch(`${API_BASE}${path}`, {
    method,
    ...(data === undefined
      ? {}
      : {
          data,
          headers: { "content-type": "application/json" },
        }),
  });
  if (!response.ok()) {
    throw new Error(
      `${method} ${path} failed with ${response.status()}: ${await response.text()}`
    );
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

/**
 * @description Read the requests recorded by the mock provider fixture.
 * @returns {Promise<FixtureRequestRecord[]>} recorded requests, or an empty
 * array when the log is absent or unparsable.
 */
async function readFixtureRequests(): Promise<FixtureRequestRecord[]> {
  try {
    const raw = await readFile(FIXTURE_LOG, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FixtureRequestRecord[]) : [];
  } catch {
    return [];
  }
}

/**
 * @description Wait until the mock provider records new requests.
 * @param {number} baseline - previous request count.
 * @param {number} [timeoutMs=30000] - polling timeout in milliseconds.
 * @returns {Promise<FixtureRequestRecord[]>} requests recorded after the baseline.
 */
async function waitForFixtureRequest(
  baseline: number,
  timeoutMs = 30_000
): Promise<FixtureRequestRecord[]> {
  await expect
    .poll(async () => (await readFixtureRequests()).length, {
      timeout: timeoutMs,
    })
    .toBeGreaterThan(baseline);
  return (await readFixtureRequests()).slice(baseline);
}

/**
 * @description Poll an async predicate until it returns `true` or times out.
 * @param {Function} predicate - `function(): Promise<boolean>` to poll.
 * @param {number} [timeoutMs=10000] - polling timeout in milliseconds.
 * @param {number} [intervalMs=100] - delay between polls in milliseconds.
 * @returns {Promise<boolean>} `true` when the predicate passed, else `false`.
 */
async function waitUntil(
  predicate: () => Promise<boolean>,
  timeoutMs = 10_000,
  intervalMs = 100
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await predicate()) return true;
    } catch {
      // retry until the deadline
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, intervalMs));
  }
  return false;
}

/**
 * @description Locate the first workspace entry button with matching text.
 * @param {Page} page - Playwright page.
 * @param {string} name - entry display name.
 * @returns {Object} the Playwright locator.
 */
function entryButton(page: Page, name: string) {
  return page
    .locator(".harness-workspaces__entry")
    .filter({ hasText: name })
    .first();
}

/**
 * @description Select a workspace on the workspaces page.
 * @param {Page} page - Playwright page.
 * @param {string} workspaceId - workspace id to select.
 * @returns {Promise<void>} resolves when entries are visible.
 */
async function selectWorkspaceRoot(page: Page, workspaceId: string): Promise<void> {
  const workspaceButton = page.locator(`[data-testid="workspace-${workspaceId}"]`);
  await expect(workspaceButton).toBeVisible();
  await workspaceButton.click();
  await expect(page.locator(".harness-workspaces__entries")).toBeVisible();
}

/**
 * @description Open a workspace file and wait for its preview request.
 * @param {Page} page - Playwright page.
 * @param {string} name - entry display name.
 * @param {string} relativePath - workspace-relative path expected in the query.
 * @param {"read"|"raw"} endpoint - file endpoint expected to return 200.
 * @returns {Promise<Object>} the matching Playwright response.
 */
async function openWorkspaceFile(
  page: Page,
  name: string,
  relativePath: string,
  endpoint: "read" | "raw"
) {
  const responsePromise = page.waitForResponse(
    (response) => {
      try {
        const url = new URL(response.url());
        return (
          url.pathname.endsWith(`/files/${endpoint}`) &&
          url.searchParams.get("path") === relativePath
        );
      } catch {
        return false;
      }
    },
    { timeout: 20_000 }
  );
  await entryButton(page, name).click();
  const response = await responsePromise;
  expect(response.status(), `${relativePath} response status`).toBe(200);
  await expect(
    page.locator(".harness-workspaces__editor .harness-workspaces__path")
  ).toContainText(relativePath);
  return response;
}

/**
 * @description Fill and submit the chat composer.
 * @param {Page} page - Playwright page.
 * @param {string} message - prompt text to send.
 * @returns {Promise<void>} resolves after the send button is clicked.
 */
async function sendComposerMessage(page: Page, message: string): Promise<void> {
  const input = page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea").first();
  await expect(input).toBeVisible({ timeout: 30_000 });
  await input.fill(message);
  await page.locator('[data-action="send"]:visible').first().click();
}

test.describe("SAA-4622 clean first-open flow", () => {
  // The steps share one harness server and temp workspace: keep them ordered
  // and skip dependent steps after a failure instead of running stale state.
  test.describe.configure({ mode: "serial" });

  test("layout-report N10: catalog-only provider health matches between /providers and first-run gate", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) =>
      pageErrors.push(`${error.name}: ${error.message}`)
    );
    await initPage(page);

    await page.goto("/providers", { waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-testid="providers-page"]')
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-testid="providers-list"]')).toBeVisible({
      timeout: 30_000,
    });
    const health = page.locator('[data-testid="provider-health"]');
    await expect(health.first()).toBeVisible({ timeout: 20_000 });
    const states = await health.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-state"))
    );
    expect(states.length).toBeGreaterThan(0);
    expect(states.every((state) => state === "catalog")).toBe(true);
    await expect(
      page.locator('[data-testid="provider-health"][data-state="connected"]')
    ).toHaveCount(0);
    await expect(health.first()).toContainText("Catalog · not configured");
    await expect(
      page.locator('[data-testid="provider-manager"] [data-slot="manager-title"]')
    ).toHaveText("User-configured providers");
    await expect(page.locator('[data-testid="provider-empty"]')).toContainText(
      "No user-configured providers yet."
    );
    await expect(
      page.locator('[data-testid="provider-empty-hint"]')
    ).toContainText(
      "Built-in catalog providers are not connected until you configure a credential or add a custom provider."
    );
    await shot(page, "00-providers-catalog-only.png");
    await auditAxe(
      page,
      '[data-testid="providers-page"]',
      "providers-catalog-only"
    );

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-testid="first-provider-screen"]')
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.locator('[data-testid="first-provider-manager"] [data-slot="manager-title"]')
    ).toHaveText("User-configured providers");
    await expect(
      page.locator(
        '[data-testid="first-provider-manager"] [data-testid="provider-empty-hint"]'
      )
    ).toContainText(
      "Built-in catalog providers are not connected until you configure a credential or add a custom provider."
    );
    await auditAxe(
      page,
      '[data-testid="first-provider-screen"]',
      "first-open-gate"
    );

    expect.soft(pageErrors, "page errors").toEqual([]);
  });

  test("steps 1-2: first-provider setup -> new-session chat -> reopen root", async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) =>
      pageErrors.push(`${error.name}: ${error.message}`)
    );
    const providerPosts: Array<Record<string, unknown>> = [];
    const providerDefaultPuts: Array<Record<string, unknown>> = [];
    const providerResponses: string[] = [];
    const providerResponseCaptures: Array<Promise<void>> = [];
    page.on("request", (req) => {
      try {
        const url = new URL(req.url());
        if (url.origin !== API_BASE) return;
        if (req.method() === "POST" && url.pathname === "/providers") {
          providerPosts.push((req.postDataJSON() as Record<string, unknown>) ?? {});
        } else if (
          req.method() === "PUT" &&
          url.pathname === "/providers/default"
        ) {
          providerDefaultPuts.push(
            (req.postDataJSON() as Record<string, unknown>) ?? {}
          );
        }
      } catch {
        // ignore non-JSON or non-HTTP requests
      }
    });
    page.on("response", (res) => {
      try {
        const url = new URL(res.url());
        if (url.origin === API_BASE && url.pathname.startsWith("/providers")) {
          providerResponseCaptures.push(
            res
              .text()
              .then((text) => {
                providerResponses.push(text);
              })
              .catch(() => undefined)
          );
        }
      } catch {
        // ignore
      }
    });

    await initPage(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-testid="first-provider-screen"]')
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Configure your first provider" })
    ).toBeVisible();

    const stepProvider = page.locator(
      '[data-testid="first-provider-step-provider"]'
    );
    await expect(stepProvider).toBeVisible();
    expect(await stepProvider.evaluate((node) => node.tagName)).toBe("BUTTON");
    await expect(
      page.locator('[data-testid="first-provider-step-project"]')
    ).toHaveAttribute("href", "/projects");
    await expect(
      page.locator('[data-testid="first-provider-step-workspace"]')
    ).toHaveAttribute("href", "/workspaces");
    await expect(
      page.locator('[data-testid="first-provider-step-session"]')
    ).toHaveAttribute("href", "/workspaces");

    const form = page.locator('[data-testid="provider-form"]');
    await expect(form).toBeVisible();
    const idInput = page.locator('[data-testid="provider-form-id"] input');
    const labelInput = page.locator('[data-testid="provider-form-label"] input');
    const baseUrlInput = page.locator('[data-testid="provider-form-base-url"] input');
    const modelsInput = page.locator('[data-testid="provider-form-models"] textarea');
    const defaultModelSelect = page.locator(
      '[data-testid="provider-form-default-model"]'
    );
    const apiKeyInput = page.locator('[data-testid="provider-form-api-key"] input');
    const credentialInput = page.locator(
      '[data-testid="provider-form-credential"] input'
    );

    await expect(idInput).toHaveValue("pdm.ai");
    await expect(labelInput).toHaveValue("pdm.ai");
    await expect(baseUrlInput).toHaveValue("https://router.ai.pdmfc.com/v1");
    await expect(apiKeyInput).toHaveAttribute("type", "password");

    await idInput.fill("pdm.ai");
    await labelInput.fill("pdm.ai");
    await baseUrlInput.fill(HTTPS_BASE);
    await modelsInput.fill(MODEL);
    await defaultModelSelect.locator('[role="combobox"]').click();
    await defaultModelSelect
      .locator('[role="option"]')
      .filter({
        hasText: new RegExp(
          `^${MODEL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`
        ),
      })
      .click();
    await apiKeyInput.fill(SYNTHETIC_API_KEY);
    await expect(credentialInput).toHaveValue("");

    await stepProvider.click();
    await expect(form).toBeVisible();
    await expect(idInput).toBeFocused();
    await expect(idInput).toHaveValue("pdm.ai");
    await expect(baseUrlInput).toHaveValue(HTTPS_BASE);
    await expect(apiKeyInput).toHaveValue(SYNTHETIC_API_KEY);

    const postsBeforeValidation = providerPosts.length;
    await idInput.fill("Bad ID");
    await page.locator('[data-testid="provider-form-save"] button').click();
    await expect(form).toBeVisible();
    await expect(page.locator('[data-slot="field-error"]').first()).toBeVisible();
    await expect(idInput).toHaveAttribute("aria-invalid", "true");
    await expect(baseUrlInput).toHaveValue(HTTPS_BASE);
    await expect(providerPosts).toHaveLength(postsBeforeValidation);
    await auditAxe(
      page,
      '[data-testid="first-provider-screen"]',
      "provider-manager-inline-validation-error"
    );
    await idInput.fill("pdm.ai");
    await expect(form).toBeVisible();
    await expect(idInput).not.toHaveAttribute("aria-invalid", "true");
    await shot(page, "01-first-provider-form.png");
    await auditAxe(
      page,
      '[data-testid="first-provider-screen"]',
      "first-open-provider-form"
    );

    let failProviderSave = true;
    await page.route(`${API_BASE}/providers`, async (route) => {
      if (route.request().method() === "POST" && failProviderSave) {
        failProviderSave = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            message: "simulated provider save failure",
            error: "simulated provider save failure",
          }),
        });
        return;
      }
      await route.continue();
    });
    const postsBeforeFailure = providerPosts.length;
    await page.locator('[data-testid="provider-form-save"] button').click();
    const submitError = page.locator('[data-testid="provider-submit-error"]');
    await expect(submitError).toBeVisible({ timeout: 20_000 });
    await expect(submitError).toContainText(/simulated provider save failure/i);
    await expect(form).toBeVisible();
    await expect(idInput).toHaveValue("pdm.ai");
    await expect(baseUrlInput).toHaveValue(HTTPS_BASE);
    await expect(apiKeyInput).toHaveValue(SYNTHETIC_API_KEY);
    await expect.poll(() => providerPosts.length).toBe(postsBeforeFailure + 1);
    await shot(page, "01a-provider-save-error.png");
    await auditAxe(
      page,
      '[data-testid="first-provider-screen"]',
      "provider-manager-submit-error"
    );
    await page.unroute(`${API_BASE}/providers`);

    await page.locator('[data-testid="provider-form-save"] button').click();
    const configuredNotice = page.locator(
      '[data-testid="chat-provider-configured"]'
    );
    try {
      await expect(configuredNotice).toBeVisible({ timeout: 20_000 });
    } catch (error: unknown) {
      await shot(page, "01b-first-provider-submit-failed.png");
      const visibleErrors = await page
        .locator('[data-slot="field-error"], [role="alert"]')
        .allTextContents();
      throw new Error(
        `Provider setup did not redirect to the new-session chat. Visible errors: ${JSON.stringify(
          visibleErrors
        )}. Screenshot: workdocs/screenshots/SAA-4567-first-open/01b-first-provider-submit-failed.png`,
        { cause: error }
      );
    }
    await expect(page).toHaveURL(/\/chat\/[^/?#]+/, { timeout: 30_000 });
    await expect.poll(() => providerPosts.length).toBeGreaterThan(0);
    await expect.poll(() => providerDefaultPuts.length).toBeGreaterThan(0);

    const sidebarToggle = page.locator(".harness-chat-page__sidebar-toggle");
    const firstSessionId = new URL(page.url()).pathname
      .split("/")
      .filter(Boolean)
      .pop();
    expect(firstSessionId, "first general session id").toBeTruthy();
    if (!firstSessionId) throw new Error("first session id missing");
    await expect(page.locator("#harness-chat-sidebar")).toHaveCount(0);
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "false");
    expect(
      await page.evaluate(() =>
        localStorage.getItem("harness.chat.explorer.general")
      )
    ).not.toBe("open");
    expect(
      await apiJson<Array<Record<string, unknown>>>(request, "GET", "/sessions")
    ).toHaveLength(1);

    await page.goto("/chat", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(
      new RegExp(`/chat/${firstSessionId}$`),
      { timeout: 30_000 }
    );
    await page.goto("/definitely-not-a-known-route", {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(
      new RegExp(`/chat/${firstSessionId}$`),
      { timeout: 30_000 }
    );
    await expect
      .poll(
        async () =>
          (
            await apiJson<Array<Record<string, unknown>>>(
              request,
              "GET",
              "/sessions"
            )
          ).length
      )
      .toBe(1);

    const createdBody = providerPosts[0];
    expect(createdBody["id"]).toBe("pdm.ai");
    expect(createdBody["label"]).toBe("pdm.ai");
    expect(createdBody["baseUrl"]).toBe(HTTPS_BASE);
    expect(createdBody["models"]).toEqual([MODEL]);
    expect(createdBody["defaultModel"]).toBe(MODEL);
    expect(createdBody["apiKey"]).toBe(SYNTHETIC_API_KEY);
    expect(createdBody["credentialRef"]).toBeUndefined();
    expect(providerDefaultPuts[0]).toMatchObject({
      provider: "pdm.ai",
      model: MODEL,
    });

    const providersListText = await (
      await request.get(`${API_BASE}/providers`)
    ).text();
    const providersList = JSON.parse(providersListText) as Array<
      Record<string, unknown>
    >;
    expect(providersList).toHaveLength(1);
    expect(providersList[0]["id"]).toBe("pdm.ai");
    expect(providersList[0]["hasCredential"]).toBe(true);
    expect(String(providersList[0]["credentialRef"] ?? "")).toMatch(
      /^\$\{credential:[^}\s]+\}$/
    );
    expect(providersListText).not.toContain(SYNTHETIC_API_KEY);
    await expect
      .poll(
        async () => {
          while (providerResponseCaptures.length > 0) {
            await Promise.allSettled(providerResponseCaptures.splice(0));
          }
          return providerResponses.length;
        },
        { timeout: 5_000 }
      )
      .toBeGreaterThan(0);
    while (providerResponseCaptures.length > 0) {
      await Promise.allSettled(providerResponseCaptures.splice(0));
    }
    expect(providerResponses.join("\n")).not.toContain(SYNTHETIC_API_KEY);
    expect(await page.locator("body").innerText()).not.toContain(
      SYNTHETIC_API_KEY
    );
    expect(await page.content()).not.toContain(SYNTHETIC_API_KEY);

    const defaultSelection = await apiJson<{
      provider: string;
      model: string;
    }>(request, "GET", "/providers/default");
    expect(defaultSelection).toMatchObject({
      provider: "pdm.ai",
      model: MODEL,
    });

    const providerChip = page.locator('[data-testid="chat-composer-provider"]');
    const modelChip = page.locator('[data-testid="chat-composer-model"]');
    await expect(providerChip).toHaveAttribute("data-provider", "pdm.ai");
    await expect(providerChip).toHaveText("pdm.ai");
    await expect(modelChip).toHaveAttribute("data-model", MODEL);
    await expect(modelChip).toHaveText(MODEL);
    await shot(page, "02-provider-configured-chat.png");

    const baselineFirst = (await readFixtureRequests()).length;
    await sendComposerMessage(
      page,
      "Hello from the SAA-4622 first-open flow"
    );
    const firstRequests = await waitForFixtureRequest(baselineFirst);
    const firstRequest = firstRequests[firstRequests.length - 1];
    expect(firstRequest.model).toBe(MODEL);
    expect(firstRequest.authorized).toBe(true);
    expect(firstRequest.userText).toContain(
      "Hello from the SAA-4622 first-open flow"
    );
    const firstAssistant = page
      .locator(".agent-chat__message--assistant")
      .filter({ hasText: "Fixture completion OK" })
      .last();
    await expect(firstAssistant).toBeVisible({ timeout: 30_000 });
    await expect(firstAssistant).toContainText(
      "Hello from the SAA-4622 first-open flow"
    );
    await shot(page, "03-first-session-chat-response.png");

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/chat\/[^/?#]+/, { timeout: 30_000 });
    const reopenedSessionId = new URL(page.url()).pathname
      .split("/")
      .filter(Boolean)
      .pop();
    expect(reopenedSessionId, "reopened session id").toBeTruthy();
    expect(reopenedSessionId).not.toBe(firstSessionId);
    await expect
      .poll(
        async () =>
          (
            await apiJson<Array<Record<string, unknown>>>(
              request,
              "GET",
              "/sessions"
            )
          ).length
      )
      .toBe(2);
    await expect(
      page.locator('[data-testid="first-provider-screen"]')
    ).toHaveCount(0);
    await expect(page.locator('[data-testid="chat-composer-provider"]')).toHaveAttribute(
      "data-provider",
      "pdm.ai"
    );
    await expect(page.locator('[data-testid="chat-composer-model"]')).toHaveAttribute(
      "data-model",
      MODEL
    );
    const input = page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea").first();
    await expect(input).toBeVisible({ timeout: 30_000 });
    await shot(page, "04-reopened-new-session-chat.png");

    const baselineSecond = (await readFixtureRequests()).length;
    await sendComposerMessage(
      page,
      "Second message after reopening the root route"
    );
    const secondRequests = await waitForFixtureRequest(baselineSecond);
    const secondRequest = secondRequests[secondRequests.length - 1];
    expect(secondRequest.model).toBe(MODEL);
    expect(secondRequest.authorized).toBe(true);
    const secondAssistant = page
      .locator(".agent-chat__message--assistant")
      .filter({ hasText: "Fixture completion OK" })
      .last();
    await expect(secondAssistant).toBeVisible({ timeout: 30_000 });
    await expect(secondAssistant).toContainText(
      "Second message after reopening the root route"
    );
    await shot(page, "05-reopened-session-chat-response.png");

    expect.soft(pageErrors, "page errors").toEqual([]);
  });

  test("steps 3-5: project creation, workspace creation, explorer previews", async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) =>
      pageErrors.push(`${error.name}: ${error.message}`)
    );
    await initPage(page);

    await page.goto("/projects", { waitUntil: "domcontentloaded" });
    await expect(page.locator("ngx-decaf-harness-projects-page")).toBeVisible({
      timeout: 30_000,
    });
    const newProjectButton = page
      .locator('[data-testid="projects-new"]')
      .or(page.locator(".harness-projects__state button"))
      .first();
    await expect(newProjectButton).toBeVisible({ timeout: 30_000 });
    await newProjectButton.click();
    const projectForm = page.locator('[data-testid="project-form"]');
    await expect(projectForm).toBeVisible();
    await page.locator('[data-testid="project-form-name"] input').fill(PROJECT_NAME);
    await page.locator('[data-testid="project-form-key"] input').fill(PROJECT_KEY);
    await page
      .locator('[data-testid="project-form-description"] textarea')
      .fill(PROJECT_DESCRIPTION);
    await page
      .locator('[data-testid="project-form-branch"] input')
      .fill(PROJECT_BRANCH);
    const visibilitySelect = page.locator(
      '[data-testid="project-form-visibility"]',
    );
    await visibilitySelect.locator('[role="combobox"]').click();
    await visibilitySelect
      .locator('[role="option"]', { hasText: /private/i })
      .click();
    await shot(page, "06-project-form.png");
    await page.locator('[data-testid="project-form-save"] button').click();
    await expect(projectForm).toHaveCount(0, { timeout: 30_000 });
    await expect(
      page.locator('[data-testid^="project-card-"]').filter({ hasText: PROJECT_NAME })
    ).toBeVisible();
    await expect(page.locator('[data-testid="projects-new"]')).toBeVisible();
    await shot(page, "07-project-created.png");

    const projects = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      "/projects"
    );
    const createdProject = projects.find(
      (project) => project["key"] === PROJECT_KEY
    );
    expect(createdProject, "created project persisted via POST /projects").toBeTruthy();
    if (!createdProject) throw new Error("project was not persisted");
    expect(createdProject["name"]).toBe(PROJECT_NAME);
    expect(createdProject["description"]).toBe(PROJECT_DESCRIPTION);
    expect(createdProject["defaultBranch"]).toBe(PROJECT_BRANCH);
    expect(createdProject["visibility"]).toBe("private");
    const projectId = String(createdProject["id"]);

    const workspacePath = realpathSync(WORKSPACE_ROOT);
    await page.goto("/workspaces", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('[data-testid="new-workspace-open"]').click();
    const workspaceForm = page.locator('[data-testid="new-workspace-form"]');
    await expect(workspaceForm).toBeVisible();
    await page.locator('[data-testid="new-workspace-path"] input').fill(workspacePath);
    await page.locator('[data-testid="new-workspace-title"] input').fill(WORKSPACE_TITLE);
    const projectSelect = page.locator('[data-testid="new-workspace-project"]');
    await projectSelect.locator('[role="combobox"]').click();
    const projectOption = projectSelect.locator('[role="option"]', {
      hasText: `${PROJECT_NAME} (${PROJECT_KEY})`,
    });
    await expect(projectOption).toHaveCount(1, { timeout: 15_000 });
    await projectOption.click();
    await shot(page, "08-workspace-form.png");
    await page.locator('[data-testid="new-workspace-submit"] button').click();
    await expect(
      page.locator('[data-testid="new-workspace-success"]')
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-testid="new-workspace-error"]')).toHaveCount(0);

    const workspaces = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      "/workspaces"
    );
    const createdWorkspace = workspaces.find(
      (workspace) => workspace["path"] === workspacePath
    );
    expect(createdWorkspace, "workspace path is the real temp folder").toBeTruthy();
    if (!createdWorkspace) throw new Error("workspace was not persisted");
    expect(createdWorkspace["title"]).toBe(WORKSPACE_TITLE);
    const workspaceId = String(createdWorkspace["workspaceId"]);
    const projectAfterAssign = await apiJson<Record<string, unknown>>(
      request,
      "GET",
      `/projects/${projectId}`
    );
    expect(projectAfterAssign["workspaceId"]).toBe(workspaceId);
    const workspaceProjects = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      `/workspaces/${workspaceId}/projects`
    );
    expect(workspaceProjects.map((project) => project["id"])).toContain(projectId);

    await expect(
      page.locator(`[data-testid="workspace-${workspaceId}"]`)
    ).toBeVisible();
    await selectWorkspaceRoot(page, workspaceId);
    await expect(entryButton(page, "README.md")).toBeVisible({ timeout: 20_000 });
    await expect(entryButton(page, "notes.txt")).toBeVisible();
    await expect(entryButton(page, "image.png")).toBeVisible();
    await expect(entryButton(page, "src")).toBeVisible();
    await expect(entryButton(page, "docs")).toBeVisible();
    await shot(page, "09-workspace-explorer-root.png");
    await auditAxe(
      page,
      '[data-testid="workspaces-page"]',
      "workspace-explorer-root"
    );

    await entryButton(page, "docs").click();
    await expect(
      page.locator(".harness-workspaces__files .harness-workspaces__path")
    ).toContainText("docs");
    await expect(entryButton(page, "guide.md")).toBeVisible();
    await openWorkspaceFile(page, "guide.md", "docs/guide.md", "read");
    await expect(
      page.locator(".harness-workspaces__editor-surface")
    ).toContainText("Nested markdown guide");
    await shot(page, "10-explorer-folder-navigation.png");

    await selectWorkspaceRoot(page, workspaceId);
    await openWorkspaceFile(page, "notes.txt", "notes.txt", "read");
    await expect(
      page.locator(".harness-workspaces__editor-surface")
    ).toContainText("SAA-4622 plain text note");
    await shot(page, "11-explorer-text-preview.png");
    await auditAxe(
      page,
      '[data-testid="workspaces-page"]',
      "workspace-explorer-text-preview"
    );

    await selectWorkspaceRoot(page, workspaceId);
    await entryButton(page, "src").click();
    await expect(entryButton(page, "app.ts")).toBeVisible();
    await openWorkspaceFile(page, "app.ts", "src/app.ts", "read");
    await expect(
      page.locator(".harness-workspaces__editor-surface")
    ).toContainText("SAA-4622 code file");
    await shot(page, "12-explorer-code-preview.png");
    await auditAxe(
      page,
      '[data-testid="workspaces-page"]',
      "workspace-explorer-code-preview"
    );

    await selectWorkspaceRoot(page, workspaceId);
    await openWorkspaceFile(page, "README.md", "README.md", "read");
    const markdownLoaded = await waitUntil(async () =>
      (
        await page
          .locator(".harness-workspaces__editor-surface")
          .innerText()
      ).includes("SAA-4622 Workspace README")
    );
    await shot(page, "13-explorer-markdown-preview.png");
    await auditAxe(
      page,
      '[data-testid="workspaces-page"]',
      "workspace-explorer-markdown-preview"
    );
    expect
      .soft(markdownLoaded, "README.md preview content loaded in the explorer")
      .toBe(true);
    const headingCount = await page
      .locator(".harness-workspaces__editor-surface h1")
      .count();
    const headingText =
      headingCount > 0
        ? (
            await page
              .locator(".harness-workspaces__editor-surface h1")
              .first()
              .textContent()
          )?.trim() ?? null
        : null;
    expect
      .soft(
        headingText,
        "workspace explorer renders README.md as markdown (h1) instead of raw text"
      )
      .toBe("SAA-4622 Workspace README");
    expect
      .soft(
        await page.locator(".harness-workspaces__editor-surface").innerText(),
        "workspace explorer README preview shows real markdown content"
      )
      .toContain("AMBER-HERON-7421");

    await selectWorkspaceRoot(page, workspaceId);
    const imageResponse = await openWorkspaceFile(
      page,
      "image.png",
      "image.png",
      "raw"
    );
    expect(imageResponse.headers()["content-type"] ?? "").toContain("image/png");
    let imageWidth = 0;
    await waitUntil(async () => {
      const img = page.locator(".harness-workspaces__editor-surface img").first();
      if ((await img.count()) === 0) return false;
      imageWidth = await img.evaluate(
        (element) => (element as HTMLImageElement).naturalWidth
      );
      return imageWidth > 0;
    }, 6_000);
    await shot(page, "14-explorer-image-preview.png");
    await auditAxe(
      page,
      '[data-testid="workspaces-page"]',
      "workspace-explorer-image-preview"
    );
    expect
      .soft(
        imageWidth,
        "workspace explorer renders the PNG image with naturalWidth > 0"
      )
      .toBeGreaterThan(0);

    expect.soft(pageErrors, "page errors").toEqual([]);
  });

  test("step 6: workspace session, sidebar previews, @ file reference -> agent describes file", async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) =>
      pageErrors.push(`${error.name}: ${error.message}`)
    );
    await initPage(page);

    const providers = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      "/providers"
    );
    if (!providers.some((provider) => provider["id"] === "pdm.ai")) {
      await apiJson(request, "POST", "/providers", {
        id: "pdm.ai",
        label: "pdm.ai",
        baseUrl: HTTPS_BASE,
        models: [MODEL],
        defaultModel: MODEL,
        enabled: true,
        apiKey: SYNTHETIC_API_KEY,
      });
    }
    let defaultSelection: { provider?: string; model?: string } | null;
    try {
      defaultSelection = await apiJson<{ provider?: string; model?: string }>(
        request,
        "GET",
        "/providers/default"
      );
    } catch {
      defaultSelection = null;
    }
    if (
      !defaultSelection ||
      defaultSelection.provider !== "pdm.ai" ||
      defaultSelection.model !== MODEL
    ) {
      await apiJson(request, "PUT", "/providers/default", {
        provider: "pdm.ai",
        model: MODEL,
      });
    }

    const projects = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      "/projects"
    );
    let project = projects.find((candidate) => candidate["key"] === PROJECT_KEY);
    if (!project) {
      project = await apiJson<Record<string, unknown>>(
        request,
        "POST",
        "/projects",
        {
          name: PROJECT_NAME,
          key: PROJECT_KEY,
          description: PROJECT_DESCRIPTION,
          defaultBranch: PROJECT_BRANCH,
          visibility: "private",
        }
      );
    }
    const projectId = String(project["id"]);

    const workspacePath = realpathSync(WORKSPACE_ROOT);
    const workspaces = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      "/workspaces"
    );
    let workspace = workspaces.find(
      (candidate) =>
        candidate["path"] === workspacePath ||
        (() => {
          try {
            return realpathSync(String(candidate["path"])) === workspacePath;
          } catch {
            return false;
          }
        })()
    );
    if (!workspace) {
      const created = await apiJson<{ workspace: Record<string, unknown> }>(
        request,
        "POST",
        "/workspaces",
        { path: workspacePath, title: WORKSPACE_TITLE }
      );
      workspace = created.workspace;
    }
    const workspaceId = String(workspace["workspaceId"]);
    if (project["workspaceId"] !== workspaceId) {
      await apiJson(request, "PUT", `/projects/${projectId}/workspaces`, {
        workspaceId,
        reassign: true,
      });
    }

    await page.goto("/workspaces", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible({
      timeout: 30_000,
    });
    await selectWorkspaceRoot(page, workspaceId);
    const newSessionButton = page.locator('[data-testid="workspace-new-session"]');
    await expect(newSessionButton).toBeVisible();
    await newSessionButton.click();
    await expect(page).toHaveURL(/\/chat\/[^/?#]+/, { timeout: 30_000 });
    const sessionId = new URL(page.url()).pathname.split("/").filter(Boolean).pop();
    expect(sessionId, "workspace session id").toBeTruthy();
    if (!sessionId) throw new Error("session id missing from URL");

    await expect
      .poll(async () => {
        const context = await apiJson<Record<string, unknown>>(
          request,
          "GET",
          `/sessions/${sessionId}/context`
        );
        return `${context["scope"]}:${context["workspaceId"] ?? ""}`;
      })
      .toBe(`workspace:${workspaceId}`);
    await expect(
      page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea")
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.locator('[data-testid="chat-composer-provider"]')
    ).toHaveAttribute("data-provider", "pdm.ai");
    await expect(
      page.locator('[data-testid="chat-composer-model"]')
    ).toHaveAttribute("data-model", MODEL);
    await shot(page, "15-workspace-session-chat.png");
    await auditAxe(page, "body", "workspace-session-page");

    const sidebar = page.locator("#harness-chat-sidebar");
    const sidebarToggle = page.locator(".harness-chat-page__sidebar-toggle");
    const workspaceExplorerKey = `harness.chat.explorer.workspace.${workspaceId}`;
    await expect(sidebar).toBeVisible({ timeout: 10_000 });
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true");
    expect(
      await page.evaluate(
        (key) => localStorage.getItem(key),
        workspaceExplorerKey
      )
    ).not.toBe("closed");

    await sidebar
      .locator(".harness-chat-sidebar__icon-button")
      .last()
      .click();
    await expect(sidebar).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate((key) => localStorage.getItem(key), workspaceExplorerKey)
      )
      .toBe("closed");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea").first()
    ).toBeVisible({ timeout: 30_000 });
    await expect(sidebar).toHaveCount(0);
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "false");
    await sidebarToggle.click();
    await expect(sidebar).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate((key) => localStorage.getItem(key), workspaceExplorerKey)
      )
      .toBe("open");
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true");

    await expect(sidebar.locator(".harness-file-tree__list[role=tree]")).toBeVisible({
      timeout: 30_000,
    });
    const readmeRow = sidebar.locator('.harness-file-tree__main[title="README.md"]');
    await expect(readmeRow).toBeVisible({ timeout: 20_000 });
    await readmeRow.click();
    const treePreview = sidebar.locator(".harness-file-tree__preview");
    await expect(treePreview).toBeVisible();
    await expect(
      treePreview.locator(".harness-file-tree__preview-text--markdown")
    ).toBeVisible();
    await expect(treePreview).toContainText("SAA-4622 Workspace README");
    await expect(treePreview.locator("h1")).toHaveText(
      "SAA-4622 Workspace README"
    );
    await shot(page, "16-chat-sidebar-markdown-preview.png");
    await auditAxe(
      page,
      "#harness-chat-sidebar",
      "workspace-session-sidebar-markdown-preview"
    );

    await sidebar
      .locator('.harness-file-tree__main[title="notes.txt"]')
      .click();
    await expect(
      sidebar.locator('.harness-file-tree__preview-text[data-preview-kind="text"]')
    ).toContainText("SAA-4622 plain text note");
    await sidebar
      .locator('.harness-file-tree__main[title="image.png"]')
      .click();
    const treeImage = sidebar.locator(
      'img[data-testid="file-tree-image-preview"]'
    );
    let treeImageWidth = 0;
    await waitUntil(async () => {
      if ((await treeImage.count()) === 0) return false;
      treeImageWidth = await treeImage
        .first()
        .evaluate((element) => (element as HTMLImageElement).naturalWidth);
      return treeImageWidth > 0;
    }, 6_000);
    await shot(page, "17-chat-sidebar-image-preview.png");
    expect
      .soft(
        treeImageWidth,
        "chat file tree image preview renders with naturalWidth > 0"
      )
      .toBeGreaterThan(0);

    await sidebar.locator('.harness-file-tree__main[title="src"]').click();
    await expect(
      sidebar.locator('.harness-file-tree__main[title="src/app.ts"]')
    ).toBeVisible();
    await sidebar
      .locator('.harness-file-tree__main[title="src/app.ts"]')
      .click();
    await expect(
      sidebar.locator('.harness-file-tree__preview-text[data-preview-kind="code"]')
    ).toContainText("SAA-4622 code file");

    const filesIndex = await apiJson<{
      files: Array<{ relative: string }>;
      truncated?: boolean;
    }>(request, "GET", `/files/search?sessionId=${encodeURIComponent(sessionId)}`);
    const indexedPaths = filesIndex.files.map((entry) => entry.relative);
    expect(indexedPaths).toEqual(
      expect.arrayContaining([
        "README.md",
        "notes.txt",
        "image.png",
        "src/app.ts",
        "docs/guide.md",
      ])
    );
    expect(indexedPaths).not.toContain("package.json");

    const input = page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea").first();
    await expect(input).toBeVisible();
    await input.click();
    await input.type("@");
    const picker = page.locator("[data-testid='harness-at-file-picker']");
    await expect(picker).toBeVisible({ timeout: 15_000 });
    await expect(picker.locator("[role='option']").first()).toBeVisible({
      timeout: 15_000,
    });
    const pickerNames = await picker
      .locator("[role='option'] > span:last-child")
      .allTextContents();
    expect(pickerNames).toEqual(
      expect.arrayContaining(["README.md", "notes.txt", "image.png"])
    );
    expect(pickerNames).not.toContain("package.json");
    await shot(page, "18-at-file-picker.png");

    await input.type("REA");
    await expect(input).toHaveValue("@REA");
    await expect(
      picker.locator("[role='option']", { hasText: "README.md" })
    ).toBeVisible();
    await picker
      .locator("[role='option']", { hasText: "README.md" })
      .first()
      .click();
    await expect(picker).toHaveCount(0);
    await expect(input).toHaveValue(/@README\.md/);
    await input.click();
    await input.press("End");
    await input.type(" Please describe this file.");
    await expect(input).toHaveValue(/@README\.md\s+Please describe this file\./);
    await shot(page, "19-at-file-reference-composed.png");

    const fixtureBaseline = (await readFixtureRequests()).length;
    await page.locator('[data-action="send"]:visible').first().click();
    const fixtureRequests = await waitForFixtureRequest(fixtureBaseline);
    const referenceRequest =
      [...fixtureRequests].reverse().find((entry) => entry.marker === "README.md") ??
      fixtureRequests[fixtureRequests.length - 1];
    expect(referenceRequest, "fixture received agent request").toBeTruthy();
    expect(referenceRequest.model).toBe(MODEL);
    expect(referenceRequest.authorized).toBe(true);
    expect(referenceRequest.userText).toContain("@README.md");
    expect(referenceRequest.userText).toContain(
      '<workspace-reference path="README.md" kind="file" />'
    );
    expect(referenceRequest.marker).toBe("README.md");

    const assistant = page
      .locator(".agent-chat__message--assistant")
      .filter({ hasText: "AMBER-HERON-7421" })
      .last();
    await expect(assistant).toBeVisible({ timeout: 30_000 });
    await expect(assistant).toContainText("README.md");
    await expect(assistant).toContainText("SAA-4622 Workspace README");
    await shot(page, "20-at-file-agent-response.png");

    const contextScope = page.locator('[data-testid="chat-context-scope"]');
    await expect(contextScope).toHaveValue("workspace");
    await contextScope.selectOption("none");
    await expect
      .poll(async () => {
        const context = await apiJson<Record<string, unknown>>(
          request,
          "GET",
          `/sessions/${sessionId}/context`
        );
        return context["scope"];
      })
      .toBe("none");

    await contextScope.selectOption("project");
    const projectContextSelect = page.locator(
      '[data-testid="chat-context-project"]'
    );
    await expect(projectContextSelect).toBeVisible();
    await expect(
      projectContextSelect.locator(`option[value="${projectId}"]`)
    ).toHaveCount(1);
    await projectContextSelect.selectOption(projectId);
    await expect
      .poll(async () => {
        const context = await apiJson<Record<string, unknown>>(
          request,
          "GET",
          `/sessions/${sessionId}/context`
        );
        return `${context["scope"]}:${context["projectId"] ?? ""}`;
      })
      .toBe(`project:${projectId}`);
    await shot(page, "21-session-context-project.png");

    await contextScope.selectOption("workspace");
    const workspaceContextSelect = page.locator(
      '[data-testid="chat-context-workspace"]'
    );
    await expect(workspaceContextSelect).toBeVisible();
    await expect(
      workspaceContextSelect.locator(`option[value="${workspaceId}"]`)
    ).toHaveCount(1);
    await workspaceContextSelect.selectOption(workspaceId);
    await expect
      .poll(async () => {
        const context = await apiJson<Record<string, unknown>>(
          request,
          "GET",
          `/sessions/${sessionId}/context`
        );
        return `${context["scope"]}:${context["workspaceId"] ?? ""}`;
      })
      .toBe(`workspace:${workspaceId}`);
    await shot(page, "22-session-context-workspace.png");

    expect.soft(pageErrors, "page errors").toEqual([]);
  });

  test("layout-report N9/N11: workspace draft reuse isolation and general explorer persistence", async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) =>
      pageErrors.push(`${error.name}: ${error.message}`)
    );
    await initPage(page);

    const providers = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      "/providers"
    );
    if (!providers.some((provider) => provider["id"] === "pdm.ai")) {
      await apiJson(request, "POST", "/providers", {
        id: "pdm.ai",
        label: "pdm.ai",
        baseUrl: HTTPS_BASE,
        models: [MODEL],
        defaultModel: MODEL,
        enabled: true,
        apiKey: SYNTHETIC_API_KEY,
      });
    }
    const defaultSelection = await apiJson<{
      provider?: string;
      model?: string;
    }>(request, "GET", "/providers/default").catch(() => null);
    if (
      !defaultSelection ||
      defaultSelection.provider !== "pdm.ai" ||
      defaultSelection.model !== MODEL
    ) {
      await apiJson(request, "PUT", "/providers/default", {
        provider: "pdm.ai",
        model: MODEL,
      });
    }

    const workspacePath = realpathSync(WORKSPACE_ROOT);
    const workspaces = await apiJson<Array<Record<string, unknown>>>(
      request,
      "GET",
      "/workspaces"
    );
    let workspace = workspaces.find(
      (candidate) => candidate["path"] === workspacePath
    );
    if (!workspace) {
      const created = await apiJson<{ workspace: Record<string, unknown> }>(
        request,
        "POST",
        "/workspaces",
        { path: workspacePath, title: WORKSPACE_TITLE }
      );
      workspace = created.workspace;
    }
    const workspaceId = String(workspace?.["workspaceId"] ?? "");
    expect(workspaceId).toBeTruthy();

    const sessionIds = async (): Promise<string[]> =>
      (
        await apiJson<Array<Record<string, unknown>>>(
          request,
          "GET",
          "/sessions"
        )
      ).map((session) => String(session["sessionId"]));

    await page.goto(`/chat?workspaceId=${encodeURIComponent(workspaceId)}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(/\/chat\/[^/?#]+/, { timeout: 30_000 });
    const workspaceDraftId = new URL(page.url()).pathname
      .split("/")
      .filter(Boolean)
      .pop();
    expect(workspaceDraftId).toBeTruthy();
    if (!workspaceDraftId) throw new Error("workspace draft id missing");
    const afterWorkspaceDraft = await sessionIds();
    expect(afterWorkspaceDraft).toContain(workspaceDraftId);
    const workspaceDraft = await apiJson<Record<string, unknown>>(
      request,
      "GET",
      `/sessions/${workspaceDraftId}`
    );
    expect(workspaceDraft["workspaceId"]).toBe(workspaceId);
    const workspaceDraftCount = afterWorkspaceDraft.length;

    await page.goto(`/chat?workspaceId=${encodeURIComponent(workspaceId)}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(
      new RegExp(`/chat/${workspaceDraftId}$`),
      { timeout: 30_000 }
    );
    await expect
      .poll(async () => (await sessionIds()).length)
      .toBe(workspaceDraftCount);

    await page.goto("/chat", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/chat\/[^/?#]+/, { timeout: 30_000 });
    const generalDraftId = new URL(page.url()).pathname
      .split("/")
      .filter(Boolean)
      .pop();
    expect(generalDraftId).toBeTruthy();
    expect(generalDraftId).not.toBe(workspaceDraftId);
    if (!generalDraftId) throw new Error("general draft id missing");
    await expect
      .poll(async () => (await sessionIds()).length)
      .toBe(workspaceDraftCount + 1);

    await page.goto("/chat", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(
      new RegExp(`/chat/${generalDraftId}$`),
      { timeout: 30_000 }
    );
    await page.goto("/not-a-real-harness-route", {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(
      new RegExp(`/chat/${generalDraftId}$`),
      { timeout: 30_000 }
    );
    await expect
      .poll(async () => (await sessionIds()).length)
      .toBe(workspaceDraftCount + 1);

    await page.goto(`/chat?workspaceId=${encodeURIComponent(workspaceId)}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(
      new RegExp(`/chat/${workspaceDraftId}$`),
      { timeout: 30_000 }
    );
    await expect
      .poll(async () => (await sessionIds()).length)
      .toBe(workspaceDraftCount + 1);

    await page.goto(`/chat/${generalDraftId}`, {
      waitUntil: "domcontentloaded",
    });
    const sidebar = page.locator("#harness-chat-sidebar");
    const sidebarToggle = page.locator(".harness-chat-page__sidebar-toggle");
    await expect(
      page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea").first()
    ).toBeVisible({ timeout: 30_000 });
    await expect(sidebar).toHaveCount(0);
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "false");
    expect(
      await page.evaluate(() =>
        localStorage.getItem("harness.chat.explorer.general")
      )
    ).not.toBe("open");

    await sidebarToggle.click();
    await expect(sidebar).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() =>
          localStorage.getItem("harness.chat.explorer.general")
        )
      )
      .toBe("open");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea").first()
    ).toBeVisible({ timeout: 30_000 });
    await expect(sidebar).toBeVisible();
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true");

    expect.soft(pageErrors, "page errors").toEqual([]);
  });
});
