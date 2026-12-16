// Verification tests for SAA-3240 (M0d) — responsive shell + accessible names.
//
// Drives the built Angular client through the shared hermetic harness API
// fixture (`harness-api-mock.ts`) on the static fixture host
// (`playwright.i18n.config.ts`). Covers the real computed layout at the
// responsive breakpoint, the `aria-current` active-route contract, and the
// bottom-bar theme/language toggles. The matching source pins live in
// `src/frontend/src/app/shell/app-shell-template-contract.spec.ts`.

import { test, expect, type Page } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const DESKTOP = { width: 1440, height: 900 };
const AT_BREAKPOINT = { width: 768, height: 1024 };
const ABOVE_BREAKPOINT = { width: 769, height: 1024 };
const MOBILE = { width: 390, height: 844 };

async function openShell(page: Page, path = "/chat"): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

function bottomNav(page: Page) {
  return page.locator(".harness-bottom-nav");
}

function sidebar(page: Page) {
  return page.locator(".harness-shell__nav");
}

/**
 * Deterministic terminal fixtures layered over the shared harness API mock.
 * The terminal route reads pending interactions and starts an SSE stream, and
 * the tab strip talks to the owner-scoped PTY REST surface; none of those are
 * part of the shell fixture, so answer them here before the catch-all mock.
 */
async function stubTerminalSurface(page: Page): Promise<void> {
  const sessions = new Map<
    string,
    { id: string; owner: string; name: string; lines: string[]; sequence: number }
  >();
  let counter = 0;

  const info = (row: { id: string; name: string }) => ({
    sessionId: row.id,
    type: "shell",
    name: row.name,
    status: { kind: "running", state: "running" },
  });
  const snapshot = (row: { id: string; name: string; lines: string[]; sequence: number }) => ({
    type: "snapshot",
    sequence: row.sequence,
    screen: row.lines.join("\n"),
    lines: [...row.lines],
    totalLines: row.lines.length,
    info: info(row),
    writable: true,
  });

  await page.route("**/harness-api/sessions/*/stream**", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "" }),
  );
  await page.route("**/harness-api/terminal/interactions**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/harness-api/terminal/pty/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/harness-api", "");
    const method = request.method();
    const owner = url.searchParams.get("owner") ?? "default";
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

    if (path === "/terminal/pty/sessions" && method === "GET") {
      return json([...sessions.values()].filter((row) => row.owner === owner).map(info));
    }
    if (path === "/terminal/pty/sessions" && method === "POST") {
      counter += 1;
      const row = {
        id: `pty-${counter}`,
        owner,
        name: `Terminal ${counter}`,
        lines: [`ready pty-${counter}`],
        sequence: 1,
      };
      sessions.set(row.id, row);
      return json(snapshot(row));
    }

    const match =
      /^\/terminal\/pty\/sessions\/([^/]+)(?:\/(input|close|resize|read|signal))?$/.exec(path);
    const row = match ? sessions.get(decodeURIComponent(match[1])) : undefined;
    if (!match || !row) return json({});
    const action = match[2] ?? "snapshot";
    if (action === "read") {
      return json({
        type: "output",
        sequence: row.sequence,
        sessionId: row.id,
        text: "",
        totalLines: row.lines.length,
        lineBegin: 0,
        lineEnd: 0,
        truncated: false,
      });
    }
    if (action === "input") {
      return json({ type: "ack", sessionId: row.id, accepted: true });
    }
    if (action === "close") {
      sessions.delete(row.id);
      return json({
        type: "state",
        info: {
          sessionId: row.id,
          type: "shell",
          name: row.name,
          status: { kind: "exited", state: "exited", exitCode: 0, signal: null },
        },
        writable: false,
      });
    }
    return json(snapshot(row));
  });
}

test("desktop shows the sidebar, hides the bottom nav, and accessible names include visible text", async ({
  page,
}) => {
  await mockHarnessApi(page);
  await page.setViewportSize(DESKTOP);
  await openShell(page);

  await expect(sidebar(page)).toBeVisible();
  await expect(bottomNav(page)).toBeHidden();
  await expect(bottomNav(page)).toHaveCSS("display", "none");

  // Topbar command: the aria-label contains its visible "Commands" text and
  // the rendered key hint, not just a generic "open palette" phrase.
  const command = page.locator(".harness-topbar__command");
  await expect(command).toBeVisible();
  const commandLabel = (await command.getAttribute("aria-label")) ?? "";
  expect(commandLabel).toContain("Commands");
  expect(commandLabel).toMatch(/(Ctrl K|⌘K)/);
  expect(commandLabel).toContain("Open command palette");

  // Sidebar theme toggle: the aria-label contains the visible "Theme: X" text.
  const theme = page.locator("#harness-theme-toggle");
  const themeLabel = (await theme.getAttribute("aria-label")) ?? "";
  const visibleTheme = (
    await theme.locator(".harness-sidebar-link__label").innerText()
  ).trim();
  expect(visibleTheme).toMatch(/^Theme: /);
  expect(themeLabel).toContain(visibleTheme);
  expect(themeLabel).toContain("Toggle color scheme");
});

