// Verification journey for SAA-2689 Phase 6.4 (UI-04) — trajectory/session panel.
//
// SAA-2714 exit assertion 4. Boots the REAL compiled harness server with the
// deterministic mock LLM provider (`harness-mock-server.mjs`), serves the built
// Angular client statically, opens a chat, runs one real agent turn through the
// composer, then exercises the session panel end to end:
//   - toggle accessible name/title `Session panel`, truthful aria-expanded/controls
//   - stats tiles and virtualized trajectory rows render from the durable log
//   - live status transitions running -> done
//   - Escape closes the panel and returns focus to the toggle
//   - the surface stays responsive at a narrow viewport
//   - the whole journey emits ZERO console/page errors
import { test, expect, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_MOCK_PORT ?? 3091}`;

/**
 * Records every distinct `data-status` value the panel live badge renders into
 * `window.__panelStatusLog`. A MutationObserver catches transitions a polling
 * assertion could miss if a turn settles quickly.
 */
async function initPage(page: Page): Promise<void> {
  // Baseline-noise neutralizer (unrelated to the session-panel UI-04 surface):
  // the client contribution plane dynamically imports `/plugins/:id/ui/index.js`
  // for every enabled plugin. The mock API bundles no plugin UI, so the files
  // plugin probe would 404 and the browser would log a console error. Serve an
  // empty ES module; the files plugin contributes no component this journey
  // exercises, and this asset is orthogonal to trajectory/stats/panel behavior.
  await page.route(/\/plugins\/[^/]+\/ui\/index\.js(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "export {};",
    }),
  );
  // Baseline-noise neutralizer (unrelated to the session-panel UI-04 surface):
  // the chat page's workflow panel probes `/terminal/interactions` on init, but
  // the journey's mock server enables only the files plugin, so the terminal
  // controller is not mounted and the probe 404s (a browser-level console
  // error). This journey verifies the workflow toggle's placement, not terminal
  // interaction data, so answer the probe with an empty list.
  await page.route(/\/terminal\/interactions(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.addInitScript((apiBase: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      apiBase;
    const log: string[] = [];
    (globalThis as unknown as Record<string, unknown>)["__panelStatusLog"] = log;
    const record = (): void => {
      document
        .querySelectorAll(".harness-session-panel__live")
        .forEach((element) => {
          const value = element.getAttribute("data-status");
          if (value && log[log.length - 1] !== value) log.push(value);
        });
    };
    new MutationObserver(record).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-status"],
    });
    record();
  }, API_BASE);
}

/**
 * Asserts the collapsed session toggle sits fully above the transcript (its
 * bottom edge never crosses the transcript's top edge). The stable
 * `.harness-chat-page__toolbar` row reserves layout space, so no toggle may
 * overlap the conversation at any supported viewport. This is a normal
 * (uninvolved) session, so the workflow toggle must not mount at all.
 */
async function expectTogglesAboveTranscript(page: Page): Promise<void> {
  const transcript = page.locator(".chat-conversation__transcript").first();
  await transcript.waitFor({ state: "visible", timeout: 30_000 });
  const transcriptBox = await transcript.boundingBox();
  expect(transcriptBox, "transcript bounding box").not.toBeNull();

  const toggle = page.locator(".harness-session-panel__toggle").first();
  await expect(toggle).toBeVisible();
  const box = await toggle.boundingBox();
  expect(box, ".harness-session-panel__toggle bounding box").not.toBeNull();
  expect(
    box!.y + box!.height,
    ".harness-session-panel__toggle must not overlap the transcript",
  ).toBeLessThanOrEqual(transcriptBox!.y + 1);
  await expect(page.locator(".harness-workflow__toggle")).toHaveCount(0);
}

test("session panel trajectory journey on a real mock-LLM turn", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const sessionId = `panel-journey-${Date.now()}`;
  const created = await request.post(`${API_BASE}/sessions`, {
    data: { sessionId, title: "Session panel journey" },
    headers: { "content-type": "application/json" },
  });
  expect(created.ok(), `create session status ${created.status()}`).toBeTruthy();
  // N4 (SAA-4566): an idle, unbound session with no session state now hides the
  // session panel. Drive the journey with session settings so the panel toggle
  // has real session state and stays observable after the turn settles.
  const seededSettings = await request.post(
    `${API_BASE}/sessions/${sessionId}/settings`,
    {
      data: { settings: { label: "panel journey" } },
      headers: { "content-type": "application/json" },
    },
  );
  expect(
    seededSettings.ok(),
    `seed session settings status ${seededSettings.status()}`,
  ).toBeTruthy();

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(`${error.name}: ${error.message}`));

  await initPage(page);
  // Desktop verification viewport. At 1440 the redesigned shell docks its
  // inspector as a grid column; at <=1280 the inspector becomes a fixed
  // overlay that covers the right-hand toolbar controls (including the session
  // panel toggle), so 1440 is the width at which the full desktop layout is
  // reachable. The collapsed toggles must still not overlap the conversation.
  await page.setViewportSize({ width: 1440, height: 900 });
  const response = await page.goto(`/chat/${sessionId}`, {
    waitUntil: "domcontentloaded",
  });
  expect(response, "navigation response").not.toBeNull();
  expect(response?.ok(), `document status ${response?.status()}`).toBe(true);

  await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", { timeout: 30_000 });

  // Exact match: the panel also renders a "Close session panel" button that a
  // loose /Session panel/i role name would also resolve to once it is open.
  const toggle = page.getByRole("button", { name: "Session panel", exact: true });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("title", "Session panel");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const controls = await toggle.getAttribute("aria-controls");
  expect(controls, "toggle aria-controls").toBeTruthy();

  // Collapsed toolbar toggles reserve their own row and never cover the
  // transcript at the desktop viewport.
  await expectTogglesAboveTranscript(page);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const panel = page.locator(`#${controls}`);
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("role", "complementary");

  // Empty before the first turn: no rows, idle status.
  await expect(panel.locator(".harness-trajectory__count")).toHaveText("0");
  await expect(page.locator(".harness-session-panel__live")).toHaveAttribute(
    "data-status",
    "idle",
  );

  // Run one real turn through the composer.
  await page.fill("[data-testid='chat-composer-input'] textarea:visible", "Summarise the harness status.");
  await page.click('[data-action="send"]:visible');

  // The panel settles to done once the turn closes.
  const live = page.locator(".harness-session-panel__live");
  await expect(live).toHaveAttribute("data-status", "done", { timeout: 60_000 });

  // Every stats tile is present and populated.
  const statNames = [
    "turns",
    "steps",
    "messages",
    "tools",
    "tokens",
    "llm",
    "toolTime",
    "duration",
  ];
  for (const name of statNames) {
    await expect(panel.locator(`[data-stat="${name}"]`)).toBeVisible();
  }
  const statValue = (name: string): string =>
    panel.locator(`[data-stat="${name}"] .harness-session-panel__stat-value`).innerText();
  expect(await panel.locator('[data-stat="turns"] .harness-session-panel__stat-value').innerText()).toBe("1");
  expect(Number(await statValue("steps"))).toBeGreaterThanOrEqual(1);
  expect(Number(await statValue("messages"))).toBeGreaterThanOrEqual(2);
  // Tokens tile renders "in / out"; require it to be populated with two numbers.
  expect(await statValue("tokens")).toMatch(/^\d+ \/ \d+$/);

  // Trajectory ledger renders turn/user/assistant rows from the durable log.
  const rows = panel.locator(".harness-trajectory__row");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThanOrEqual(3);
  const kinds = await rows.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-kind")),
  );
  expect(kinds).toContain("turn");
  expect(kinds).toContain("user");
  expect(kinds).toContain("assistant");
  // The ledger stays virtualized: rendered rows never exceed the log count and
  // the row count marker matches.
  await expect(panel.locator(".harness-trajectory__count")).toHaveText(String(kinds.length));

  await page.screenshot({ path: "/tmp/session-panel-journey.png", animations: "disabled" });

  // Live status observed a running phase before settling to done.
  const statusLog = await page.evaluate(
    () => (globalThis as unknown as { __panelStatusLog: string[] }).__panelStatusLog,
  );
  expect(statusLog, `status log: ${statusLog.join(" -> ")}`).toContain("running");
  expect(statusLog[statusLog.length - 1]).toBe("done");

  // Escape closes the panel and returns focus to the toggle.
  await panel.locator(".harness-trajectory__ledger").focus();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();

  // Responsive at a narrow viewport: reopening keeps the panel on screen, and
  // the collapsed toolbar toggles still never overlap the transcript. Close the
  // context sidebar drawer first when the resize leaves it overlaying the
  // toolbar so the session-panel toggle is reachable.
  await page.setViewportSize({ width: 480, height: 800 });
  const contextSidebar = page.locator('[data-testid="context-sidebar"]');
  if (await contextSidebar.isVisible().catch(() => false)) {
    const closeSidebar = page.locator('[data-testid="context-sidebar-close"]');
    if (await closeSidebar.isVisible().catch(() => false)) {
      await closeSidebar.click();
    } else {
      await page
        .locator('[data-testid="context-sidebar-backdrop"]')
        .click({ position: { x: 5, y: 400 } });
    }
  }
  await expect(contextSidebar).toBeHidden();
  await expectTogglesAboveTranscript(page);
  await toggle.click();
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box, "panel bounding box").not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(481);
  expect(box!.y + box!.height).toBeLessThanOrEqual(801);

  // Give deferred work a bounded window to surface any late errors.
  await page.waitForTimeout(750);

  expect(
    pageErrors,
    `page errors:\n${pageErrors.map((entry) => `- ${entry}`).join("\n")}`,
  ).toEqual([]);
  expect(
    consoleErrors,
    `console errors:\n${consoleErrors.map((entry) => `- ${entry}`).join("\n")}`,
  ).toEqual([]);
});
