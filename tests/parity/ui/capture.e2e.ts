/**
 * Phase-8 per-plugin dependency-free UI capture (SAA-2188 grade).
 *
 * Every capture is written only after `assertPageReady` proves the surface
 * rendered (no spinner, no loading/error marker, expected content present), and
 * the run records the capture-time text in a manifest for the post-run
 * validator. The route fixtures are intercepted so the run is hermetic.
 *
 * Run: `PARITY_CAPTURE_RUN=1 npx playwright test -c tests/parity/ui/playwright.parity.config.ts`
 */
import { test, expect, type Page, type Route } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  assertNoLoadingIndicators,
  assertPageReady,
  captureRenderedText,
} from "./readiness";

const RUN = process.env.PARITY_CAPTURE_RUN ?? "1";
const OUT = join(process.cwd(), "workdocs", "parity", "evidence", "ui", `run-${RUN}`);
const SHARED = join(OUT, "shared");
const VIEWPORT = { width: 1440, height: 900 };

interface PluginFixture {
  id: string;
  package: string;
  panelId: string;
  panelComponent: string;
}

const plugins: PluginFixture[] = JSON.parse(
  readFileSync(
    join(process.cwd(), "tests", "parity", "fixtures", "plugins.json"),
    "utf8"
  )
).plugins;

interface CaptureEntry {
  id: string;
  plugin: string;
  route: string;
  file: string;
  captured: boolean;
  capturedAt: string;
  renderedText: string;
}

const entries: CaptureEntry[] = [];
let manifestWritten = false;

function writeManifest(): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, "manifest.json"),
    `${JSON.stringify(
      {
        gate: "ui-capture",
        run: Number(RUN),
        generatedAt: new Date().toISOString(),
        viewport: VIEWPORT,
        entries,
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  manifestWritten = true;
}

const FILES_SETTINGS = {
  id: "files",
  enabled: true,
  ignoreFiles: ["Thumbs.db"],
  ignoreFilesConfigured: true,
  workspaceIgnoreFiles: [],
  ignorePastedMentions: false,
};

const WORKFLOW_SETTINGS = {
  id: "workflow",
  potetoDefault: true,
  budget: "500k",
  updatedAt: Date.parse("2026-01-01T00:00:00.000Z"),
};

const EMPTY_CATALOG = {
  catalogRevision: 1,
  panels: [],
  pages: [],
  flow: [],
  theme: [],
  locales: [],
};

async function fulfilJson(route: Route, body: unknown, status = 200): Promise<void> {
  await route.fulfill({
    status,
    contentType: "application/json",
    headers: { "cache-control": "no-store" },
    body: JSON.stringify(body),
  });
}

async function mockHarness(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      `${globalThis.location.origin}/harness-api`;
  });

  const session = {
    sessionId: "chat-fixture",
    title: "Harness parity fixture",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    model: "deepseek-chat",
    status: "idle",
  };

  const events = [
    {
      id: "chat-fixture:0",
      sessionId: "chat-fixture",
      seq: 0,
      type: "turn/start",
      payload: { turnId: "turn-1", model: "deepseek-chat" },
      ts: 1,
    },
    {
      id: "chat-fixture:1",
      sessionId: "chat-fixture",
      seq: 1,
      type: "user/message",
      payload: { id: "m-1", role: "user", content: "Summarise the harness status." },
      ts: 2,
    },
    {
      id: "chat-fixture:2",
      sessionId: "chat-fixture",
      seq: 2,
      type: "assistant/message",
      payload: {
        message: {
          id: "m-2",
          role: "assistant",
          content: [{ type: "text", text: "The harness is running with the mock provider." }],
        },
      },
      ts: 3,
    },
    {
      id: "chat-fixture:3",
      sessionId: "chat-fixture",
      seq: 3,
      type: "turn/end",
      payload: { status: "completed", steps: 1, finishReason: "stop" },
      ts: 4,
    },
  ];

  await page.route("**/harness-api/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/harness-api/, "");

    if (path === "/plugins" && route.request().method() === "GET") {
      return fulfilJson(
        route,
        plugins.map((plugin, index) => ({
          name: plugin.package,
          version: `1.${index}.0`,
          directory: `/node_modules/${plugin.package}`,
          bundles: [plugin.id],
          enabled: true,
          trustModel: "process",
        }))
      );
    }
    if (path === "/plugins/ui-contributions") return fulfilJson(route, EMPTY_CATALOG);
    if (path === "/files/settings") return fulfilJson(route, FILES_SETTINGS);
    if (path === "/workflow/settings") return fulfilJson(route, WORKFLOW_SETTINGS);
    if (path === "/sessions") return fulfilJson(route, [session]);
    if (/^\/sessions\/[^/]+\/events$/.test(path)) return fulfilJson(route, events);
    if (/^\/sessions\/[^/]+$/.test(path)) return fulfilJson(route, session);
    if (path === "/skills") return fulfilJson(route, []);
    if (path === "/settings") {
      return fulfilJson(route, {
        id: "harness-settings",
        values: { model: "deepseek-chat", guard: "ask", theme: "system", language: "en" },
        updatedAt: "2026-01-01T00:00:00.000Z",
      });
    }
    if (path === "/terminal/interactions") return fulfilJson(route, []);
    if (
      path === "/events/stream" ||
      path === "/sse/catalog/stream" ||
      path === "/sse/events/stream"
    ) {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        headers: { "cache-control": "no-store" },
        body: "",
      });
    }
    return fulfilJson(route, { message: `unmocked ${path}` }, 404);
  });
}

async function capture(
  page: Page,
  options: {
    id: string;
    plugin: string;
    route: string;
    label: string;
    selector: string;
    directory?: string;
  }
): Promise<void> {
  await page.goto(options.route, { waitUntil: "domcontentloaded" });
  const renderedText = await assertPageReady(page, {
    label: options.label,
    selector: options.selector,
    minTextLength: 10,
  });
  await assertNoLoadingIndicators(page, options.label);

  const dir = options.directory ?? join(OUT, options.plugin);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${options.id}.png`);
  await page.screenshot({ path: file, fullPage: false, animations: "disabled" });

  entries.push({
    id: options.id,
    plugin: options.plugin,
    route: options.route,
    file: relative(OUT, file),
    captured: true,
    capturedAt: new Date().toISOString(),
    renderedText,
  });
  writeManifest();
}

