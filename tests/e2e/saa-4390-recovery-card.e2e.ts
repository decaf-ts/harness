// E2E verification for SAA-4363 / SAA-4390 (DECAF-895): the session auto-resume
// recovery card (inline chat-region card) and the sidebar **Recoverable** group.
//
// Boots the REAL compiled harness server with the deterministic mock LLM
// provider (`harness-mock-server.mjs`), serves the built Angular client with
// `harness-fixture-server.mjs`, and answers the optional `session-auto-resume`
// plugin status/view/decide/stream routes so the UI gate is exercised without
// the shared mock server allowlisting the plugin.
//
// Covered:
//   - with the plugin enabled: the sidebar group lists every interrupted
//     session with an `interrupted` badge and opens it; the chat card shows the
//     crash-loop note, the effective settled/unsettled policy chip, every row
//     status, the failed diagnostic, the selection-limit `recovery-more` note,
//     and the earlier-run acknowledgement.
//   - no decision request is sent before a user action under policy `ask`.
//   - Resume / Dismiss / Resume all / Dismiss all / Acknowledge each POST the
//     expected `/session-auto-resume/decide` body and the row transitions.
//   - with the plugin disabled: no card, no group, no `resume.*` copy, and a
//     direct `/session-auto-resume` request is a real 404.
//
// Screenshots (system + dark, en + pt) are written under
// `harness/workdocs/screenshots/SAA-4363-recovery-card/`.

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { test, expect, type APIRequestContext, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_RECOVERY_API_PORT ?? 3096}`;

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = resolve(
  HERE,
  "../../workdocs/screenshots/SAA-4363-recovery-card",
);

const RECOVERY_PLUGIN_STATUS = {
  name: "@decaf-ts/harness-session-auto-resume",
  id: "session-auto-resume",
  version: "0.1.0",
  directory: "/fixtures/session-auto-resume",
  bundles: [],
  enabled: true,
};

interface Item {
  sessionId: string;
  title?: string;
  status: string;
  error?: string;
  errorCode?: string;
}

interface EarlierRun {
  runId: string;
  startedAt: number;
  items: Array<{ sessionId: string; status: string; error?: string }>;
}

interface RecoveryView {
  previousRun: "settled" | "unsettled";
  policy: "resume" | "ask" | "off";
  unsettledPolicy: "resume" | "ask" | "off";
  selectionLimit: number;
  items: Item[];
  earlierRuns: EarlierRun[];
}

interface Decision {
  resume?: string[];
  dismiss?: string[];
  acknowledge?: string[];
}

interface RoutesState {
  current: RecoveryView;
  decisions: Decision[];
  requests: string[];
}

function crashLoopView(): RecoveryView {
  return {
    previousRun: "unsettled",
    policy: "resume",
    unsettledPolicy: "ask",
    selectionLimit: 2,
    items: [
      {
        sessionId: "s-await-1",
        title: "Crashed deploy",
        status: "awaiting-decision",
      },
      {
        sessionId: "s-await-2",
        title: "Interrupted refactor",
        status: "awaiting-decision",
      },
      {
        sessionId: "s-await-3",
        title: "Paused migration",
        status: "awaiting-decision",
      },
      { sessionId: "s-queued", title: "Queued run", status: "queued" },
      { sessionId: "s-resumed", title: "Finished run", status: "resumed" },
      {
        sessionId: "s-failed",
        title: "Failed run",
        status: "failed",
        error: "The continuation could not start",
        errorCode: "llm",
      },
    ],
    earlierRuns: [
      {
        runId: "run-earlier",
        startedAt: 1_700_000_000_000,
        items: [{ sessionId: "old-1", status: "resumed" }],
      },
    ],
  };
}

function twoUndecidedView(): RecoveryView {
  return {
    previousRun: "settled",
    policy: "ask",
    unsettledPolicy: "ask",
    selectionLimit: 10,
    items: [
      { sessionId: "s-a", title: "First crash", status: "awaiting-decision" },
      { sessionId: "s-b", title: "Second crash", status: "awaiting-decision" },
    ],
    earlierRuns: [],
  };
}

function applyDecision(view: RecoveryView, decision: Decision): RecoveryView {
  const resumed = decision.resume ?? [];
  const dismissed = decision.dismiss ?? [];
  const acknowledged = decision.acknowledge ?? [];
  return {
    ...view,
    items: view.items
      .filter((item) => !dismissed.includes(item.sessionId))
      .map((item) =>
        resumed.includes(item.sessionId) && item.status === "awaiting-decision"
          ? { ...item, status: "queued" }
          : item,
      ),
    earlierRuns: view.earlierRuns.filter(
      (run) => !acknowledged.includes(run.runId),
    ),
  };
}

async function installRoutes(
  page: Page,
  state: RoutesState,
  enabled: boolean,
): Promise<void> {
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/session-auto-resume")) {
      state.requests.push(`${request.method()} ${path}`);
    }
  });

  if (enabled) {
    await page.route("**/plugins", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          RECOVERY_PLUGIN_STATUS,
          {
            name: "@decaf-ts/harness-files",
            id: "files",
            version: "0.1.0",
            directory: "/fixtures/files",
            bundles: ["base"],
            enabled: true,
          },
          {
            name: "@decaf-ts/harness-terminal",
            id: "terminal",
            version: "0.1.0",
            directory: "/fixtures/terminal",
            bundles: ["base"],
            enabled: true,
          },
        ]),
      }),
    );

    await page.route("**/session-auto-resume/stream", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        headers: { "cache-control": "no-store" },
        body: "",
      }),
    );

    await page.route("**/session-auto-resume/decide", async (route) => {
      const decision = (route.request().postDataJSON() ?? {}) as Decision;
      state.decisions.push(decision);
      state.current = applyDecision(state.current, decision);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(state.current),
      });
    });

    await page.route("**/session-auto-resume", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(state.current),
      }),
    );
  }

  // Baseline-noise neutralizers shared with the other Phase-2 runners: no
  // plugin UI bundles, no contribution catalog, no terminal interactions.
  await page.route(/\/plugins\/[^/]+\/ui\/index\.js(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "export {};",
    }),
  );
  await page.route("**/plugins/ui-contributions*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        catalogRevision: 1,
        panels: [],
        pages: [],
        flow: [],
        theme: [],
        locales: [],
        byKind: {},
      }),
    }),
  );
  await page.route("**/sse/catalog/stream*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      headers: { "cache-control": "no-store" },
      body: "",
    }),
  );
  await page.route(/\/terminal\/interactions(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );

  await page.addInitScript((apiBase: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      apiBase;
  }, API_BASE);
}

function collectErrors(page: Page): { console: string[]; page: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) =>
    pageErrors.push(`${error.name}: ${error.message}`),
  );
  return { console: consoleErrors, page: pageErrors };
}

async function openChat(
  page: Page,
  request: APIRequestContext,
  tag: string,
): Promise<string> {
  const sessionId = `saa-4390-${tag}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const created = await request.post(`${API_BASE}/sessions`, {
    data: { sessionId, title: "Recovery card" },
    headers: { "content-type": "application/json" },
  });
  expect(created.ok(), `create session status ${created.status()}`).toBeTruthy();

  const response = await page.goto(`/chat/${sessionId}`, {
    waitUntil: "domcontentloaded",
  });
  expect(response, "navigation response").not.toBeNull();
  expect(response?.ok(), `document status ${response?.status()}`).toBe(true);
  await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", {
    timeout: 30_000,
  });
  return sessionId;
}

