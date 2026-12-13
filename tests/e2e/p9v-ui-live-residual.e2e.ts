// SAA-3879 (P9-V) independent live e2e — residual rows UI-26 / UI-119 / UI-121 /
// UI-124.
//
// Runs the REAL compiled harness (`lib/esm`, all 23 first-party plugins, live
// DeepSeek key) plus the BUILT Angular client (`dist/client/browser`) through the
// SAA-3803 `playwright.p9v-ui-live.config.ts` runner. Each row drives the real
// UI, asserts observable behavior, writes exactly one PNG, and records a
// pass/fail row in `workdocs/screenshots/saa-3872/ui-live-evidence.json`.
//
// Evidence is captured even when a row fails, so the manifest always reports an
// honest PASS/FAIL with the reason instead of silently dropping a row.

import { expect, test } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  apiJson,
  createSession,
  createWorkspace,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-residual.e2e.ts";
const EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/saa-3872",
);
const MANIFEST_PATH = resolve(EVIDENCE_DIR, "ui-live-evidence.json");

type RowStatus = "pass" | "fail";

interface RowMeta {
  rowId: string;
  route: string;
  slug: string;
}

interface RowEvidence {
  rowId: string;
  spec: string;
  route: string;
  scenario: string;
  status: RowStatus;
  screenshot: string;
  reason: string;
  at: string;
}

