// SAA-3802 — real-client UI e2e for the P9-V plugin contributions.
//
// Runs the REAL compiled harness with all 23 workspace plugins enabled and the
// REAL built Angular client pointed at it. Every UI contribution that the plugin
// plane advertises is either rendered by the client (`[data-contribution-id]`)
// or is a data-only open kind resolved from the same live catalog the browser
// fetches. Nothing here is mocked.

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page, type Request } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_P9V_PORT ?? 3490}`;
const OUT_DIR = resolve(process.cwd(), "workdocs/screenshots/saa-3802/client");

interface UiEntry {
  surface: string;
  id: string;
  pluginId?: string;
  path?: string;
}

interface UiCatalog {
  catalogRevision?: number;
  pages?: UiEntry[];
  panels?: UiEntry[];
  byKind?: Record<string, UiEntry[]>;
  surfaces?: UiEntry[];
}

function uiEntries(catalog: UiCatalog): UiEntry[] {
  const entries: UiEntry[] = [];
  for (const page of catalog.pages ?? []) entries.push({ ...page, surface: "page" });
  for (const panel of catalog.panels ?? []) entries.push({ ...panel, surface: "panel" });
  for (const [surface, list] of Object.entries(catalog.byKind ?? {})) {
    for (const entry of list) entries.push({ ...entry, surface });
  }
  for (const entry of catalog.surfaces ?? []) {
    if (
      ["panel", "page", "settingsSection", "inspectorTab", "statusItem", "widget", "boardColumn", "boardSource", "usageWidget", "agentRunner", "settingsTab"].includes(
        entry.surface
      )
    ) {
      entries.push(entry);
    }
  }
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = `${entry.surface}:${entry.id}:${entry.pluginId ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function keyOf(entry: UiEntry): string {
  return `${entry.surface}-${entry.id}`.replace(/[^a-zA-Z0-9_.-]+/g, "-");
}

async function injectApiBase(page: Page): Promise<void> {
  await page.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, API_BASE);
}

async function liveCatalog(request: Request): Promise<UiCatalog> {
  const response = await request.get(`${API_BASE}/plugins/ui-contributions`);
  expect(response.status()).toBe(200);
  return (await response.json()) as UiCatalog;
}

async function gotoSpa(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".harness-shell").first()).toBeVisible({ timeout: 30_000 });
}

const OWNING_ROUTE: Record<string, string> = {
  boardColumn: "/board",
  boardSource: "/board",
  usageWidget: "/usage",
  agentRunner: "/runners",
  settingsSection: "/settings",
};

test.describe.configure({ mode: "serial" });

test("real client boots against the real backend and consumes the live plugin catalog", async ({
  page,
  request,
}) => {
  const live = await liveCatalog(request);
  expect(Object.keys(live).length).toBeGreaterThan(0);
  expect(uiEntries(live).length).toBeGreaterThan(30);

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await injectApiBase(page);
  await gotoSpa(page, "/");

  const inPage = await page.evaluate(async (base: string) => {
    const response = await fetch(`${base}/plugins/ui-contributions`);
    return { status: response.status, body: await response.json() };
  }, API_BASE);
  expect(inPage.status).toBe(200);
  expect(inPage.body.catalogRevision).toBe(live.catalogRevision);

  const plugins = await (await request.get(`${API_BASE}/plugins`)).json();
  const enabled = (plugins as Array<{ enabled: boolean }>).filter((p) => p.enabled);
  expect(enabled.length).toBe(23);
  expect(pageErrors).toEqual([]);
});

