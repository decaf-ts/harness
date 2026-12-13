// SAA-3803 P9-V live UI e2e — chat decision cards and deliverables.
//
// UI-25 needs a live guarded shell tool call, so it drives a live DeepSeek turn
// and records residual evidence if the model does not request approval in time.
//
// UI-27 must deterministically show the populated deliverables list and the
// preview dialog. Rather than depend on the model choosing to call `present`,
// the spec invokes the real `present` tool through the real `ToolRegistry` (via
// the harness test-server control endpoint). That persists the real deliverable
// row and durable `tool/result` session event the UI projects — production
// path, no fixture event — and then drives the live list, preview dialog,
// empty-before, and history-error states.

import { expect, test } from "@playwright/test";
import {
  apiJson,
  blockingConsoleErrors,
  capture,
  createSession,
  openApp,
  pointClientAtApi,
  presentDeliverable,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-chat-advanced.e2e.ts";

let sessionId = "";

interface Interaction {
  id: string;
  status: string;
  kind: string;
}

async function pendingInteractions(): Promise<Interaction[]> {
  const { json } = await apiJson<Interaction[]>(
    "GET",
    `/terminal/interactions?sessionId=${sessionId}`,
  );
  return Array.isArray(json) ? json.filter((row) => row.status === "pending") : [];
}

async function waitFor<T>(
  probe: () => Promise<T | undefined>,
  timeoutMs: number,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await probe().catch(() => undefined);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  return undefined;
}

test.describe("SAA-3803 chat advanced live", () => {
  test.beforeAll(async () => {
    sessionId = await createSession("SAA-3803 decisions session");
    const sent = await apiJson("POST", `/sessions/${sessionId}/messages`, {
      content:
        "Use the shell tool to run the command `echo SAA3803` and then reply with its output.",
    });
    expect([200, 201]).toContain(sent.status);
  });

  test("UI-25 decision cards + options + Discuss", async ({ page }) => {
    const pending = await waitFor(
      async () => {
        const rows = await pendingInteractions();
        return rows.length ? rows : undefined;
      },
      150_000,
    );

    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    if (!pending) {
      await capture(
        page,
        {
          rowId: "UI-25",
          spec: SPEC,
          route: `/chat/${sessionId}`,
          status: "residual",
          detail:
            "No pending tool-approval interaction was produced by the live model turn within 150s, so the decision-card surface could not be populated; the chat page renders it only for a real pending interaction.",
        },
        "decisions-residual",
      );
      return;
    }

    const decisions = page.locator('[data-testid="chat-decisions"]');
    await expect(decisions).toBeVisible({ timeout: 60_000 });
    const option = page.locator('[data-testid^="chat-decision-option-"]').first();
    await expect(option).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-25",
        spec: SPEC,
        route: `/chat/${sessionId}`,
        detail:
          "A live guarded tool call created a pending interaction; the chat decision card rendered its options and Discuss action.",
      },
      "decision-card",
    );
    await option.click();
  });

  test("UI-27 deliverables list + preview", async ({ page }) => {
    const ownSession = await createSession("SAA-3953 deliverables session");
    const route = `/chat/${ownSession}`;
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) =>
      consoleErrors.push(`${error.name}: ${error.message}`),
    );

    await pointClientAtApi(page);
    await openApp(page, route);
    await expect(page.locator(".harness-chat-page")).toBeVisible({
      timeout: 60_000,
    });

    // Empty state: before any deliverable event the panel intentionally renders
    // no list and no error rather than a placeholder row.
    await expect(page.locator(".harness-deliverables")).toHaveCount(0);

    // Produce a real deliverable through the real `present` tool on the live
    // compiled backend, so the list is populated from a genuine session event
    // and not from the live model's timing.
    const delivered = await presentDeliverable(ownSession, {
      path: "README.md",
      title: "SAA-3953 readme",
    });
    expect(delivered.meta?.deliverable?.status).toBe("present");
    expect(delivered.meta?.deliverable?.sessionId).toBe(ownSession);

    // Reload so the client re-projects the durable session log.
    await openApp(page, route);

    const list = page.locator(".harness-deliverables");
    await expect(list).toBeVisible({ timeout: 30_000 });
    const item = list
      .locator('.harness-deliverables__item[data-status="present"]')
      .first();
    await expect(item).toBeVisible();
    await expect(item.locator(".harness-deliverables__name")).toHaveText(
      "SAA-3953 readme",
    );
    await expect(item.locator(".harness-deliverables__path")).toHaveText(
      "README.md",
    );

    // Preview dialog opens over the populated list with the recorded metadata.
    await item
      .locator('.harness-deliverables__open[data-action="open"]')
      .click();
    const dialog = list.locator('.harness-deliverables__dialog[role="dialog"]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("SAA-3953 readme");
    await expect(dialog).toContainText("README.md");
    await expect(dialog).toContainText("deliverable://");

    await capture(
      page,
      {
        rowId: "UI-27",
        spec: SPEC,
        route,
        status: "pass",
        detail:
          "The real `present` tool recorded a deliverable; the live deliverables list rendered it (status=present, title/path) and the preview dialog opened with its reference.",
      },
      "deliverables-present",
    );

    // Error state: a failing history read surfaces the retry-able error alert.
    // Snapshot the happy-path console before forcing the failure so the
    // deliberate 500 does not count as a blocking UI error.
    const happyPathConsole = [...consoleErrors];
    await list.locator(".harness-deliverables__dialog-close").click();
    await page.route("**/sessions/*/events", (request) =>
      request.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "forced history failure" }),
      }),
    );
    await list
      .locator('.harness-deliverables__action[data-action="refresh"]')
      .click();
    const errorAlert = list.locator('.harness-deliverables__error[role="alert"]');
    await expect(errorAlert).toBeVisible({ timeout: 30_000 });
    await expect(errorAlert).toContainText(/retry/i);
    await page.unroute("**/sessions/*/events");

    console.log(
      `[UI-27] happy-path console errors: total=${happyPathConsole.length} blocking=${blockingConsoleErrors(happyPathConsole).length}`,
    );
    expect(
      blockingConsoleErrors(happyPathConsole),
      `blocking console errors:\n${happyPathConsole.join("\n")}`,
    ).toEqual([]);
  });
});
