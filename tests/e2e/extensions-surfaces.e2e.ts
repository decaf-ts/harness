// M5 extensions-surfaces end-to-end coverage (SAA-3396).
//
// Drives the built Angular client (`dist/client/browser`) through the shared
// static fixture host and a layered, stateful harness REST fixture
// (`extensions-api-mock.ts`). Covers the marketplace, creator console, inbox,
// and audit panels — loading/ready/disabled/error states, the interactions
// required by the M5 acceptance criteria, and the plugins-page tab
// composability gate.
//
// The four "disabled" scenarios (marketplace, creator, inbox, audit) assert
// the required behaviour (HTTP 404 → `disabled` state), and the creator
// request-list "Open" button asserts it opens the detail view. Both were
// previously unreachable: DEFECT-1 (panels compared a raw `HttpErrorResponse`
// while `HarnessApiClient` re-wraps every HTTP failure as a mapped
// `HarnessError`) and DEFECT-2 (a `@if (!selected(); as open)` alias shadowed
// the component `open()` method). The M5 source fix added `isNotFound()`
// (testing `HarnessError#code`) and removed the alias, so these are now plain
// passing tests rather than `test.fail` guards.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  creatorApprovalRequest,
  installExtensionsApi,
  SURFACE_PLUGINS,
  type ExtensionsApi,
} from "./extensions-api-mock";

const RETRY = "Retry";

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

function loading(panel: Locator): Locator {
  return panel.locator(".plugin-surface__state:not(.plugin-surface__state--error)");
}

function errorBox(panel: Locator): Locator {
  return panel.locator(".plugin-surface__state--error");
}

function banner(panel: Locator): Locator {
  return panel.locator(".plugin-surface__banner");
}

async function install(
  page: Page,
  options: Parameters<typeof installExtensionsApi>[1] = {},
): Promise<ExtensionsApi> {
  return installExtensionsApi(page, options);
}

/**
 * `/extensions` now renders the plugins tab host; the marketplace panel only
 * mounts once the Marketplace tab is selected (default tab is Installed).
 */
async function openExtensionsTab(page: Page, name: string): Promise<void> {
  await openApp(page, "/extensions");
  await page.getByRole("tab", { name, exact: true }).click();
}

// ---------------------------------------------------------------------------
// Marketplace panel
// ---------------------------------------------------------------------------

test.describe("marketplace panel", () => {
  test("shows loading, then the ready catalog", async ({ page }) => {
    const api = await install(page, { marketplace: { defer: true } });
    await openExtensionsTab(page, "Marketplace");
    const panel = page.locator("ngx-harness-marketplace-panel");

    await api.waitForRequest("marketplace");
    await expect(loading(panel)).toBeVisible();
    await api.release("marketplace");

    await expect(panel.locator(".plugin-surface__search")).toBeVisible();
    await expect(panel.locator(".plugin-card")).toHaveCount(4);
    await expect(panel.locator(".plugin-surface__count")).toContainText("4");
  });

  test("search and category filter narrow the catalog", async ({ page }) => {
    await install(page);
    await openExtensionsTab(page, "Marketplace");
    const panel = page.locator("ngx-harness-marketplace-panel");

    await expect(panel.locator(".plugin-card")).toHaveCount(4);

    const search = panel.locator(".plugin-surface__search");
    await search.fill("term");
    await expect(panel.locator(".plugin-card")).toHaveCount(1);
    await expect(panel.locator(".plugin-card__name")).toHaveText("Terminal");

    await search.fill("");
    await expect(panel.locator(".plugin-card")).toHaveCount(4);

    const category = panel.locator("select.plugin-surface__select");
    await expect(category.locator("option")).toHaveCount(5);
    await category.selectOption("context");
    await expect(panel.locator(".plugin-card")).toHaveCount(1);
    await expect(panel.locator(".plugin-card__name")).toHaveText("Memory");
  });

  test("install navigates to the creator console with install query params", async ({ page }) => {
    await install(page);
    await openExtensionsTab(page, "Marketplace");
    const panel = page.locator("ngx-harness-marketplace-panel");

    const terminal = panel.locator(".plugin-card", { hasText: "Terminal" });
    await terminal.getByRole("button", { name: "Install", exact: true }).click();

    await page.waitForURL(/\/creator\?/);
    const url = new URL(page.url());
    expect(url.pathname).toBe("/creator");
    expect(url.searchParams.get("action")).toBe("install");
    expect(url.searchParams.get("target")).toBe("@decaf-ts/harness-terminal");
    expect(url.searchParams.get("prompt")).toBe(
      "Install the plugin @decaf-ts/harness-terminal",
    );

    const creator = page.locator("ngx-harness-creator-console");
    await expect(creator.locator("#creator-prompt")).toHaveValue(
      "Install the plugin @decaf-ts/harness-terminal",
    );
    await expect(creator.locator("#creator-target")).toHaveValue(
      "@decaf-ts/harness-terminal",
    );
    await expect(creator.locator("#creator-action")).toHaveValue("install");
  });

  test("a non-404 failure shows the retry alert and retry refetches", async ({ page }) => {
    const api = await install(page, { marketplace: { mode: "error" } });
    await openExtensionsTab(page, "Marketplace");
    const panel = page.locator("ngx-harness-marketplace-panel");

    await expect(errorBox(panel)).toBeVisible();
    await expect(errorBox(panel)).toHaveAttribute("role", "alert");

    const before = api.requestsFor("/marketplace/catalog").length;
    await errorBox(panel).getByRole("button", { name: RETRY, exact: true }).click();
    await expect
      .poll(() => api.requestsFor("/marketplace/catalog").length)
      .toBeGreaterThan(before);
  });

  test(
    "404 catalog shows the installed-list fallback (disabled state)",
    async ({ page }) => {
      await install(page, { marketplace: { mode: "disabled" } });
      await openExtensionsTab(page, "Marketplace");
      const panel = page.locator("ngx-harness-marketplace-panel");

      await expect(banner(panel)).toBeVisible({ timeout: 3_000 });
      await expect(panel.locator(".plugin-card", { hasText: "harness-files" })).toBeVisible({
        timeout: 3_000,
      });
    },
  );
});