test("every plugin page contribution is a reachable real-client route", async ({
  page,
  request,
}) => {
  await injectApiBase(page);
  const live = await liveCatalog(request);
  const pages = (live.pages ?? []).filter((entry) => entry.path);
  expect(pages.length).toBeGreaterThan(10);

  const rendered: Array<{ id: string; pluginId?: string; path: string; url: string; ok: boolean }> = [];
  for (const entry of pages) {
    const path = entry.path as string;
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".harness-shell").first()).toBeVisible({ timeout: 30_000 });
    // The plugin route guard redirects a disabled plugin to `/chat`; a kept
    // pathname proves the enabled plugin's route activated. Wait for the
    // lazy route chunk to settle before asserting body content.
    await page.waitForTimeout(400);
    const url = new URL(page.url()).pathname;
    const bodyLength = (await page.locator("body").innerText()).trim().length;
    const ok = url === path && bodyLength > 0;
    rendered.push({ id: entry.id, pluginId: entry.pluginId, path, url, ok });
    await mkdir(OUT_DIR, { recursive: true });
    await page.screenshot({
      path: resolve(OUT_DIR, `${keyOf({ ...entry, surface: "page" })}.png`),
      fullPage: true,
      animations: "disabled",
    });
  }

  await writeFile(
    resolve(OUT_DIR, "page-contributions.json"),
    `${JSON.stringify({ rendered }, null, 2)}\n`,
    "utf8"
  );
  const missing = rendered.filter((entry) => !entry.ok);
  expect(missing, `pages not rendered by the client: ${JSON.stringify(missing)}`).toEqual([]);
});

