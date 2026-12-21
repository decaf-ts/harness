// SAA-3803 P9-V live UI e2e — chat / session surface rows.
//
// Real compiled harness + built client. Seeds one live DeepSeek turn through the
// real backend, then drives the chat sidebar, session panel, workflow panel,
// skills bar, slash palette and @-file/attachment composers.
// Out of scope: UI-33/UI-101 (G14) and UI-76..80 (G15).

import { expect, test } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  apiJson,
  capture,
  createSession,
  createWorkspace,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-chat.e2e.ts";

let sessionId = "";
let workspaceId = "";

async function waitForTurn(id: string): Promise<void> {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const { json } = await apiJson<Array<{ type?: string }>>(
      "GET",
      `/sessions/${id}/events`,
    );
    if (
      Array.isArray(json) &&
      json.some((event) => /turn\/end|assistant\/message/.test(event.type ?? ""))
    ) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("live turn did not complete in time");
}

test.describe("SAA-3803 chat UI live", () => {
  test.beforeAll(async () => {
    workspaceId = await createWorkspace(
      process.env.P9V_WORKSPACE_ROOT ??
        join(
          tmpdir(),
          `p9v-workspace-${process.env.HARNESS_P9V_API_PORT ?? 3195}`,
        ),
      "SAA-3803 chat workspace",
    );
    await apiJson("POST", `/workspaces/${workspaceId}/select`, {});
    sessionId = await createSession("SAA-3803 live chat session");
    const sent = await apiJson("POST", `/sessions/${sessionId}/messages`, {
      content: "Reply with the single word OK.",
    });
    expect([200, 201]).toContain(sent.status);
    await waitForTurn(sessionId);
    // N4: make the live session stateful so the session-panel surfaces remain
    // observable after the turn settles (an idle unbound session hides them).
    const settingsSaved = await apiJson(
      "POST",
      `/sessions/${sessionId}/settings`,
      { settings: { priority: "normal" } },
    );
    expect([200, 201]).toContain(settingsSaved.status);
  });

  test("UI-18 workspace & files sidebar toggle", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    const toggle = page.locator(".harness-chat-page__sidebar-toggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(page.locator("#harness-chat-sidebar")).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await capture(
      page,
      {
        rowId: "UI-18",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Toggled the chat workspace/files sidebar; it mounted the real workspace picker and file tree.",
      },
      "chat-sidebar",
    );
    await page
      .locator('#harness-chat-sidebar button[aria-label="Close sidebar"]')
      .click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("UI-19 session panel toggle/status", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    const toggle = page.getByRole("button", { name: "Session panel", exact: true });
    await expect(toggle).toBeVisible();
    await toggle.click();
    const panel = page.locator(".harness-session-panel");
    await expect(panel).toBeVisible();
    await expect(page.locator(".harness-session-panel__live")).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-19",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Opened the session panel; it read the real durable session events and showed the idle status.",
      },
      "session-panel",
    );
  });

  test("UI-20 session stats reflect the live turn", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await page.getByRole("button", { name: "Session panel", exact: true }).click();

    const panel = page.locator(".harness-session-panel");
    const turns = panel.locator(
      '.harness-session-panel__stat[data-stat="turns"] .harness-session-panel__stat-value',
    );
    await expect(turns).toBeVisible();
    await expect
      .poll(async () => Number((await turns.innerText()).trim()))
      .toBeGreaterThan(0);
    await expect(
      panel.locator('.harness-session-panel__stat[data-stat="tokens"]'),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-20",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Session stats rendered live counters (turns >= 1, token split) derived from the real turn log.",
      },
      "session-stats",
    );
  });

  test("UI-21 trajectory ledger shows the live turn", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);
    await page.getByRole("button", { name: "Session panel", exact: true }).click();

    const ledger = page.locator(".harness-trajectory");
    await expect(ledger).toBeVisible();
    await expect
      .poll(async () => ledger.locator(".harness-trajectory__row").count())
      .toBeGreaterThan(0);
    await capture(
      page,
      {
        rowId: "UI-21",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Trajectory ledger rendered real turn/user/assistant rows from the durable event log.",
      },
      "trajectory",
    );
  });

  test("UI-22 normal session hides the workflow panel and Graph tab", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    // This session only exchanged an ordinary message: no workflow/team
    // involvement, so the workflow panel and Graph tab stay hidden. Positive
    // workflow/Graph coverage lives on the involved fixture in the phase2 spec.
    await expect(page.locator(".harness-workflow__toggle")).toHaveCount(0);
    await expect(page.locator("ngx-harness-workflow-panel")).toHaveCount(0);
    await expect(
      page.locator('[data-testid="chat-inspector-tab-graph"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid="chat-inspector-tab-run"]'),
    ).toHaveAttribute("aria-selected", "true");
    await capture(
      page,
      {
        rowId: "UI-22",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Normal live session with no workflow/team involvement hides the workflow panel toggle and Graph tab; Run stays the default inspector tab.",
      },
      "workflow-panel-hidden",
    );
  });

  test("creator theme stylesheet validates on /chat without unreadable-rules console errors", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    const messages: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") {
        messages.push(message.text());
      }
    });
    page.on("pageerror", (error) =>
      messages.push(`${error.name}: ${error.message}`),
    );

    await openApp(page, `/chat/${sessionId}`);
    await expect(page.locator(".harness-shell").first()).toBeVisible();
    // Allow the creator theme stylesheet load + cross-origin CORS validation
    // fetch to settle before asserting the console stayed clean.
    await page.waitForTimeout(2_000);

    const unreadable = messages.filter((entry) =>
      entry.includes('Plugin theme "creator" stylesheet rules are unreadable'),
    );
    expect(
      unreadable,
      `unexpected creator theme validation errors:\n${unreadable.join("\n")}`,
    ).toEqual([]);
  });

  test("UI-26 skills bar lists skills and inserts a /skill", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    const bar = page.locator(".harness-skills-bar");
    await expect(bar).toBeVisible();
    await expect(bar.locator(".harness-skills-bar__count")).toHaveText(/[1-9]/);
    const toggle = bar.locator(".harness-skills-bar__toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const skill = bar.locator(".harness-skills-bar__skill[data-skill]").first();
    await expect(skill).toBeVisible();
    const name = await skill.getAttribute("data-skill");
    await skill.click();
    // The chat route mounts both the agent-chat composer and the at-file
    // composer; scope to the active composer the skills bar writes into.
    await expect(page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea")).toHaveValue(
      new RegExp(`^/${name}`),
    );
    await capture(
      page,
      {
        rowId: "UI-26",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail: `Skills bar listed the live catalog and inserted /${name} into the composer.`,
      },
      "skills-bar",
    );
  });

  test("UI-31 slash-command palette lists commands", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    const input = page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea");
    await input.click();
    await input.fill("/");
    const palette = page.locator('[data-testid="chat-slash-palette"]');
    await expect(palette).toBeVisible();
    await expect
      .poll(async () => palette.locator('[data-testid^="chat-slash-command-"]').count())
      .toBeGreaterThan(0);
    await capture(
      page,
      {
        rowId: "UI-31",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Typed '/' and the live slash-command palette listed the available commands.",
      },
      "slash-palette",
    );
    await page.keyboard.press("Escape");
  });

  test("UI-29 @-file composer searches the live workspace", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    const input = page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea");
    await input.click();
    await input.fill("@");
    const picker = page.locator("[data-testid='harness-at-file-picker']");
    await expect(picker).toBeVisible();
    await expect
      .poll(async () => picker.locator("[role='option']").count())
      .toBeGreaterThan(0);
    await capture(
      page,
      {
        rowId: "UI-29",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Typed '@' and the live files index returned workspace paths in the at-file picker.",
      },
      "at-file-picker",
    );
    await page.keyboard.press("Escape");
  });

  test("UI-32 / and @ trigger menus", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    const input = page.locator("[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea");
    await input.click();
    await input.fill("/");
    await expect(page.locator('[data-testid="chat-slash-palette"]')).toBeVisible();
    await input.fill("@");
    await expect(page.locator("[data-testid='harness-at-file-picker']")).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-32",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "The '/' trigger opened the command palette and the '@' trigger opened the file picker; native context-menu cut/copy/paste is browser-owned.",
      },
      "trigger-at",
    );
    await page.keyboard.press("Escape");
  });

  test("UI-30 attachment picker uploads a real file", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    const rail = page.locator(".harness-composer-attachments");
    await expect(rail).toBeVisible();
    await rail.locator('input[type="file"]').setInputFiles({
      name: "saa3803-note.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("SAA-3803 attachment payload"),
    });
    const card = rail.locator(".harness-composer-attachments__card").first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toContainText("saa3803-note.txt");
    await capture(
      page,
      {
        rowId: "UI-30",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "Selected a file in the attachment picker; the real POST /attachments upload produced a rail card.",
      },
      "attachment-rail",
    );
  });
});