// ---------------------------------------------------------------------------
// Creator console panel
// ---------------------------------------------------------------------------

test.describe("creator console panel", () => {
  test("shows loading, then the ready request list", async ({ page }) => {
    const api = await install(page, { creator: { defer: true } });
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");

    await api.waitForRequest("creator");
    await expect(loading(panel)).toBeVisible();
    await api.release("creator");

    await expect(panel.locator("#creator-prompt")).toBeVisible();
    await expect(panel.locator(".plugin-list__item")).toHaveCount(1);
  });

  test("prefills prompt, target, and action from query params", async ({ page }) => {
    await install(page);
    await openApp(
      page,
      "/creator?prompt=Update+the+files+plugin&target=%40decaf-ts%2Fharness-files&action=update",
    );
    const panel = page.locator("ngx-harness-creator-console");

    await expect(panel.locator("#creator-prompt")).toHaveValue("Update the files plugin");
    await expect(panel.locator("#creator-target")).toHaveValue("@decaf-ts/harness-files");
    await expect(panel.locator("#creator-action")).toHaveValue("update");
  });

  test("create posts a draft request and opens it", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");

    await panel.locator("#creator-prompt").fill("Make a sample plugin");
    await panel.getByRole("button", { name: "Create request", exact: true }).click();

    await expect
      .poll(() => api.callsOf("POST", "/creator/requests").length)
      .toBe(1);
    const create = api.callsOf("POST", "/creator/requests")[0];
    expect(create.body).toMatchObject({ prompt: "Make a sample plugin" });

    await expect(panel.locator("h3.plugin-card__name").first()).toContainText(
      "Make a sample plugin",
    );
    await expect
      .poll(() => api.callsOf("GET", "/creator/requests/req-created-1/audit").length)
      .toBeGreaterThan(0);
  });

  test("stage buttons call the correct endpoints and advance state", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");

    // Create drafts a request and opens its detail view through the working
    // `create()` → `this.open()` code path; the request-list "Open" button is
    // covered separately by the request-list Open button test below.
    await panel.locator("#creator-prompt").fill("Stage flow plugin");
    await panel.getByRole("button", { name: "Create request", exact: true }).click();

    const id = "req-created-1";
    await expect(panel.getByRole("button", { name: "Plan", exact: true })).toBeVisible();

    await panel.getByRole("button", { name: "Plan", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Build preview", exact: true })).toBeVisible();

    await panel.getByRole("button", { name: "Build preview", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Approve", exact: true })).toBeVisible();
    const applyBeforeApproval = panel.getByRole("button", { name: "Apply", exact: true });
    await expect(applyBeforeApproval).toBeVisible();
    await expect(applyBeforeApproval).toBeDisabled();

    // Explicit confirmation: opening the confirmation does not POST; cancel
    // leaves the request untouched.
    await panel.getByRole("button", { name: "Approve", exact: true }).click();
    const confirm = panel.locator('[data-testid="creator-confirm"]');
    await expect(confirm).toBeVisible();
    await expect(confirm).toHaveAttribute("data-confirm-kind", "approve");
    await expect(confirm).toContainText("digest-req-created-1");
    expect(api.callsOf("POST", `/creator/requests/${id}/approve`)).toHaveLength(0);
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    expect(api.callsOf("POST", `/creator/requests/${id}/approve`)).toHaveLength(0);

    await panel.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(confirm).toHaveAttribute("data-confirm-kind", "approve");
    await confirm.getByRole("button", { name: "Confirm approve", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Apply", exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Apply", exact: true })).toBeEnabled();
    await expect(panel.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);

    await panel.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(confirm).toHaveAttribute("data-confirm-kind", "apply");
    expect(api.callsOf("POST", `/creator/requests/${id}/apply`)).toHaveLength(0);
    await confirm.getByRole("button", { name: "Confirm apply", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Roll back", exact: true })).toBeVisible();

    await panel.getByRole("button", { name: "Roll back", exact: true }).click();
    await expect(confirm).toHaveAttribute("data-confirm-kind", "rollback");
    expect(api.callsOf("POST", `/creator/requests/${id}/rollback`)).toHaveLength(0);
    await confirm.getByRole("button", { name: "Confirm rollback", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Roll back", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);

    const stages = api.calls
      .filter((call) =>
        new RegExp(`^/creator/requests/${id}/(plan|build|approve|apply|rollback)$`).test(call.path),
      )
      .map((call) => `${call.method} ${call.path}`);
    expect(stages).toEqual([
      `POST /creator/requests/${id}/plan`,
      `POST /creator/requests/${id}/build`,
      `POST /creator/requests/${id}/approve`,
      `POST /creator/requests/${id}/apply`,
      `POST /creator/requests/${id}/rollback`,
    ]);

    const approve = api.callsOf("POST", `/creator/requests/${id}/approve`)[0];
    expect(approve.body).toMatchObject({
      approved: true,
      actor: "creator-console",
      previewDigest: "digest-req-created-1",
    });
  });

  test("reject records a denied approval and keeps the request in preview", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");

    await panel.locator("#creator-prompt").fill("Rejectable plugin");
    await panel.getByRole("button", { name: "Create request", exact: true }).click();

    const id = "req-created-1";
    await panel.getByRole("button", { name: "Plan", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Build preview", exact: true })).toBeVisible();
    await panel.getByRole("button", { name: "Build preview", exact: true }).click();

    await panel.getByRole("button", { name: "Reject", exact: true }).click();
    const confirm = panel.locator('[data-testid="creator-confirm"]');
    await expect(confirm).toHaveAttribute("data-confirm-kind", "reject");
    expect(api.callsOf("POST", `/creator/requests/${id}/approve`)).toHaveLength(0);
    await confirm.getByRole("button", { name: "Confirm reject", exact: true }).click();

    await expect(banner(panel)).toContainText("Request rejected.");
    await expect
      .poll(() => api.callsOf("POST", `/creator/requests/${id}/approve`).length)
      .toBe(1);
    const rejectBody = api.callsOf("POST", `/creator/requests/${id}/approve`)[0].body;
    expect(rejectBody).toMatchObject({
      approved: false,
      actor: "creator-console",
    });
    expect((rejectBody as Record<string, unknown>)["previewDigest"]).toBeUndefined();
    await expect(panel.locator(".plugin-surface__badge").first()).toContainText("Preview");
  });

  test("the request-list Open button opens the detail view", async ({ page }) => {
    await install(page);
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");

    await panel.getByRole("button", { name: "Open", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Plan", exact: true })).toBeVisible({
      timeout: 3_000,
    });
  });

  test("a non-404 failure shows the retry alert", async ({ page }) => {
    const api = await install(page, { creator: { mode: "error" } });
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");

    await expect(errorBox(panel)).toBeVisible();
    const before = api.requestsFor("/creator/requests").length;
    await errorBox(panel).getByRole("button", { name: RETRY, exact: true }).click();
    await expect
      .poll(() => api.requestsFor("/creator/requests").length)
      .toBeGreaterThan(before);
  });

  test("404 shows the disabled state", async ({ page }) => {
    await install(page, { creator: { mode: "disabled" } });
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");
    await expect(banner(panel)).toBeVisible({ timeout: 3_000 });
  });
});

// ---------------------------------------------------------------------------
// Approval broker panel (embedded in the creator console)
// ---------------------------------------------------------------------------

test.describe("approval broker panel", () => {
  test("renders pending approval details and posts an explicit decision", async ({ page }) => {
    const api = await install(page, { approvals: [creatorApprovalRequest()] });
    await openApp(page, "/creator");
    const broker = page.locator("ngx-harness-approval-broker");
    const row = broker.locator('[data-approval-id="approval-1"]');

    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute("data-approval-tool", "creator.apply");
    await expect(row).toContainText("digest-approval-1");
    await expect(row).toContainText("+ added index.js");
    await expect(row).toContainText("workspace, files");
    await expect(row.locator("details pre")).toContainText('"previewDigest": "digest-approval-1"');

    // Mounting the broker never auto-submits an approval decision.
    expect(api.callsOf("POST", "/approvals/approval-1")).toHaveLength(0);

    await row.locator("#approval-reason-approval-1").fill("reviewed the diff");
    await row.getByRole("button", { name: "Approve", exact: true }).click();

    await expect
      .poll(() => api.callsOf("POST", "/approvals/approval-1").length)
      .toBe(1);
    expect(api.callsOf("POST", "/approvals/approval-1")[0].body).toMatchObject({
      approved: true,
      actor: "web-human",
      reason: "reviewed the diff",
    });
    await expect(row).toHaveCount(0);
    await expect(broker.getByTestId("approval-notice")).toContainText("Approval granted.");
  });
});

// ---------------------------------------------------------------------------
// Inbox panel
// ---------------------------------------------------------------------------

test.describe("inbox panel", () => {
  test("shows loading, then the ready list with the unread badge", async ({ page }) => {
    const api = await install(page, { inbox: { defer: true } });
    await openApp(page, "/inbox");
    const panel = page.locator("ngx-harness-inbox-panel");

    await api.waitForRequest("inbox");
    await expect(loading(panel)).toBeVisible();
    await api.release("inbox");

    await expect(panel.locator("#inbox-status")).toBeVisible();
    await expect(panel.locator(".plugin-list__item")).toHaveCount(4);
    await expect(panel.locator(".plugin-surface__count")).toContainText("3");
  });

  test("mark read decrements and mark unread increments the badge", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/inbox");
    const panel = page.locator("ngx-harness-inbox-panel");
    const count = panel.locator(".plugin-surface__count");

    await expect(count).toContainText("3");

    const alpha = panel.locator(".plugin-list__item", { hasText: "Approval needed for shell" });
    await alpha.getByRole("button", { name: "Mark read", exact: true }).click();
    await expect(count).toContainText("2");
    await expect.poll(() => api.callsOf("POST", "/inbox/inbox-alpha/read").length).toBe(1);
    await expect(alpha.getByRole("button", { name: "Mark unread", exact: true })).toBeVisible();

    const delta = panel.locator(".plugin-list__item", { hasText: "Session started" });
    await delta.getByRole("button", { name: "Mark unread", exact: true }).click();
    await expect(count).toContainText("3");
    await expect.poll(() => api.callsOf("POST", "/inbox/inbox-delta/unread").length).toBe(1);
  });

  test("mark all read clears the badge and disables the action", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/inbox");
    const panel = page.locator("ngx-harness-inbox-panel");

    const markAll = panel.getByRole("button", { name: "Mark all read", exact: true });
    await markAll.click();

    await expect.poll(() => api.callsOf("POST", "/inbox/read-all").length).toBe(1);
    await expect(panel.locator(".plugin-surface__count")).toContainText("0");
    await expect(markAll).toBeDisabled();
    await expect(panel.getByRole("button", { name: "Mark read", exact: true })).toHaveCount(0);
  });

  test("category filter requests the filtered list", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/inbox");
    const panel = page.locator("ngx-harness-inbox-panel");

    await panel.locator("#inbox-category").selectOption("task");
    await expect
      .poll(() =>
        api
          .requestsFor("/inbox")
          .some((call) => call.url.searchParams.get("category") === "task"),
      )
      .toBe(true);
    await expect(panel.locator(".plugin-list__item")).toHaveCount(1);
    await expect(panel.locator(".plugin-list__title")).toHaveText("Task created");
  });

  test("a non-404 failure shows the retry alert", async ({ page }) => {
    await install(page, { inbox: { mode: "error" } });
    await openApp(page, "/inbox");
    const panel = page.locator("ngx-harness-inbox-panel");
    await expect(errorBox(panel)).toBeVisible();
  });

  test("404 shows the disabled state", async ({ page }) => {
    await install(page, { inbox: { mode: "disabled" } });
    await openApp(page, "/inbox");
    const panel = page.locator("ngx-harness-inbox-panel");
    await expect(banner(panel)).toBeVisible({ timeout: 3_000 });
  });
});

// ---------------------------------------------------------------------------
// Audit panel
// ---------------------------------------------------------------------------

test.describe("audit panel", () => {
  test("shows loading, then the ready trail with its count", async ({ page }) => {
    const api = await install(page, { audit: { defer: true } });
    await openApp(page, "/audit");
    const panel = page.locator("ngx-harness-audit-panel");

    await api.waitForRequest("audit");
    await expect(loading(panel)).toBeVisible();
    await api.release("audit");

    await expect(panel.locator("#audit-category")).toBeVisible();
    await expect(panel.locator(".plugin-list__item")).toHaveCount(4);
    await expect(panel.locator(".plugin-surface__count")).toContainText("4");
  });

  test("category filter requests filtered entries and count", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/audit");
    const panel = page.locator("ngx-harness-audit-panel");

    await panel.locator("#audit-category").selectOption("workflow");
    await expect
      .poll(() =>
        api
          .requestsFor("/audit")
          .some((call) => call.url.searchParams.get("category") === "workflow"),
      )
      .toBe(true);
    await expect(panel.locator(".plugin-list__item")).toHaveCount(1);
    await expect(panel.locator(".plugin-list__title")).toHaveText("Workflow step failed");
    await expect(panel.locator(".plugin-surface__count")).toContainText("1");
  });

  test("a non-404 failure shows the retry alert", async ({ page }) => {
    await install(page, { audit: { mode: "error" } });
    await openApp(page, "/audit");
    const panel = page.locator("ngx-harness-audit-panel");
    await expect(errorBox(panel)).toBeVisible();
  });

  test("404 shows the disabled state", async ({ page }) => {
    await install(page, { audit: { mode: "disabled" } });
    await openApp(page, "/audit");
    const panel = page.locator("ngx-harness-audit-panel");
    await expect(banner(panel)).toBeVisible({ timeout: 3_000 });
  });
});

// ---------------------------------------------------------------------------
// Plugin-disable composability (milestone gate)
// ---------------------------------------------------------------------------

test.describe("plugins page tab composability", () => {
  test("renders one tab per enabled plugin and onboarding is always present", async ({ page }) => {
    await install(page);
    await openApp(page, "/plugins");

    await expect(page.locator("ngx-harness-onboarding-panel")).toBeVisible();
    await expect(
      page.locator("ngx-harness-onboarding-panel a[href='/extensions']"),
    ).toHaveCount(1);
    await expect(
      page.locator("ngx-harness-onboarding-panel a[href='/creator']"),
    ).toHaveCount(1);
    await expect(
      page.locator("ngx-harness-onboarding-panel a[href='/inbox']"),
    ).toHaveCount(1);
    await expect(
      page.locator("ngx-harness-onboarding-panel a[href='/audit']"),
    ).toHaveCount(1);

    await expect(page.getByRole("tab")).toHaveText([
      "Installed",
      "Marketplace",
      "Creator",
      "Inbox",
      "Audit",
    ]);

    await page.getByRole("tab", { name: "Marketplace", exact: true }).click();
    await expect(page.locator("ngx-harness-marketplace-panel")).toBeVisible();
  });

  test("disabling one plugin removes only that tab", async ({ page }) => {
    const api = await install(page);
    await openApp(page, "/plugins");

    await expect(page.getByRole("tab", { name: "Inbox", exact: true })).toBeVisible();

    const inboxCard = page.locator('article[data-plugin-name="@decaf-ts/harness-inbox"]');
    await inboxCard.getByRole("switch").click();

    await expect
      .poll(() =>
        api.base.calls.some(
          (call) =>
            call.method === "POST" &&
            call.url.pathname.endsWith("/plugins/%40decaf-ts%2Fharness-inbox/disable"),
        ),
      )
      .toBe(true);

    await expect(page.getByRole("tab", { name: "Inbox", exact: true })).toHaveCount(0);
    await expect(page.getByRole("tab")).toHaveText([
      "Installed",
      "Marketplace",
      "Creator",
      "Audit",
    ]);
  });

  test("only the enabled plugins contribute tabs", async ({ page }) => {
    const plugins = SURFACE_PLUGINS.map((plugin) => ({
      ...plugin,
      enabled: String(plugin.name).includes("extensions-marketplace"),
    }));
    await install(page, { plugins });
    await openApp(page, "/plugins");

    await expect(page.getByRole("tab")).toHaveText(["Installed", "Marketplace"]);
  });
});

// ---------------------------------------------------------------------------
// A11y regression (SAA-3414)
//
// The M5 a11y repairs are asserted here, not re-implemented: empty surfaces must
// not emit `role="list"`, populated surfaces must emit `role="list"` with only
// `role="listitem"` children, and the three rules that the repairs touched
// (`aria-required-children`, `heading-order`, `aria-allowed-role`) must report
// zero violations in both light and dark. Only those three ids are asserted;
// every other axe rule is ignored by filtering `violations`, exactly as the
// ticket scopes it.
// ---------------------------------------------------------------------------

/** Resolve the axe-core bundle: env override, then the local harness install, then the sibling for-angular install. */
function resolveAxeScript(): string {
  const override = process.env["HARNESS_AXE_SCRIPT"];
  if (override) return override;
  const candidates = [
    join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
    join(process.cwd(), "..", "for-angular", "node_modules", "axe-core", "axe.min.js"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
}

const AXE_SCRIPT = resolveAxeScript();

const A11Y_TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "best-practice",
];

const A11Y_RULE_IDS = [
  "aria-required-children",
  "heading-order",
  "aria-allowed-role",
] as const;

type ColorScheme = "light" | "dark";

interface AxeNodeSummary {
  target: string[];
  html: string;
  failureSummary?: string;
}

interface AxeViolationSummary {
  id: string;
  impact?: string | null;
  help: string;
  nodes: AxeNodeSummary[];
}

interface AxeRunSummary {
  violations: AxeViolationSummary[];
  /** Every rule id axe evaluated (passes + violations + incomplete + inapplicable). */
  evaluated: string[];
}

interface A11ySurface {
  path: string;
  ready: string;
  label: string;
}

const A11Y_SURFACES: A11ySurface[] = [
  { path: "/plugins", ready: "ngx-harness-onboarding-panel", label: "plugins (Installed tab)" },
  { path: "/creator", ready: "#creator-prompt", label: "creator" },
  { path: "/inbox", ready: "#inbox-status", label: "inbox" },
  { path: "/audit", ready: "#audit-category", label: "audit" },
];

/** Cycle the shell theme control until the requested scheme is applied. */
async function setColorScheme(page: Page, scheme: ColorScheme): Promise<void> {
  const body = page.locator("body");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if ((await body.getAttribute("data-harness-color-scheme")) === scheme) return;
    await page.locator('[data-testid="theme-toggle"]').click();
  }
  await expect(body).toHaveAttribute("data-harness-color-scheme", scheme);
}

/** Inject axe-core and return every violation for the scoped tag set. */
async function runAxe(page: Page): Promise<AxeRunSummary> {
  await page.addScriptTag({ path: AXE_SCRIPT });
  return page.evaluate(
    async ({ tags }) => {
      const { axe } = window as unknown as {
        axe: {
          run: (
            context: Document,
            options: { runOnly: { type: string; values: string[] } },
          ) => Promise<{
            violations: AxeViolationSummary[];
            passes: Array<{ id: string }>;
            incomplete: Array<{ id: string }>;
            inapplicable: Array<{ id: string }>;
          }>;
        };
      };
      const result = await axe.run(document, {
        runOnly: { type: "tag", values: tags },
      });
      return {
        violations: result.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          nodes: violation.nodes.map((node) => ({
            target: node.target,
            html: node.html,
            failureSummary: node.failureSummary,
          })),
        })),
        evaluated: [
          ...result.passes,
          ...result.violations,
          ...result.incomplete,
          ...result.inapplicable,
        ].map((rule) => rule.id),
      };
    },
    { tags: A11Y_TAGS },
  );
}

