// SAA-3560 P6: boot chapter.
//
// Runs against the configured system booted by `npm run start` (real for-nest
// API on :3080 and the live `ng serve` client on :4210). Proves API + web boot,
// first paint, navigation, and the command palette, then records the B5
// pure-registry status without weakening it: the working tree carries local
// `@decaf-ts/harness-*` symlinks, so this is a configured-system boot, not a
// pure-registry `npm ci` boot (D-P5, owning milestone P5).

import { mkdir } from "node:fs/promises";
import { lstatSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const WEB = "http://127.0.0.1:4210";
const API = "http://127.0.0.1:3080";
const SCREENSHOT_DIR = resolve(process.cwd(), "workdocs/screenshots/phase2-p6/boot");

/**
 * Optional plugin surfaces that used to be probed unconditionally on `/chat`
 * (D-P6-A/B, repaired on SAA-3564). Each entry names the endpoint that must not
 * be requested while its plugin is disabled.
 */
const OPTIONAL_PLUGIN_SURFACES = [
  {
    id: "terminal",
    packageName: "@decaf-ts/harness-terminal",
    endpoint: "/terminal/interactions",
  },
  {
    id: "files",
    packageName: "@decaf-ts/harness-files",
    endpoint: "/files/settings",
  },
] as const;

/** The subset of `GET /plugins` this chapter relies on. */
interface PluginStatusLike {
  readonly id?: string;
  readonly name?: string;
  readonly enabled?: boolean;
  readonly error?: string;
}

/**
 * Whether `GET /plugins` reports a plugin as installed, enabled and healthy.
 *
 * Matches the manifest id (`terminal`/`files`), the package name
 * (`@decaf-ts/harness-terminal`/`@decaf-ts/harness-files`), and the manifest id
 * as a package suffix so both server shapes are understood. A missing status
 * means the plugin is not installed, which counts as disabled.
 */
function optionalPluginEnabled(
  statuses: readonly PluginStatusLike[],
  plugin: (typeof OPTIONAL_PLUGIN_SURFACES)[number],
): boolean {
  const match = statuses.find((status) =>
    [status.id, status.name].some(
      (token): boolean =>
        typeof token === "string" &&
        (token === plugin.id ||
          token === plugin.packageName ||
          token.endsWith(`/${plugin.id}`) ||
          token.endsWith(`-${plugin.id}`)),
    ),
  );
  return Boolean(match && match.enabled && !match.error);
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
  });
}

function harnessSymlinks(): string[] {
  const root = resolve(process.cwd(), "node_modules/@decaf-ts");
  const found: string[] = [];
  for (const entry of readdirSync(root)) {
    if (!entry.startsWith("harness-")) continue;
    const path = resolve(root, entry);
    try {
      if (lstatSync(path).isSymbolicLink()) found.push(entry);
    } catch {
      // ignore unreadable entries
    }
  }
  return found.sort();
}