test.describe("phase-8 parity screenshots", () => {
  test.beforeEach(async ({ page }) => {
    await mockHarness(page);
  });

  for (const [index, plugin] of plugins.entries()) {
    test(`captures the ${plugin.id} plugin card after readiness`, async ({ page }) => {
      await page.goto("/plugins", { waitUntil: "domcontentloaded" });
      await assertPageReady(page, {
        label: `plugins:${plugin.id}`,
        selector: "article.harness-card",
        minTextLength: 20,
      });

      const card = page.locator("article.harness-card").nth(index);
      await expect(card).toBeVisible();
      await expect(card.locator("input").first()).toHaveValue(plugin.package);

      const dir = join(OUT, plugin.id);
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `plugins-${plugin.id}.png`);
      await card.screenshot({ path: file, animations: "disabled" });

      entries.push({
        id: `plugins-${plugin.id}`,
        plugin: plugin.id,
        route: "/plugins",
        file: relative(OUT, file),
        captured: true,
        capturedAt: new Date().toISOString(),
        renderedText: (await captureRenderedText(card)).slice(0, 300),
      });
      writeManifest();
    });
  }

  test("captures the shared plugin contribution demo plane", async ({ page }) => {
    await capture(page, {
      id: "plugin-demo",
      plugin: "shared",
      route: "/plugin-demo",
      label: "plugin-demo",
      selector: ".harness-plugin-demo",
      directory: SHARED,
    });
  });

  test("captures the terminal plugin surface", async ({ page }) => {
    await capture(page, {
      id: "terminal",
      plugin: "terminal",
      route: "/terminal/chat-fixture",
      label: "terminal",
      selector: ".terminal-surface",
      directory: join(OUT, "terminal"),
    });
  });

  test("captures the shared chat surface (files composer)", async ({ page }) => {
    await capture(page, {
      id: "chat",
      plugin: "shared",
      route: "/chat/chat-fixture",
      label: "chat",
      selector: ".chat-composer__input",
      directory: SHARED,
    });
  });

  test("negative proof: readiness catches a deliberately regressed widget", async ({
    page,
  }) => {
    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await assertPageReady(page, {
      label: "plugins:baseline",
      selector: "article.harness-card",
      minTextLength: 20,
    });

    await page.evaluate(() => {
      const stuck = document.createElement("div");
      stuck.setAttribute("aria-busy", "true");
      stuck.setAttribute("data-testid", "parity-regression");
      stuck.setAttribute("style", "width:24px;height:24px;display:block");
      stuck.textContent = "Loading…";
      document.body.appendChild(stuck);
    });

    await expect(
      assertPageReady(page, {
        label: "plugins:regressed",
        selector: "article.harness-card",
        minTextLength: 20,
        timeoutMs: 5_000,
      })
    ).rejects.toThrow(/loading\/error marker|loading\/progress element/);

    const file = join(OUT, "shared", "negative-readiness.png");
    mkdirSync(join(OUT, "shared"), { recursive: true });
    await page.screenshot({ path: file, fullPage: false, animations: "disabled" });
    writeFileSync(
      join(OUT, "shared", "negative-readiness.json"),
      `${JSON.stringify(
        { ok: true, detected: "loading/error marker visible", at: new Date().toISOString() },
        null,
        2
      )}\n`,
      "utf8"
    );
  });

  test.afterAll(() => {
    if (!manifestWritten) writeManifest();
  });
});
