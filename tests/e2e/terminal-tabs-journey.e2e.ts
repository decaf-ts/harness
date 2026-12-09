// Verification journey for SAA-2691 Phase 6.6 (UI-06) — terminal tabs.
//
// SAA-2751 exit assertion 2. Boots the REAL compiled harness server with the
// deterministic mock LLM provider and a RAM adapter (`harness-mock-server.mjs`),
// serves the built Angular client, creates a durable session through the real
// `/sessions` route, and drives the `ngx-harness-terminal-tabs` surface end to
// end.
//
// The terminal plugin that owns `/terminal/pty/*` is not enabled in this host,
// so the PTY routes are stubbed deterministically in-page. Every stub answers
// the documented wire frames (snapshot/output/state/ack) so the client reaches
// the real component/controller code paths: create, switch + screen restore,
// input/output refresh, close, accessibility, responsive layout, and zero
// console/page errors.

import { test, expect, type APIRequestContext, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_TERMINAL_API_PORT ?? 3098}`;

interface PtyRow {
  id: string;
  owner: string;
  name: string;
  lines: string[];
  running: boolean;
  sequence: number;
}

interface PtyRequest {
  sessionId: string;
  action: string;
}

interface PtyHarness {
  install(page: Page): Promise<void>;
  created: string[];
  requests: PtyRequest[];
  inputs: Array<{ sessionId: string; data: string; submit?: boolean }>;
  closed: string[];
}

function createRunningInfo(row: PtyRow): Record<string, unknown> {
  return {
    sessionId: row.id,
    type: "shell",
    name: row.name,
    status: row.running
      ? { kind: "running", state: "running" }
      : { kind: "exited", state: "exited", exitCode: 0, signal: null },
  };
}

function snapshotOf(row: PtyRow): Record<string, unknown> {
  return {
    type: "snapshot",
    sequence: row.sequence,
    screen: row.lines.join("\n"),
    lines: [...row.lines],
    totalLines: row.lines.length,
    info: createRunningInfo(row),
    writable: row.running,
  };
}

/**
 * Deterministic in-page PTY backend. Session rows own their scrollback, so a
 * reconnect snapshot restores the exact screen (screen restore), and input
 * appends the echoed command plus a deterministic output line (input/output).
 */
function createPtyHarness(): PtyHarness {
  const rows = new Map<string, PtyRow>();
  const created: string[] = [];
  const requests: PtyRequest[] = [];
  const inputs: Array<{ sessionId: string; data: string; submit?: boolean }> = [];
  const closed: string[] = [];
  let counter = 0;

  async function install(page: Page): Promise<void> {
    await page.route("**/terminal/pty/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const path = url.pathname;
      const owner = url.searchParams.get("owner") ?? "";

      if (path === "/terminal/pty/sessions") {
        if (method === "GET") {
          const list = [...rows.values()]
            .filter((row) => row.owner === owner)
            .map((row) => createRunningInfo(row));
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(list),
          });
          return;
        }
        if (method === "POST") {
          counter += 1;
          const id = `pty-${counter}`;
          const row: PtyRow = {
            id,
            owner,
            name: `Terminal ${counter}`,
            lines: [`ready ${id}`, "$"],
            running: true,
            sequence: 1,
          };
          rows.set(id, row);
          created.push(id);
          requests.push({ sessionId: id, action: "create" });
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(snapshotOf(row)),
          });
          return;
        }
      }

      const match = /^\/terminal\/pty\/sessions\/([^/]+)(?:\/(input|close|resize|signal|read))?$/.exec(
        path,
      );
      if (!match) {
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({ message: "unknown pty route" }),
        });
        return;
      }

      const id = decodeURIComponent(match[1]);
      const action = match[2] ?? "snapshot";
      requests.push({ sessionId: id, action });
      const row = rows.get(id);
      if (!row) {
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({ message: `no session ${id}` }),
        });
        return;
      }

      if (action === "snapshot" && method === "GET") {
        row.sequence += 1;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(snapshotOf(row)),
        });
        return;
      }

      if (action === "input" && method === "POST") {
        const body = (request.postDataJSON() ?? {}) as { data?: string; submit?: boolean };
        const data = typeof body.data === "string" ? body.data : "";
        inputs.push({ sessionId: id, data, submit: body.submit });
        row.lines.push(`$ ${data}`, `out:${data}`);
        row.sequence += 1;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ type: "ack", sessionId: id, accepted: true }),
        });
        return;
      }

      if (action === "close" && (method === "POST" || method === "DELETE")) {
        row.running = false;
        closed.push(id);
        rows.delete(id);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            type: "state",
            info: {
              sessionId: id,
              type: "shell",
              name: row.name,
              status: { kind: "exited", state: "exited", exitCode: 0, signal: null },
            },
            writable: false,
          }),
        });
        return;
      }

      if (action === "resize" && method === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ type: "state", info: createRunningInfo(row), writable: true }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(snapshotOf(row)),
      });
    });
  }

  return { install, created, requests, inputs, closed };
}

/**
 * Point the client at the real API origin and neutralize the only requests the
 * terminal page issues that this host does not serve: plugin UI entry modules,
 * terminal interaction snapshots (terminal plugin disabled) and the session SSE
 * stream (kept as an empty, cleanly-closed stream so it logs no error).
 */
async function initClient(page: Page): Promise<void> {
  await page.route(/\/plugins\/[^/]+\/ui\/index\.js(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "export {};",
    }),
  );
  await page.route(/\/terminal\/interactions(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route(/\/sessions\/[^/]+\/stream(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "" }),
  );
  await page.addInitScript((apiBase: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = apiBase;
  }, API_BASE);
}

async function createSession(request: APIRequestContext, label: string): Promise<string> {
  const sessionId = `${label}-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const created = await request.post(`${API_BASE}/sessions`, {
    data: { sessionId, title: label },
    headers: { "content-type": "application/json" },
  });
  expect(created.ok(), `create session status ${created.status()}`).toBeTruthy();
  return sessionId;
}

