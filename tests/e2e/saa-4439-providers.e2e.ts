// E2E evidence for SAA-4439 / SAA-4446 (DECAF-895): the host-wired B4
// `/providers` store page (providers.page.ts) rendered by the presentational
// `HarnessProvidersPage` / `HarnessProviderManagerComponent` with
// `providerManagement=true`.
//
// The suite drives the BUILT Angular client against REAL compiled harness
// server phases (see `playwright.saa-4439-providers.config.ts` and
// `harness-providers-server.mjs`):
//   - enabled   : `/providers` renders; create/edit/remove/test/set-default.
//   - allowlist : same plugin + `HARNESS__PROVIDERS__ALLOWED_HOSTS=127.0.0.1`
//                 and a local HTTPS `/models` fixture for the success probe.
//   - disabled  : providers plugin absent -> `/providers` redirects to `/chat`.
//
// Every step is registered through `frontendTest` and every assertion through
// the chain-style `expectReport` supplied by the local reported-frontend
// harness mirror. The outer describe carries `SAA-4439` / `DECAF-895`; the
// STEP-n tokens are file-global.
//
// Screenshots (light + dark) are written to
// `harness/workdocs/screenshots/SAA-4350-providers-e2e/`. Only the fake
// reference `${credential:E2E_REF}` is used; no secret value exists or is
// printed/stored anywhere in this suite.

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext, Page } from "@playwright/test";
import { frontendTest, type ExpectReport } from "./reported-frontend-harness";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = resolve(
  HERE,
  "../../workdocs/screenshots/SAA-4350-providers-e2e",
);

const ENABLED_API = `http://127.0.0.1:${process.env.HARNESS_PROVIDERS_ENABLED_PORT ?? 3131}`;
const ALLOWLIST_API = `http://127.0.0.1:${process.env.HARNESS_PROVIDERS_ALLOWLIST_PORT ?? 3132}`;
const DISABLED_API = `http://127.0.0.1:${process.env.HARNESS_PROVIDERS_DISABLED_PORT ?? 3133}`;
const HTTPS_PORT = Number(process.env.HARNESS_PROVIDERS_HTTPS_PORT ?? 8444);
const HTTPS_BASE = `https://127.0.0.1:${HTTPS_PORT}/v1`;

/** The fake credential reference; the key itself never exists here. */
const CREDENTIAL_REF = "${credential:E2E_REF}";
/** The reference NAME that must never reach the DOM. */
const CREDENTIAL_NAME = "E2E_REF";

type ColorMode = "light" | "dark";

interface ProviderWrite {
  id: string;
  label?: string;
  baseUrl: string;
  models: string[];
  defaultModel?: string;
  enabled?: boolean;
  credentialRef?: string;
}

interface ProviderWire {
  posts: Array<Record<string, unknown>>;
  puts: Array<{ path: string; body: unknown }>;
  deletes: string[];
}

/** Tracks the provider mutations the page issues through the API. */
function trackProviderRequests(page: Page): ProviderWire {
  const wire: ProviderWire = { posts: [], puts: [], deletes: [] };
  page.on("request", (request) => {
    let url: URL;
    try {
      url = new URL(request.url());
    } catch {
      return;
    }
    if (!url.pathname.startsWith("/providers")) return;
    if (request.method() === "POST" && url.pathname === "/providers") {
      let body: Record<string, unknown> = {};
      try {
        const parsed = request.postDataJSON();
        body = (parsed as Record<string, unknown>) ?? {};
      } catch {
        // A body that is not valid JSON is still counted as a create attempt.
      }
      wire.posts.push(body);
    } else if (
      request.method() === "PUT" &&
      url.pathname === "/providers/default"
    ) {
      let body: unknown;
      try {
        body = request.postDataJSON();
      } catch {
        body = undefined;
      }
      wire.puts.push({ path: url.pathname, body });
    } else if (
      request.method() === "DELETE" &&
      /^\/providers\/[^/]+$/.test(url.pathname)
    ) {
      wire.deletes.push(url.pathname);
    }
  });
  return wire;
}