function normalize(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

test.describe("session auto-resume recovery card", () => {
  test.beforeAll(() => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("renders the Recoverable group and crash-loop card, then resumes, dismisses, and acknowledges", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    const state: RoutesState = {
      current: crashLoopView(),
      decisions: [],
      requests: [],
    };
    await installRoutes(page, state, true);

    await page.setViewportSize({ width: 1440, height: 900 });
    await openChat(page, request, "enabled");

    const group = page.locator('[data-testid="recoverable-group"]');
    await expect(group).toBeVisible({ timeout: 30_000 });
    await expect(group.locator('[data-testid="recoverable-label"]')).toHaveText("Recoverable");
    const groupItems = group.locator("button");
    await expect(groupItems).toHaveCount(3);
    for (const id of ["s-await-1", "s-await-2", "s-await-3"]) {
      const entry = page.locator(`[data-testid="recoverable-${id}"]`);
      await expect(entry).toBeVisible();
      await expect(entry.locator('[data-testid="recoverable-badge"]')).toHaveText("interrupted");
    }

    const card = page.locator('[data-testid="recovery-card"]');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("data-previous-run", "unsettled");
    await expect(card).toHaveAttribute("data-policy", "ask");
    await expect(page.locator('[data-testid="recovery-crash-loop"]')).toContainText(
      "crash loop",
    );
    await expect(page.locator('[data-testid="recovery-policy-chip"]')).toHaveText(
      "policy: ask",
    );

    const rows = card.locator('[data-slot="row"]');
    await expect(rows).toHaveCount(5);
    await expect(
      page.locator('[data-testid="recovery-row-s-await-1"]'),
    ).toHaveAttribute("data-status", "awaiting-decision");
    await expect(
      page.locator('[data-testid="recovery-row-s-queued"]'),
    ).toHaveAttribute("data-status", "queued");
    await expect(
      page.locator('[data-testid="recovery-row-s-resumed"]'),
    ).toHaveAttribute("data-status", "resumed");
    await expect(
      page.locator('[data-testid="recovery-row-s-failed"]'),
    ).toHaveAttribute("data-status", "failed");
    await expect(
      page.locator('[data-testid="recovery-row-s-failed"] [data-testid="recovery-row-error"]'),
    ).toHaveText("The continuation could not start");
    await expect(page.locator('[data-testid="recovery-more"]')).toHaveText(
      "+1 more sessions need a decision",
    );
    await expect(
      page.locator('[data-testid="recovery-earlier-run-earlier"]'),
    ).toBeVisible();

    // No decision before a user action under policy `ask`.
    expect(state.decisions).toHaveLength(0);
    expect(
      state.requests.some((entry) =>
        entry.startsWith("GET /session-auto-resume"),
      ),
    ).toBe(true);
    expect(state.requests.filter((entry) => entry.startsWith("POST"))).toEqual(
      [],
    );

    // EN screenshots: system (light) + dark.
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(0);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "en-system.png"),
      fullPage: false,
    });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(1);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "en-dark.png"),
      fullPage: false,
    });

    // Per-row Resume transitions the row and posts the decision.
    await page.locator('[data-testid="recovery-resume-s-await-1"] button').click();
    await expect(
      page.locator('[data-testid="recovery-row-s-await-1"]'),
    ).toHaveAttribute("data-status", "queued");
    expect(state.decisions[0]).toEqual({ resume: ["s-await-1"] });

    // Switch to pt. The card and the sidebar group are OnPush, so the language
    // switch only re-renders them on the next view change; the Dismiss below
    // provides that change before the pt screenshots.
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(0);
    await page.locator("#harness-language-toggle").click();
    await expect(page.locator("#harness-language-toggle")).toContainText(
      "English",
    );

    // Per-row Dismiss removes the row and posts the decision (and re-renders).
    await page.locator('[data-testid="recovery-dismiss-s-await-2"] button').click();
    await expect(
      page.locator('[data-testid="recovery-row-s-await-2"]'),
    ).toHaveCount(0);
    expect(state.decisions[1]).toEqual({ dismiss: ["s-await-2"] });

    await expect(group.locator('[data-testid="recoverable-label"]')).toHaveText("Recuperável");
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "pt-system.png"),
      fullPage: false,
    });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(1);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "pt-dark.png"),
      fullPage: false,
    });

    // Acknowledge deletes the earlier run report.
    await page.locator('[data-testid="recovery-ack-run-earlier"] button').click();
    await expect(
      page.locator('[data-testid="recovery-earlier-run-earlier"]'),
    ).toHaveCount(0);
    expect(state.decisions[2]).toEqual({ acknowledge: ["run-earlier"] });

    expect(state.decisions).toHaveLength(3);
    expect(errors.page).toEqual([]);
    expect(
      errors.console.filter((line) => line.includes("session-auto-resume")),
    ).toEqual([]);
  });

  test("Resume all posts every undecided id", async ({ page, request }) => {
    test.setTimeout(120_000);
    const state: RoutesState = {
      current: twoUndecidedView(),
      decisions: [],
      requests: [],
    };
    await installRoutes(page, state, true);
    await openChat(page, request, "resume-all");

    const card = page.locator('[data-testid="recovery-card"]');
    await expect(card).toBeVisible({ timeout: 30_000 });
    expect(state.decisions).toHaveLength(0);

    await page.locator('[data-testid="recovery-resume-all"] button').click();
    await expect(
      page.locator('[data-testid="recovery-row-s-a"]'),
    ).toHaveAttribute("data-status", "queued");
    await expect(
      page.locator('[data-testid="recovery-row-s-b"]'),
    ).toHaveAttribute("data-status", "queued");
    expect(state.decisions).toEqual([{ resume: ["s-a", "s-b"] }]);
  });

  test("Dismiss all posts every undecided id and clears the card", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const state: RoutesState = {
      current: twoUndecidedView(),
      decisions: [],
      requests: [],
    };
    await installRoutes(page, state, true);
    await openChat(page, request, "dismiss-all");

    await expect(page.locator('[data-testid="recovery-card"]')).toBeVisible({
      timeout: 30_000,
    });
    expect(state.decisions).toHaveLength(0);

    await page.locator('[data-testid="recovery-dismiss-all"] button').click();
    await expect(page.locator('[data-testid="recovery-card"]')).toHaveCount(0);
    expect(state.decisions).toEqual([{ dismiss: ["s-a", "s-b"] }]);
  });

  test("renders nothing and makes no recovery request when the plugin is disabled", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const state: RoutesState = {
      current: crashLoopView(),
      decisions: [],
      requests: [],
    };
    await installRoutes(page, state, false);
    await openChat(page, request, "disabled");

    // Give the plugin gate a chance to settle before asserting absence.
    await page.waitForTimeout(1_000);

    await expect(page.locator('[data-testid="recovery-card"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="recoverable-group"]')).toHaveCount(
      0,
    );
    await expect(page.getByText("Recoverable", { exact: true })).toHaveCount(0);
    const bodyText = normalize(await page.locator("body").innerText());
    expect(bodyText).not.toContain("Some sessions were interrupted");
    expect(bodyText).not.toContain("Earlier recovery runs");
    expect(bodyText).not.toMatch(/resume\.(card|row|policy|earlier)/);
    expect(state.requests).toEqual([]);

    // The route is genuinely unmounted on the real server.
    const direct = await request.get(`${API_BASE}/session-auto-resume`);
    expect(direct.status()).toBe(404);
  });
});