async function openTerminal(page: Page, request: APIRequestContext): Promise<string> {
  const sessionId = await createSession(request, "terminal-tabs-journey");
  await page.goto(`/terminal/${sessionId}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-terminal-tabs", { timeout: 30_000 });
  return sessionId;
}

function collectErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(`${error.name}: ${error.message}`));
  return { consoleErrors, pageErrors };
}

test("creates, switches, sends input, and closes tabs without leaks", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  const pty = createPtyHarness();
  await initClient(page);
  await pty.install(page);

  await openTerminal(page, request);

  const strip = page.locator(".harness-terminal-tabs__strip");
  await expect(strip).toHaveAttribute("role", "tablist");
  await expect(page.locator(".harness-terminal-tabs__empty-hint")).toBeVisible();

  const newTerminal = page.getByRole("button", { name: /New terminal/i });
  const tabs = page.getByRole("tab");
  const screen = page.locator(".harness-terminal-tabs__screen");

  // --- New terminal creates a tab: connected dot + snapshot screen ---------
  await newTerminal.click();
  await expect(tabs).toHaveCount(1);
  const firstId = pty.created[0];
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(0).locator(".harness-terminal-tabs__dot")).toHaveAttribute(
    "data-status",
    "connected",
  );
  await expect(screen).toContainText(`ready ${firstId}`);

  // --- A second New terminal adds and activates a second tab --------------
  await newTerminal.click();
  await expect(tabs).toHaveCount(2);
  const secondId = pty.created[1];
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "false");
  await expect(tabs.nth(1).locator(".harness-terminal-tabs__dot")).toHaveAttribute(
    "data-status",
    "connected",
  );
  await expect(screen).toContainText(`ready ${secondId}`);

  // --- Switching restores the selected tab's screen ----------------------
  await tabs.nth(0).click();
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "false");
  await expect(screen).toContainText(`ready ${firstId}`);
  await expect(screen).not.toContainText(`ready ${secondId}`);

  // --- Input/output: POSTed body carries the data, screen refreshes -------
  const input = page.locator("#harness-terminal-input");
  await expect(input).toBeEnabled();
  await input.fill("echo hi");
  await input.press("Enter");
  await expect.poll(() => pty.inputs.length).toBeGreaterThan(0);
  const sent = pty.inputs[pty.inputs.length - 1];
  expect(sent.sessionId).toBe(firstId);
  expect(sent.data).toBe("echo hi");
  expect(sent.submit).toBe(true);
  await expect(screen).toContainText("out:echo hi");

  // --- Close removes the tab, closes the server session, and leaks nothing
  await page.locator(".harness-terminal-tabs__tab-close").nth(1).click();
  await expect(tabs).toHaveCount(1);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  expect(pty.closed).toContain(secondId);

  // After the tab is gone its poller is stopped: no request may target the
  // closed session again across a full poll interval.
  const requestsAfterRemoval = pty.requests.filter((entry) => entry.sessionId === secondId).length;
  await page.waitForTimeout(1_400);
  const requestsLater = pty.requests.filter((entry) => entry.sessionId === secondId).length;
  expect(requestsLater, `requests to closed session ${secondId}`).toBe(requestsAfterRemoval);

  expect(pageErrors, `page errors:\n${pageErrors.join("\n")}`).toEqual([]);
  expect(consoleErrors, `console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
});