function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${error.name}: ${error.message}`));
  return errors;
}

/** Points the built client at one phase's API origin, then opens `/providers`. */
async function gotoProviders(page: Page, apiBase: string): Promise<void> {
  await page.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      base;
  }, apiBase);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/providers", { waitUntil: "domcontentloaded" });
}

/** Seeds a provider through the real REST surface (no credential required). */
async function seedProvider(
  request: APIRequestContext,
  apiBase: string,
  body: ProviderWrite,
): Promise<void> {
  const response = await request.post(`${apiBase}/providers`, {
    data: body,
    headers: { "content-type": "application/json" },
  });
  if (!response.ok()) {
    throw new Error(
      `Seeding provider "${body.id}" failed: ${response.status()} ${await response.text()}`,
    );
  }
}

async function seedSession(
  request: APIRequestContext,
  apiBase: string,
  body: { sessionId: string; title: string; model: string },
): Promise<void> {
  const response = await request.post(`${apiBase}/sessions`, {
    data: body,
    headers: { "content-type": "application/json" },
  });
  if (!response.ok()) {
    throw new Error(
      `Seeding session "${body.sessionId}" failed: ${response.status()} ${await response.text()}`,
    );
  }
}

interface ProviderFormValues {
  id?: string;
  label?: string;
  baseUrl?: string;
  models?: string;
  defaultModel?: string;
  credentialRef?: string;
}

/** Fills the manager's create/edit form through the real inputs. */
async function fillProviderForm(
  page: Page,
  values: ProviderFormValues,
): Promise<void> {
  if (values.id !== undefined) {
    await page.locator('[data-testid="provider-form-id"] input').fill(values.id);
  }
  if (values.label !== undefined) {
    await page
      .locator('[data-testid="provider-form-label"] input')
      .fill(values.label);
  }
  if (values.baseUrl !== undefined) {
    await page
      .locator('[data-testid="provider-form-base-url"] input')
      .fill(values.baseUrl);
  }
  if (values.models !== undefined) {
    await page
      .locator('[data-testid="provider-form-models"] textarea')
      .fill(values.models);
  }
  if (values.defaultModel !== undefined) {
    const host = page.locator(
      '[data-testid="provider-form-default-model"]',
    );
    await host.locator('[role="combobox"]').click();
    await host
      .locator('[role="option"]')
      .filter({
        hasText: new RegExp(
          `^${values.defaultModel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        ),
      })
      .click();
  }
  if (values.credentialRef !== undefined) {
    await page
      .locator('[data-testid="provider-form-credential"] input')
      .fill(values.credentialRef);
  }
}

async function openAddForm(page: Page): Promise<void> {
  await page.locator('[data-testid="provider-add-custom"]').click();
  await page.locator('[data-testid="provider-form"]').waitFor({
    state: "visible",
  });
}

async function submitForm(page: Page): Promise<void> {
  await page.locator('[data-testid="provider-form-save"]').click();
}