test("mobile uses the bottom nav as primary navigation and marks the active route", async ({
  page,
}) => {
  await mockHarnessApi(page);
  await page.setViewportSize(MOBILE);
  await openShell(page, "/chat");

  await expect(sidebar(page)).toBeHidden();
  const nav = bottomNav(page);
  await expect(nav).toBeVisible();
  await expect(nav).toHaveCSS("display", "flex");
  await expect(nav).toHaveAttribute("aria-label", /Primary/i);

  const links = nav.locator("a.harness-bottom-nav__item");
  await expect(links).toHaveCount(4);
  for (const [name, href] of [
    ["Chat", "/chat"],
    ["Settings", "/settings"],
    ["Plugins", "/plugins"],
    ["Terminal", "/terminal"],
  ] as const) {
    const link = nav.getByRole("link", { name });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
  }

  // Chat is the active route: exactly one link carries aria-current="page".
  const current = nav.locator('a[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveText(/Chat/);

  // Navigating with the bottom bar moves the active marker.
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav.getByRole("link", { name: "Chat" })).not.toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);

  await nav.getByRole("link", { name: "Plugins" }).click();
  await expect(page).toHaveURL(/\/plugins$/);
  await expect(nav.getByRole("link", { name: "Plugins" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
});

test("the bottom nav appears at 768px and is absent above it", async ({ page }) => {
  await mockHarnessApi(page);
  await page.setViewportSize(AT_BREAKPOINT);
  await openShell(page, "/chat");

  await expect(bottomNav(page)).toBeVisible();
  await expect(sidebar(page)).toBeHidden();

  await page.setViewportSize(ABOVE_BREAKPOINT);
  await expect(bottomNav(page)).toBeHidden();
  await expect(sidebar(page)).toBeVisible();
});

test("bottom-nav theme and language toggles are operable", async ({ page }) => {
  await mockHarnessApi(page);
  await page.setViewportSize(MOBILE);
  await openShell(page, "/chat");

  const nav = bottomNav(page);
  const body = page.locator("body");
  await expect(body).toHaveAttribute("data-harness-color-scheme", "system");

  const theme = page.locator("#harness-bottom-theme-toggle");
  await expect(theme).toBeVisible();
  expect((await theme.getAttribute("aria-label")) ?? "").toContain("Theme: system");
  await theme.click();
  await expect(body).toHaveAttribute("data-harness-color-scheme", "light");
  const themeLabel = (await theme.getAttribute("aria-label")) ?? "";
  expect(themeLabel).toContain("Theme: light");
  expect(themeLabel).toContain("Toggle color scheme");

  const language = page.locator("#harness-bottom-language-toggle");
  await expect(language).toBeVisible();
  await expect(language).toContainText("Português");
  await language.click();
  await expect(language).toContainText("English");
  await expect(nav).toHaveAttribute("aria-label", "Principal");
  await expect(nav.getByRole("link", { name: "Conversa" })).toBeVisible();
});

test("terminal tablist exposes only tab roles and a single empty state", async ({
  page,
}) => {
  await mockHarnessApi(page);
  await stubTerminalSurface(page);
  await page.setViewportSize(DESKTOP);
  await openShell(page, "/terminal/terminal-fixture-session");

  const section = page.locator(".harness-terminal-tabs");
  await expect(section).toBeVisible({ timeout: 30_000 });
  const strip = section.locator(".harness-terminal-tabs__strip");
  await expect(strip).toHaveAttribute("role", "tablist");

  // The empty state is the pane placeholder hint, not a status inside the
  // tablist, and it still resolves through the preserved empty-hint class.
  const empty = section.locator(".harness-terminal-tabs__empty-hint");
  await expect(empty).toHaveCount(1);
  await expect(empty).toBeVisible();
  await expect(empty).toHaveAttribute("role", "status");
  await expect(empty).toHaveClass(/harness-terminal-tabs__placeholder-hint/);
  await expect(
    section.locator(
      ".harness-terminal-tabs__placeholder .harness-terminal-tabs__empty-hint",
    ),
  ).toHaveCount(1);
  await expect(strip.locator(".harness-terminal-tabs__empty-hint")).toHaveCount(0);
  await expect(strip.locator('[role="status"]')).toHaveCount(0);
  await expect(section.locator(".harness-terminal-tabs__placeholder [role='status']")).toHaveCount(1);

  // With two tabs open, the only explicit ARIA roles inside the tablist are
  // the tabs and the empty state is gone.
  const newTerminal = page.getByRole("button", { name: /New terminal/i });
  await newTerminal.click();
  await expect(page.getByRole("tab")).toHaveCount(1);
  await newTerminal.click();
  await expect(page.getByRole("tab")).toHaveCount(2);

  const roles = await strip
    .locator("[role]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("role")));
  expect(roles.length).toBeGreaterThan(0);
  expect(roles.every((role) => role === "tab")).toBe(true);
  await expect(empty).toHaveCount(0);
  await expect(strip.locator('[role="status"]')).toHaveCount(0);
});