test("tab strip exposes roles, accessible names, and arrow-key navigation", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  const pty = createPtyHarness();
  await initClient(page);
  await pty.install(page);
  await openTerminal(page, request);

  const newTerminal = page.getByRole("button", { name: /New terminal/i });
  const tabs = page.getByRole("tab");
  await newTerminal.click();
  await expect(tabs).toHaveCount(1);
  await newTerminal.click();
  await expect(tabs).toHaveCount(2);

  const tablist = page.locator(".harness-terminal-tabs__strip");
  await expect(tablist).toHaveAttribute("role", "tablist");
  await expect(tablist).toHaveAttribute("aria-label", /terminal tabs/i);
  for (let index = 0; index < 2; index += 1) {
    await expect(tabs.nth(index)).toHaveAttribute("role", "tab");
    await expect(tabs.nth(index)).toHaveAttribute(
      "aria-selected",
      index === 1 ? "true" : "false",
    );
  }

  // Every close control has an accessible name; the input is labeled.
  const closeButtons = page.locator(".harness-terminal-tabs__tab-close");
  await expect(closeButtons).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    const label = await closeButtons.nth(index).getAttribute("aria-label");
    expect(label, `close button ${index} accessible name`).toMatch(/close terminal/i);
  }
  await expect(page.locator("label[for='harness-terminal-input']")).toBeVisible();
  await expect(page.locator("#harness-terminal-input")).toHaveAttribute("id", "harness-terminal-input");
  await expect(page.locator(".harness-terminal-tabs__screen")).toHaveAttribute(
    "aria-label",
    /terminal output/i,
  );

  // Arrow keys move the active tab (roving focus) with wraparound.
  await tabs.nth(1).focus();
  await tabs.nth(1).press("ArrowRight");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await tabs.nth(0).press("ArrowLeft");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  expect(pageErrors, `page errors:\n${pageErrors.join("\n")}`).toEqual([]);
  expect(consoleErrors, `console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
});

test("tablist holds only tab roles and exposes a single empty state", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  const pty = createPtyHarness();
  await initClient(page);
  await pty.install(page);
  await openTerminal(page, request);

  const section = page.locator(".harness-terminal-tabs");
  const strip = section.locator(".harness-terminal-tabs__strip");
  await expect(strip).toHaveAttribute("role", "tablist");

  // The empty state is the pane placeholder's hint, not a status inside the
  // tablist. It still resolves through the preserved empty-hint class.
  const empty = section.locator(".harness-terminal-tabs__empty-hint");
  await expect(empty).toHaveCount(1);
  await expect(empty).toBeVisible();
  await expect(empty).toHaveAttribute("role", "status");
  await expect(empty).toHaveClass(/harness-terminal-tabs__placeholder-hint/);
  await expect(
    section.locator(".harness-terminal-tabs__placeholder .harness-terminal-tabs__empty-hint"),
  ).toHaveCount(1);
  await expect(strip.locator(".harness-terminal-tabs__empty-hint")).toHaveCount(0);
  await expect(strip.locator('[role="status"]')).toHaveCount(0);
  await expect(section.locator('[role="status"]')).toHaveCount(1);

  // With tabs open, the only ARIA roles inside the tablist are the tabs; the
  // empty state is gone and no status element returns to the strip.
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

  expect(pageErrors, `page errors:\n${pageErrors.join("\n")}`).toEqual([]);
  expect(consoleErrors, `console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
});

test("at 480px the tab strip wraps and the session stays usable", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  const pty = createPtyHarness();
  await initClient(page);
  await pty.install(page);
  await page.setViewportSize({ width: 480, height: 800 });
  await openTerminal(page, request);

  await page.getByRole("button", { name: /New terminal/i }).click();
  await expect(page.getByRole("tab")).toHaveCount(1);

  const bar = page.locator(".harness-terminal-tabs__bar");
  const strip = page.locator(".harness-terminal-tabs__strip");
  await expect(bar).toBeVisible();
  const flexWrap = await bar.evaluate((element) => getComputedStyle(element).flexWrap);
  expect(flexWrap).toBe("wrap");

  // The action button wraps below the strip, proving the bar actually reflows.
  const stripBox = await strip.boundingBox();
  const actionBox = await page
    .getByRole("button", { name: /New terminal/i })
    .boundingBox();
  expect(stripBox, "strip bounding box").not.toBeNull();
  expect(actionBox, "new-terminal bounding box").not.toBeNull();
  expect(actionBox!.y).toBeGreaterThan(stripBox!.y);

  // The session remains usable: screen renders, input accepts text.
  await expect(page.locator(".harness-terminal-tabs__screen")).toBeVisible();
  const input = page.locator("#harness-terminal-input");
  await expect(input).toBeEnabled();
  await input.fill("pwd");
  await input.press("Enter");
  await expect.poll(() => pty.inputs.length).toBeGreaterThan(0);
  expect(pty.inputs[pty.inputs.length - 1].data).toBe("pwd");

  expect(pageErrors, `page errors:\n${pageErrors.join("\n")}`).toEqual([]);
  expect(consoleErrors, `console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
});