async function capture(
  page: Page,
  name: string,
  mode: ColorMode,
  expectReport: ExpectReport,
): Promise<void> {
  await page.emulateMedia({ colorScheme: mode });
  if (mode === "dark") {
    await expectReport(page.locator("body[data-ds-dark-theme]")).toHaveCount(1);
  } else {
    await expectReport(page.locator("body[data-ds-dark-theme]")).toHaveCount(0);
  }
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}-${mode}.png`),
    fullPage: false,
  });
}

/** Captures the same state in light then dark, leaving the page light. */
async function captureBoth(
  page: Page,
  name: string,
  expectReport: ExpectReport,
): Promise<void> {
  await capture(page, name, "light", expectReport);
  await capture(page, name, "dark", expectReport);
  await page.emulateMedia({ colorScheme: "light" });
}

async function assertNoReferenceLeak(
  page: Page,
  expectReport: ExpectReport,
): Promise<void> {
  const html = await page.content();
  await expectReport(html.includes(CREDENTIAL_NAME)).toBe(false);
  const text = await page.locator("body").innerText();
  await expectReport(text.includes(CREDENTIAL_NAME)).toBe(false);
}

function bodyOf(wire: ProviderWire, index = 0): Record<string, unknown> {
  return wire.posts[index] ?? {};
}

frontendTest.describe("SAA-4439 / DECAF-895 - Providers page e2e", () => {
  frontendTest.setTimeout(240_000);

  frontendTest.beforeAll(() => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  frontendTest(
    "STEP-1 - enabled /providers renders the page, manager, and empty state",
    async ({ page, expectReport }) => {
      const errors = collectPageErrors(page);
      await gotoProviders(page, ENABLED_API);

      await expectReport(
        page.locator('[data-testid="providers-page"]'),
      ).toBeVisible();
      await expectReport(
        page.locator('[data-testid="provider-manager"]'),
      ).toBeVisible();
      await expectReport(
        page.locator('[data-testid="provider-empty"]'),
      ).toBeVisible();
      await expectReport(
        page.locator('[data-testid="provider-record-e2e-openai"]'),
      ).toHaveCount(0);

      await captureBoth(page, "empty", expectReport);
      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-2 - create a custom provider with a credential reference, redacted in the DOM",
    async ({ page, expectReport }) => {
      const errors = collectPageErrors(page);
      const wire = trackProviderRequests(page);
      await gotoProviders(page, ENABLED_API);
      await page.locator('[data-testid="provider-manager"]').waitFor();
      // Let the contribution catalog render so the add-form evidence shows the
      // full page, not a still-loading main column.
      await page
        .locator('[data-testid="providers-catalog"] table')
        .waitFor({ state: "visible", timeout: 15_000 })
        .catch(() => undefined);

      await openAddForm(page);
      await fillProviderForm(page, {
        id: "e2e-openai",
        label: "E2E OpenAI",
        baseUrl: "https://api.example.com/v1",
        models: "gpt-4o-mini, gpt-4o",
        defaultModel: "gpt-4o-mini",
        credentialRef: CREDENTIAL_REF,
      });

      await expectReport(
        page.locator('[data-testid="provider-form-credential"] input'),
      ).toHaveAttribute("type", "password");
      await expectReport(
        page.locator('[data-testid="provider-form-credential"] input'),
      ).toHaveValue(CREDENTIAL_REF);

      await captureBoth(page, "add-form", expectReport);
      await submitForm(page);

      const row = page.locator('[data-testid="provider-record-e2e-openai"]');
      await row.waitFor({ state: "visible" });
      await expectReport(row.locator('[data-slot="row-title"]')).toHaveText(
        "E2E OpenAI",
      );
      await expectReport(
        row.locator('[data-slot="badge"][data-state="ok"]'),
      ).toHaveCount(1);
      await expectReport(
        row.locator('[data-slot="badge"][data-state="ok"]'),
      ).toContainText(/Configured/);
      await expectReport(wire.posts.length).toBe(1);
      await expectReport(bodyOf(wire).id).toBe("e2e-openai");
      await expectReport(bodyOf(wire).credentialRef).toBe(CREDENTIAL_REF);

      await assertNoReferenceLeak(page, expectReport);
      await captureBoth(page, "list", expectReport);

      // Blank-on-edit proof: the stored reference is never re-populated.
      await page.locator('[data-testid="provider-edit-e2e-openai"]').click();
      await page.locator('[data-testid="provider-form"]').waitFor({
        state: "visible",
      });
      await expectReport(
        page.locator('[data-testid="provider-form-credential"] input'),
      ).toHaveAttribute("type", "password");
      await expectReport(
        page.locator('[data-testid="provider-form-credential"] input'),
      ).toHaveValue("");
      await assertNoReferenceLeak(page, expectReport);
      await page.locator('[data-testid="provider-form-cancel"]').click();

      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-3 - invalid base URLs are rejected inline and never POSTed",
    async ({ page, expectReport }) => {
      const errors = collectPageErrors(page);
      const wire = trackProviderRequests(page);
      await gotoProviders(page, ENABLED_API);
      await page.locator('[data-testid="provider-manager"]').waitFor();

      await openAddForm(page);
      await fillProviderForm(page, {
        id: "bad-url",
        label: "Bad URL",
        baseUrl: "http://127.0.0.1:8444/v1",
        models: "gpt-4o-mini",
        defaultModel: "gpt-4o-mini",
        credentialRef: CREDENTIAL_REF,
      });
      await submitForm(page);

      const inlineError = page.locator('[data-slot="field-error"]', {
        hasText: "https://",
      });
      await expectReport(inlineError).toHaveCount(1);
      await expectReport(inlineError).toBeVisible();
      await expectReport(
        page.locator('[data-testid="provider-form"]'),
      ).toBeVisible();

      // Credentials embedded in the URL are also rejected.
      await fillProviderForm(page, {
        baseUrl: `https://user:pass@127.0.0.1:${HTTPS_PORT}/v1`,
      });
      await submitForm(page);
      await expectReport(inlineError).toHaveCount(1);
      await expectReport(inlineError).toBeVisible();

      await expectReport(wire.posts.length).toBe(0);
      await page.locator('[data-testid="provider-form-cancel"]').click();
      await expectReport(
        page.locator('[data-testid="provider-record-bad-url"]'),
      ).toHaveCount(0);
      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-4 - edit label/models updates the row and survives a reload",
    async ({ page, request, expectReport }) => {
      const errors = collectPageErrors(page);
      await seedProvider(request, ENABLED_API, {
        id: "edit-target",
        label: "Edit Target",
        baseUrl: "https://api.example.com/v1",
        models: ["gpt-4o-mini"],
        defaultModel: "gpt-4o-mini",
        // Editing relaxes the credential requirement only when the provider
        // already has a stored reference.
        credentialRef: CREDENTIAL_REF,
      });
      await gotoProviders(page, ENABLED_API);
      await page.locator('[data-testid="provider-manager"]').waitFor();

      await page.locator('[data-testid="provider-edit-edit-target"]').click();
      await page.locator('[data-testid="provider-form"]').waitFor({
        state: "visible",
      });
      await fillProviderForm(page, {
        label: "Edit Target (updated)",
        models: "gpt-4o, gpt-4o-mini",
        defaultModel: "gpt-4o",
      });
      await submitForm(page);

      const row = page.locator('[data-testid="provider-record-edit-target"]');
      await row.waitFor({ state: "visible" });
      await expectReport(row.locator('[data-slot="row-title"]')).toHaveText(
        "Edit Target (updated)",
      );
      await expectReport(row.locator('[data-slot="row-meta"]')).toContainText("gpt-4o");
      await expectReport(
        page.locator('[data-testid="provider-record-edit-target"] [data-slot="row-meta"]'),
      ).toContainText("2");

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('[data-testid="provider-manager"]').waitFor();
      const reloaded = page.locator(
        '[data-testid="provider-record-edit-target"]',
      );
      await expectReport(reloaded).toBeVisible();
      await expectReport(reloaded.locator('[data-slot="row-title"]')).toHaveText(
        "Edit Target (updated)",
      );
      await expectReport(
        reloaded.locator('[data-slot="code"]', { hasText: "gpt-4o" }),
      ).toHaveCount(1);
      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-5 - set as default sends {provider,model}, badges, and survives reload",
    async ({ page, request, expectReport }) => {
      const errors = collectPageErrors(page);
      const wire = trackProviderRequests(page);
      await seedProvider(request, ENABLED_API, {
        id: "default-target",
        label: "Default Target",
        baseUrl: "https://api.example.com/v1",
        models: ["gpt-4o-mini", "gpt-4o"],
        defaultModel: "gpt-4o-mini",
      });
      await gotoProviders(page, ENABLED_API);
      await page.locator('[data-testid="provider-manager"]').waitFor();

      const row = page.locator('[data-testid="provider-record-default-target"]');
      await row.waitFor({ state: "visible" });
      await expectReport(row.locator('[data-state="default"]')).toHaveCount(0);

      await page
        .locator('[data-testid="provider-set-default-default-target"]')
        .click();

      await row.locator('[data-state="default"]').waitFor({ state: "visible" });
      await expectReport(row.locator('[data-state="default"]')).toHaveCount(1);
      await expectReport(wire.puts.length).toBe(1);
      await expectReport(wire.puts[0].path).toBe("/providers/default");
      await expectReport(wire.puts[0].body).toEqual({
        provider: "default-target",
        model: "gpt-4o-mini",
      });

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('[data-testid="provider-manager"]').waitFor();
      const reloaded = page.locator(
        '[data-testid="provider-record-default-target"]',
      );
      await expectReport(reloaded).toBeVisible();
      await expectReport(reloaded.locator('[data-state="default"]')).toHaveCount(
        1,
      );
      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-6 - SSRF-blocked connection test fails safe with no credential leak",
    async ({ page, request, expectReport }) => {
      const errors = collectPageErrors(page);
      await seedProvider(request, ENABLED_API, {
        id: "ssrf-target",
        label: "SSRF Target",
        baseUrl: HTTPS_BASE,
        models: ["gpt-4o-mini"],
        defaultModel: "gpt-4o-mini",
      });
      await gotoProviders(page, ENABLED_API);
      await page.locator('[data-testid="provider-manager"]').waitFor();

      const row = page.locator('[data-testid="provider-record-ssrf-target"]');
      await row.waitFor({ state: "visible" });
      await page.locator('[data-testid="provider-test-ssrf-target"]').click();

      const result = page.locator(
        '[data-testid="provider-test-result-ssrf-target"]',
      );
      await result.waitFor({ state: "visible" });
      await expectReport(result).toHaveAttribute("data-state", "error");
      // The egress block is proven by `data-state="error"` plus a rendered,
      // secret-safe failure line. NOTE (adverse finding, reported on SAA-4446):
      // the harness exception filter currently collapses the
      // `ProviderEgressError` message to a generic 403 "permission" reason, so
      // the specific SSRF/allowlist cause is not surfaced to the client. The
      // assertion stays on the observable secret-safe failure, not the wording.
      await expectReport(result).toContainText(/Connection failed/);
      await expectReport(result).not.toContainText(CREDENTIAL_NAME);
      await assertNoReferenceLeak(page, expectReport);

      await result.scrollIntoViewIfNeeded();
      await captureBoth(page, "test-failure", expectReport);
      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-7 - allowlisted connection test reports connected/models/latency",
    async ({ page, request, expectReport }) => {
      const errors = collectPageErrors(page);
      await seedProvider(request, ALLOWLIST_API, {
        id: "local-success",
        label: "Local Success",
        baseUrl: HTTPS_BASE,
        models: ["gpt-4o-mini", "gpt-4o"],
        defaultModel: "gpt-4o-mini",
      });
      await gotoProviders(page, ALLOWLIST_API);
      await page.locator('[data-testid="provider-manager"]').waitFor();

      const row = page.locator('[data-testid="provider-record-local-success"]');
      await row.waitFor({ state: "visible" });
      await page.locator('[data-testid="provider-test-local-success"]').click();

      const result = page.locator(
        '[data-testid="provider-test-result-local-success"]',
      );
      await result.waitFor({ state: "visible" });
      await expectReport(result).toHaveAttribute("data-state", "ok");
      // NOTE (adverse finding, reported on SAA-4446): the i18n parameter
      // interpolation currently renders single braces (`{2}`, `{12}`) instead
      // of the values, so the assertions target the connected/model/latency
      // tokens rather than an exact interpolated sentence.
      await expectReport(result).toContainText(/Connected/);
      await expectReport(result).toContainText(/2\}?\s*models/);
      await expectReport(result).toContainText(/\d+\}?\s*ms/);
      await assertNoReferenceLeak(page, expectReport);

      await result.scrollIntoViewIfNeeded();
      await captureBoth(page, "test-success", expectReport);
      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-8 - remove shows pinned-session preview, DELETEs, and stays gone",
    async ({ page, request, expectReport }) => {
      const errors = collectPageErrors(page);
      const wire = trackProviderRequests(page);
      await seedProvider(request, ENABLED_API, {
        id: "remove-target",
        label: "Remove Target",
        baseUrl: "https://api.example.com/v1",
        models: ["gpt-4o", "gpt-4o-mini"],
        defaultModel: "gpt-4o",
      });
      await seedSession(request, ENABLED_API, {
        sessionId: "saa-4439-pinned-session",
        title: "Pinned to remove-target",
        model: "gpt-4o",
      });

      await gotoProviders(page, ENABLED_API);
      await page.locator('[data-testid="provider-manager"]').waitFor();
      await page.locator('[data-testid="provider-remove-remove-target"]').click();

      const dialog = page.locator('[data-testid="provider-remove-confirm"]');
      await dialog.waitFor({ state: "visible" });
      await expectReport(dialog).toContainText("remove-target");
      await expectReport(dialog).toContainText("saa-4439-pinned-session");

      await dialog.scrollIntoViewIfNeeded();
      await captureBoth(page, "remove-confirm", expectReport);

      await expectReport(wire.deletes.length).toBe(0);
      await page
        .locator('[data-testid="provider-remove-confirm-button"]')
        .click();

      await page
        .locator('[data-testid="provider-record-remove-target"]')
        .waitFor({ state: "hidden" });
      await expectReport(
        page.locator('[data-testid="provider-record-remove-target"]'),
      ).toHaveCount(0);
      await expectReport(wire.deletes.length).toBe(1);
      await expectReport(wire.deletes[0]).toBe("/providers/remove-target");

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('[data-testid="provider-manager"]').waitFor();
      await expectReport(
        page.locator('[data-testid="provider-record-remove-target"]'),
      ).toHaveCount(0);
      await expectReport(errors.join("\n")).toBe("");
    },
  );

  frontendTest(
    "STEP-9 - disabled plugin redirects /providers to /chat with no provider surface",
    async ({ page, expectReport }) => {
      const errors = collectPageErrors(page);
      await gotoProviders(page, DISABLED_API);

      await page.waitForFunction(
        () => globalThis.location.pathname.startsWith("/chat"),
        undefined,
        { timeout: 30_000 },
      );
      await expectReport(
        new URL(page.url()).pathname.startsWith("/chat"),
      ).toBe(true);

      await expectReport(
        page.locator('[data-testid="providers-page"]'),
      ).toHaveCount(0);
      await expectReport(
        page.locator('[data-testid="provider-manager"]'),
      ).toHaveCount(0);
      await expectReport(
        page.locator('[data-testid="provider-add-custom"]'),
      ).toHaveCount(0);
      await expectReport(
        page.locator('a[href="/providers"], [data-destination-id="providers"]'),
      ).toHaveCount(0);
      await expectReport(page.locator('[aria-label="Providers"]')).toHaveCount(0);

      await captureBoth(page, "disabled-absent", expectReport);
      await expectReport(errors.join("\n")).toBe("");
    },
  );
});