/** Assert the three repaired rules were evaluated and report zero violations. */
function expectA11yRulesPass(run: AxeRunSummary): void {
  for (const id of A11Y_RULE_IDS) {
    expect(run.evaluated, `axe did not evaluate rule ${id}`).toContain(id);
  }

  const relevant = run.violations.filter((violation) =>
    (A11Y_RULE_IDS as readonly string[]).includes(violation.id),
  );
  const detail = relevant
    .map(
      (violation) =>
        `${violation.id} [${violation.impact ?? "n/a"}]: ${violation.help}\n` +
        violation.nodes
          .map(
            (node) =>
              `  - ${node.target.join(" ")} :: ${node.failureSummary ?? node.html}`,
          )
          .join("\n"),
    )
    .join("\n");
  expect(
    relevant,
    detail ||
      "expected 0 aria-required-children / heading-order / aria-allowed-role violations",
  ).toEqual([]);
}

test.describe("a11y: empty-list semantics", () => {
  test("empty inbox emits no role=list and shows the empty state", async ({ page }) => {
    await install(page, { inbox: { items: [] } });
    await openApp(page, "/inbox");
    const panel = page.locator("ngx-harness-inbox-panel");

    await expect(panel.locator("p.plugin-empty")).toBeVisible();
    await expect(panel.locator('[role="list"]')).toHaveCount(0);
    await expect(panel.locator('[role="list"] > :not([role="listitem"])')).toHaveCount(0);
  });

  test("empty creator emits no role=list and shows the empty state", async ({ page }) => {
    await install(page, { creator: { requests: [] } });
    await openApp(page, "/creator");
    const panel = page.locator("ngx-harness-creator-console");

    await expect(panel.locator("p.plugin-empty")).toBeVisible();
    await expect(panel.locator('[role="list"]')).toHaveCount(0);
    await expect(panel.locator('[role="list"] > :not([role="listitem"])')).toHaveCount(0);
  });
});