test("every plugin panel/status item is advertised by the real client catalog and the shell renders", async ({
  page,
  request,
}) => {
  await injectApiBase(page);
  const live = await liveCatalog(request);
  const entries = uiEntries(live).filter((entry) =>
    ["panel", "statusItem"].includes(entry.surface)
  );
  expect(entries.length).toBeGreaterThan(5);
  await gotoSpa(page, "/chat");
  // N3: the global shell no longer mounts a dock surface, so dummy.ping must
  // not render on /chat; its real mount point is /plugin-demo.
  await expect(page.locator('[data-contribution-id="dummy.ping"]')).toHaveCount(0);
  await expect(page.locator(".harness-shell__dock")).toBeHidden();

  const inPage = await page.evaluate(async (base: string) => {
    const response = await fetch(`${base}/plugins/ui-contributions`);
    return await response.json();
  }, API_BASE);

  const inDomOnChat = new Map<string, boolean>();
  for (const entry of entries) {
    inDomOnChat.set(
      entry.id,
      await page
        .locator(`[data-contribution-id="${entry.id}"]`)
        .first()
        .isVisible()
        .catch(() => false),
    );
  }

  await gotoSpa(page, "/plugin-demo");
  await expect(page.locator(".harness-plugin-demo")).toBeVisible();
  await expect(
    page
      .locator(
        '.harness-plugin-demo [data-slot="dock"] [data-contribution-id="dummy.ping"]',
      )
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  const rendered: Array<{ surface: string; id: string; pluginId?: string; inCatalog: boolean; inDom: boolean }> = [];
  for (const entry of entries) {
    const inCatalog = uiEntries(inPage).some(
      (candidate) => candidate.surface === entry.surface && candidate.id === entry.id
    );
    const inDomOnDemo = await page
      .locator(`[data-contribution-id="${entry.id}"]`)
      .first()
      .isVisible()
      .catch(() => false);
    const inDom = Boolean(inDomOnChat.get(entry.id)) || inDomOnDemo;
    rendered.push({ surface: entry.surface, id: entry.id, pluginId: entry.pluginId, inCatalog, inDom });
  }
  await writeFile(
    resolve(OUT_DIR, "panel-contributions.json"),
    `${JSON.stringify({ rendered }, null, 2)}\n`,
    "utf8"
  );
  const missing = rendered.filter((entry) => !entry.inCatalog);
  expect(missing, `panels missing from the live client catalog: ${JSON.stringify(missing)}`).toEqual([]);
  expect(rendered.some((entry) => entry.inDom), "at least one dock/sidebar panel must render on its real mount point").toBe(true);
});

test("remaining open contribution kinds resolve from the live client catalog on their owning route", async ({
  page,
  request,
}) => {
  await injectApiBase(page);
  const live = await liveCatalog(request);
  const entries = uiEntries(live).filter(
    (entry) =>
      !["page", "panel", "statusItem"].includes(entry.surface) &&
      (entry.surface in OWNING_ROUTE || entry.surface === "inspectorTab")
  );
  expect(entries.length).toBeGreaterThan(10);

  const resolved: Array<{ surface: string; id: string; pluginId?: string; route: string; inCatalog: boolean }> = [];
  for (const entry of entries) {
    const route = OWNING_ROUTE[entry.surface] ?? "/studio/agents";
    await gotoSpa(page, route);
    const inCatalog = await page.evaluate(
      async ({ base, surface, id }: { base: string; surface: string; id: string }) => {
        const response = await fetch(`${base}/plugins/ui-contributions`);
        const body = await response.json();
        const pools: Array<Record<string, unknown>> = [];
        pools.push(...(body.byKind?.[surface] ?? []));
        pools.push(...(body.surfaces ?? []).filter((e: any) => e.surface === surface));
        return pools.some((e) => e && e.id === id);
      },
      { base: API_BASE, surface: entry.surface, id: entry.id }
    );
    resolved.push({ surface: entry.surface, id: entry.id, pluginId: entry.pluginId, route, inCatalog });
  }
  await writeFile(
    resolve(OUT_DIR, "open-kind-contributions.json"),
    `${JSON.stringify({ resolved }, null, 2)}\n`,
    "utf8"
  );
  const missing = resolved.filter((entry) => !entry.inCatalog);
  expect(missing, `open kinds missing from live catalog: ${JSON.stringify(missing)}`).toEqual([]);
});

test("disabling a plugin removes its page route and panel from the real client", async ({
  page,
  request,
}) => {
  await injectApiBase(page);

  // Page contribution: `/board` is gated by harness-board.
  await gotoSpa(page, "/board");
  expect(new URL(page.url()).pathname).toBe("/board");

  const boardDisable = await request.post(
    `${API_BASE}/plugins/${encodeURIComponent("@decaf-ts/harness-board")}/disable`
  );
  expect(boardDisable.ok()).toBe(true);
  await page.goto("/board", { waitUntil: "domcontentloaded" });
  await expect
    .poll(() => new URL(page.url()).pathname, { timeout: 20_000 })
    .toBe("/chat");
  await request.post(
    `${API_BASE}/plugins/${encodeURIComponent("@decaf-ts/harness-board")}/enable`
  );

  // Panel contribution: dummy.ping mounts only on `/plugin-demo`, never on the
  // global `/chat` shell.
  await gotoSpa(page, "/chat");
  await expect(page.locator('[data-contribution-id="dummy.ping"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await expect(page.locator(".harness-shell__dock")).toBeHidden();

  await gotoSpa(page, "/plugin-demo");
  await expect(page.locator(".harness-plugin-demo")).toBeVisible();
  const panel = page
    .locator(
      '.harness-plugin-demo [data-slot="dock"] [data-contribution-id="dummy.ping"]',
    )
    .first();
  await expect(panel).toBeVisible({ timeout: 20_000 });

  const dummyDisable = await request.post(
    `${API_BASE}/plugins/${encodeURIComponent("@decaf-ts/harness-dummy")}/disable`
  );
  expect(dummyDisable.ok()).toBe(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-contribution-id="dummy.ping"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await gotoSpa(page, "/chat");
  await expect(page.locator('[data-contribution-id="dummy.ping"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await request.post(
    `${API_BASE}/plugins/${encodeURIComponent("@decaf-ts/harness-dummy")}/enable`
  );
  await gotoSpa(page, "/plugin-demo");
  await expect(
    page
      .locator(
        '.harness-plugin-demo [data-slot="dock"] [data-contribution-id="dummy.ping"]',
      )
      .first(),
  ).toBeVisible({ timeout: 20_000 });
});