test.describe("configured-system boot", () => {
  test("B2: API and web answer 200 after boot", async ({ page, request }) => {
    const api = await request.get(`${API}/sessions`);
    expect(api.status()).toBe(200);

    const web = await request.get(`${WEB}/`);
    expect(web.status()).toBe(200);

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });
    await screenshot(page, "01-api-web-up");
  });

  test("B3: first paint renders the shell with no uncaught errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failed: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("response", (response) => {
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });
    await expect(page.locator('[data-testid="harness-main"]')).toBeVisible();
    await expect(page.locator("ngx-decaf-harness-rail")).toBeVisible();

    await screenshot(page, "02-first-paint");
    expect(pageErrors, `uncaught page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    // D-P6-A/B repair (SAA-3564) removed the optional-plugin 404s, so the boot
    // chapter is strict again: any `>=400` response fails and console errors
    // must be exactly zero. No KNOWN_OPTIONAL_404 carve-out.
    expect(failed, `failed responses: ${failed.join(" | ")}`).toEqual([]);
    expect(
      consoleErrors,
      `console errors:\n${consoleErrors.map((entry) => `- ${entry}`).join("\n")}`,
    ).toEqual([]);
  });

  test("B3 regression D-P6-A/B: /chat skips disabled optional-plugin endpoints with zero console errors", async ({
    page,
    request,
  }) => {
    // Derive the expectation from the live plugin inventory instead of
    // hard-coding "disabled", so this stays valid when a plugin is enabled.
    const pluginResponse = await request.get(`${API}/plugins`);
    expect(pluginResponse.status(), "GET /plugins").toBe(200);
    const statuses = (await pluginResponse.json()) as PluginStatusLike[];
    const surfaces = OPTIONAL_PLUGIN_SURFACES.map((plugin) => ({
      ...plugin,
      enabled: optionalPluginEnabled(statuses, plugin),
    }));

    const responses: { status: number; url: string }[] = [];
    const consoleErrors: { text: string; url: string }[] = [];
    const pageErrors: string[] = [];
    page.on("response", (response) => {
      responses.push({ status: response.status(), url: response.url() });
    });
    page.on("console", (message) => {
      if (message.type() === "error") {
        // Resource 404s carry their URL in the console message location, not
        // in the message text.
        consoleErrors.push({ text: message.text(), url: message.location().url });
      }
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));

    // The gating read is `GET /plugins`; wait for it to settle before sizing
    // the request/error window on the downstream optional surfaces.
    const pluginsFetched = page
      .waitForResponse(
        (response) =>
          response.url().startsWith(`${API}/plugins`) &&
          new URL(response.url()).pathname === "/plugins",
        { timeout: 30_000 },
      )
      .catch(() => null);

    await page.goto("/chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });
    await expect(page.locator(".harness-chat-page__composer")).toBeVisible();
    await pluginsFetched;
    // The plugin-catalog SSE stream stays open, so `networkidle` never settles;
    // give deferred session/plugin work a bounded window to surface requests.
    await page.waitForTimeout(2_000);

    const requestUrls = responses.map((entry) => entry.url);
    const failed = responses
      .filter((entry) => entry.status >= 400)
      .map((entry) => `${entry.status} ${entry.url}`);

    expect(pageErrors, `uncaught page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    // Strict zero failed responses and zero console errors (req 1 holds here).
    expect(failed, `failed responses: ${failed.join(" | ")}`).toEqual([]);
    expect(
      consoleErrors.map((entry) => entry.text),
      `console errors:\n${consoleErrors
        .map((entry) => `- ${entry.text} (${entry.url})`)
        .join("\n")}`,
    ).toEqual([]);

    for (const plugin of surfaces) {
      const endpointRequests = requestUrls.filter((url) =>
        url.includes(plugin.endpoint),
      );
      const endpointErrors = consoleErrors.filter(
        (entry) =>
          entry.url.includes(plugin.endpoint) ||
          entry.text.includes(plugin.endpoint),
      );
      const endpointFailures = failed.filter((entry) =>
        entry.includes(plugin.endpoint),
      );

      if (plugin.enabled) {
        // Enabled plugin: the request may legitimately be issued, but it must
        // not fail if it is.
        expect(
          endpointFailures,
          `${plugin.id} is enabled but ${plugin.endpoint} failed`,
        ).toEqual([]);
      } else {
        expect(
          endpointRequests,
          `${plugin.id} is disabled: ${plugin.endpoint} must not be requested`,
        ).toEqual([]);
        expect(
          endpointErrors,
          `${plugin.id} is disabled: no console error for ${plugin.endpoint}`,
        ).toEqual([]);
      }
    }

    await screenshot(page, "06-chat-without-optional-plugin-calls");
  });

  test("B4: navigation reaches core destinations", async ({ page }) => {
    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });
    await expect(page.locator(".harness-settings-page")).toBeVisible();

    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await expect(page.locator("ngx-harness-plugins-page")).toBeVisible();
    await screenshot(page, "03-navigation");
  });

  test("B4: command palette opens from the keyboard", async ({ page }) => {
    await page.goto("/chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });

    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Control+K");

    await expect(page.locator("ngx-decaf-harness-command-palette")).toBeVisible();
    await screenshot(page, "04-palette");
  });

  test("B5: configured boot carries local symlinks (D-P5 flag)", async ({ page }) => {
    test.info().annotations.push({
      type: "defect",
      description:
        "D-P5: pure-registry boot still needs harness-plugin-sdk 0.3.1 (redactSecrets) and the for-angular next release; the working tree carries local @decaf-ts/harness-* symlinks.",
    });

    const symlinks = harnessSymlinks();
    expect(symlinks.length).toBeGreaterThan(0);

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });
    await screenshot(page, "05-published-boot");
  });
});