test.describe("a11y: axe rule regression (light and dark)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(scheme, () => {
      for (const surface of A11Y_SURFACES) {
        test(`${surface.label} reports 0 repaired-rule violations (${scheme})`, async ({
          page,
        }) => {
          await install(page);
          await openApp(page, surface.path);
          await expect(page.locator(surface.ready)).toBeVisible();
          await setColorScheme(page, scheme);

          expectA11yRulesPass(await runAxe(page));
        });
      }
    });
  }
});

test.describe("a11y: populated audit listitem path", () => {
  const SEEDED_AUDIT = [
    {
      id: "audit-seeded-1",
      at: Date.parse("2026-12-01T09:00:00.000Z"),
      category: "plugin",
      action: "plugin.enabled",
      summary: "Seeded audit row",
      actor: "operator",
      severity: "success",
    },
  ];

  for (const scheme of ["light", "dark"] as const) {
    test(`audit renders populated listitems without repaired-rule violations (${scheme})`, async ({
      page,
    }) => {
      await install(page, { audit: { entries: SEEDED_AUDIT } });
      await openApp(page, "/audit");
      const panel = page.locator("ngx-harness-audit-panel");

      await expect(panel.locator("#audit-category")).toBeVisible();
      await expect(panel.locator(".plugin-list__item")).toHaveCount(SEEDED_AUDIT.length);
      await expect(panel.locator('[role="list"] > [role="listitem"]')).toHaveCount(
        SEEDED_AUDIT.length,
      );
      await expect(panel.locator('[role="list"] > :not([role="listitem"])')).toHaveCount(0);

      await setColorScheme(page, scheme);
      expectA11yRulesPass(await runAxe(page));
    });
  }
});