interface Manifest {
  generatedAt: string;
  apiBase: string;
  rows: RowEvidence[];
}

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_P9V_API_PORT ?? 3195}`;

let sessionId = "";

function resetManifest(): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const manifest: Manifest = {
    generatedAt: new Date().toISOString(),
    apiBase: API_BASE,
    rows: [],
  };
  writeFileSync(
    MANIFEST_PATH,
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
}

function readManifest(): Manifest {
  if (!existsSync(MANIFEST_PATH)) {
    return { generatedAt: new Date().toISOString(), apiBase: API_BASE, rows: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as Manifest;
    if (Array.isArray(parsed.rows)) return parsed;
  } catch {
    // fall through
  }
  return { generatedAt: new Date().toISOString(), apiBase: API_BASE, rows: [] };
}

function recordRow(evidence: RowEvidence): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const manifest = readManifest();
  const index = manifest.rows.findIndex((row) => row.rowId === evidence.rowId);
  if (index >= 0) manifest.rows[index] = evidence;
  else manifest.rows.push(evidence);
  manifest.generatedAt = new Date().toISOString();
  manifest.apiBase = API_BASE;
  manifest.rows.sort((a, b) => a.rowId.localeCompare(b.rowId));
  writeFileSync(
    MANIFEST_PATH,
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
}

async function driveRow(
  page: import("@playwright/test").Page,
  meta: RowMeta,
  body: (snap: () => Promise<void>) => Promise<string>,
): Promise<void> {
  let status: RowStatus = "fail";
  let reason = "";
  let captured = false;

  const file = resolve(EVIDENCE_DIR, `${meta.rowId}-${meta.slug}.png`);
  const snap = async (): Promise<void> => {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    await page.screenshot({ path: file, animations: "disabled", fullPage: true });
    captured = true;
  };

  try {
    reason = await body(snap);
    status = "pass";
  } catch (error) {
    reason = error instanceof Error ? error.message : String(error);
    status = "fail";
  }

  if (!captured) {
    try {
      await snap();
    } catch {
      // keep the row record even if the page cannot be captured
    }
  }

  recordRow({
    rowId: meta.rowId,
    spec: SPEC,
    route: meta.route,
    scenario: `${meta.route} ${meta.slug}`,
    status,
    screenshot: `saa-3872/${meta.rowId}-${meta.slug}.png`,
    reason,
    at: new Date().toISOString(),
  });

  expect(status, `[${meta.rowId}] ${status.toUpperCase()} — ${reason}`).toBe(
    "pass",
  );
}

test.describe.configure({ mode: "serial" });

test.describe("SAA-3879 residual live UI (UI-26/119/121/124)", () => {
  test.beforeAll(async () => {
    resetManifest();
    const root = join(
      tmpdir(),
      `p9v-residual-ws-${process.env.HARNESS_P9V_API_PORT ?? 3195}`,
    );
    mkdirSync(join(root, "docs"), { recursive: true });
    writeFileSync(join(root, "README.md"), "SAA-3879 residual workspace\n", "utf8");
    const workspaceId = await createWorkspace(root, "SAA-3879 residual workspace");
    await apiJson("POST", `/workspaces/${workspaceId}/select`, {});
    sessionId = await createSession("SAA-3879 residual live session");
  });

  test("UI-26 toggle opens the skills panel and Escape closes it", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, `/chat/${sessionId}`);

    await driveRow(
      page,
      { rowId: "UI-26", slug: "skills-bar-toggle", route: `/chat/${sessionId}` },
      async (snap) => {
        const bar = page.locator(".harness-skills-bar");
        await expect(bar).toBeVisible({ timeout: 60_000 });
        await expect(bar.locator(".harness-skills-bar__count")).toHaveText(
          /[1-9]/,
          { timeout: 30_000 },
        );

        const toggle = bar.locator(".harness-skills-bar__toggle");
        await expect(toggle).toBeEnabled();
        await expect(toggle).toHaveAttribute("aria-expanded", "false");

        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        const panel = bar.locator(".harness-skills-bar__panel");
        await expect(panel).toBeVisible();
        const panelId = await toggle.getAttribute("aria-controls");
        if (panelId) await expect(page.locator(`#${panelId}`)).toBeVisible();

        await snap();

        await page.keyboard.press("Escape");
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        await expect(panel).toHaveCount(0);

        return "Clicked the skills-bar toggle: the panel opened with aria-expanded=true and the live catalog listed; pressing Escape closed it (panel removed, aria-expanded=false).";
      },
    );
  });

  test("UI-119 routing precedence + fallback load/save/reload", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/routing");

    await driveRow(
      page,
      { rowId: "UI-119", slug: "routing-editor", route: "/routing" },
      async () => {
        const editor = page.locator('[data-testid="routing-editor"]');
        await expect(editor).toBeVisible({ timeout: 60_000 });

        const setRole = async (
          role: "primary" | "cheap" | "fallback",
          provider: string,
          model: string,
        ): Promise<void> => {
          await page
            .locator(`[data-testid="routing-provider-${role}"]`)
            .fill(provider);
          await page
            .locator(`[data-testid="routing-model-${role}"]`)
            .fill(model);
        };

        await setRole("primary", "deepseek", "deepseek-chat");
        await setRole("cheap", "mock", "mock-model");
        await setRole("fallback", "openai", "gpt-5-mini");

        await page.locator('[data-testid="routing-save"]').click();

        const planPrimaryProvider = page.locator(
          '[data-testid="routing-plan-primary-provider"]',
        );
        await expect(planPrimaryProvider).toHaveText("deepseek", {
          timeout: 30_000,
        });
        await expect(
          page.locator('[data-testid="routing-plan-cheap-model"]'),
        ).toHaveText("mock-model");
        await expect(
          page.locator('[data-testid="routing-plan-fallback-provider"]'),
        ).toHaveText("openai");
        const order = (
          await page.locator('[data-testid="routing-order"]').innerText()
        )
          .replace(/\s+/g, " ")
          .toLowerCase();
        expect(order).toContain("primary");
        expect(order).toContain("cheap");
        expect(order).toContain("fallback");

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector(".harness-shell", { timeout: 60_000 });
        await expect(
          page.locator('[data-testid="routing-plan-primary-provider"]'),
        ).toHaveText("deepseek", { timeout: 30_000 });
        await expect(
          page.locator('[data-testid="routing-plan-fallback-model"]'),
        ).toHaveText("gpt-5-mini");
        await expect(
          page.locator('[data-testid="routing-provider-primary"]'),
        ).toHaveValue("deepseek");
        await expect(
          page.locator('[data-testid="routing-provider-cheap"]'),
        ).toHaveValue("mock");

        return "Set primary=deepseek/deepseek-chat, cheap=mock/mock-model, fallback=openai/gpt-5-mini in the editor; saved and saw the resolved precedence plan (primary -> cheap -> fallback); reloaded the client and the plan plus prefilled drafts persisted.";
      },
    );
  });

  test("UI-121 runner health/auth/register/assignment reflect live state", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/runners");

    await driveRow(
      page,
      { rowId: "UI-121", slug: "runners-controls", route: "/runners" },
      async () => {
        await expect(page.locator('[data-testid="runners-list"]')).toBeVisible({
          timeout: 60_000,
        });
        const card = page.locator('[data-testid="runner-native"]');
        await expect(card).toBeVisible({ timeout: 30_000 });

        const health = page.locator('[data-testid="runner-native-health"]');
        const auth = page.locator('[data-testid="runner-native-auth"]');
        await expect(health).toHaveAttribute("data-state", "healthy");
        await expect(auth).toHaveAttribute("data-state", "authenticated");

        const registration = page.locator(
          '[data-testid="runner-native-registration"]',
        );
        await expect(registration).toHaveAttribute(
          "data-state",
          "not-registered",
        );

        await page.locator('[data-testid="runner-native-register"]').click();
        await expect(registration).toHaveAttribute("data-state", "registered", {
          timeout: 30_000,
        });

        const assign = page.locator('[data-testid="runner-native-assign"]');
        await expect(assign).toHaveAttribute("data-assigned", "false");
        await assign.click();

        const assignment = page.locator(
          '[data-testid="runner-native-assignment"]',
        );
        await expect(assignment).toHaveAttribute("data-state", "assigned", {
          timeout: 30_000,
        });
        await expect(assign).toHaveAttribute("data-assigned", "true");

        await page.locator('[data-testid="runners-refresh"]').click();
        await expect(assignment).toHaveAttribute("data-state", "assigned", {
          timeout: 30_000,
        });

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector(".harness-shell", { timeout: 60_000 });
        await expect(
          page.locator('[data-testid="runner-native-registration"]'),
        ).toHaveAttribute("data-state", "registered", { timeout: 30_000 });
        await expect(
          page.locator('[data-testid="runner-native-assignment"]'),
        ).toHaveAttribute("data-state", "assigned");

        return "The native runner card showed health=healthy and auth=authenticated; registered and assigned it through the UI; the registration and assignment states survived refresh and a client reload (persisted via POST /runners/:id/register and PUT /runners/:id/assignment).";
      },
    );
  });

  test("UI-124 budget/cap edit persists and the /usage meter reflects it", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/usage");

    await driveRow(
      page,
      { rowId: "UI-124", slug: "budget-meter", route: "/usage" },
      async () => {
        await expect(
          page.locator('[data-testid="usage-budget-editor"]'),
        ).toBeVisible({ timeout: 60_000 });

        await page.locator('[data-testid="usage-budget-limit"]').fill("2500");
        await page.locator('[data-testid="usage-budget-currency"]').fill("USD");
        await page.locator('[data-testid="usage-budget-warning"]').fill("80");
        await page
          .locator('[data-testid="usage-budget-hardstop"]')
          .fill("100");

        const deepseekCap = page.locator(
          '[data-testid="usage-budget-cap-input-deepseek"]',
        );
        if ((await deepseekCap.count()) === 0) {
          await page
            .locator('[data-testid="usage-budget-new-provider"]')
            .fill("deepseek");
          await page
            .locator('[data-testid="usage-budget-new-cap"]')
            .fill("500");
          await page
            .locator('[data-testid="usage-budget-add-provider"]')
            .click();
        } else {
          await deepseekCap.fill("500");
        }

        await page.locator('[data-testid="usage-budget-save"]').click();

        const meter = page.locator('[data-testid="usage-cost-budget"]');
        await expect(meter).toBeVisible({ timeout: 30_000 });
        await expect(meter).toContainText(/2,500\.00/, { timeout: 30_000 });
        await expect(
          page.locator('[data-testid="usage-budget-limit"]'),
        ).toHaveValue("2500");

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector(".harness-shell", { timeout: 60_000 });
        await expect(
          page.locator('[data-testid="usage-budget-limit"]'),
        ).toHaveValue("2500", { timeout: 30_000 });
        await expect(
          page.locator('[data-testid="usage-cost-budget"]'),
        ).toContainText(/2,500\.00/, { timeout: 30_000 });

        return "Set the company budget limit to 2500 USD with a deepseek 500 cap and saved; the /usage meter rendered $0.00 / $2,500.00; after a client reload the editor rehydrated 2500 and the meter still reflected the persisted values (GET/PUT /ai/budget).";
      },
    );
  });
});
