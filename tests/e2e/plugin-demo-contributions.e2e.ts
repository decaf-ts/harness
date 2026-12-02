// Playwright coverage for the SAA-2221 client contribution plane demo.
//
// `/plugin-demo` registers the build-time sample contribution set locally and
// mounts all five frozen v1 outlets. The client lists the contributions through
// the decorated models and `NgxRenderingEngine`, and each sample field is wired
// through the existing `@uion("handleClick", …)` decorator.
//
// The deterministic client host is `harness-fixture-server.mjs` (shared with the
// i18n screenshot suite); the catalog endpoints are intercepted here so the
// demo is hermetic and independent of any live plugin server.

import { test, expect, type Page } from "@playwright/test";

const EMPTY_CATALOG = {
  catalogRevision: 1,
  panels: [],
  pages: [],
  flow: [],
  theme: [],
  locales: [],
};

async function mockContributionPlane(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      globalThis.location.origin;
  });

  await page.route("**/plugins/ui-contributions*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(EMPTY_CATALOG),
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
}

async function openDemo(page: Page): Promise<void> {
  await page.goto("/plugin-demo", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Plugin contribution outlets",
    }),
  ).toBeVisible();
}

// The demo is rendered inside the app shell, which also mounts the `sidebar`,
// `dock`, and `desktop.overlay` outlets. Scope every query to the demo page so
// the shell copies of the same locally registered samples never collide.
const DEMO = ".harness-plugin-demo";

function slotPanel(page: Page, slot: string, contributionId: string) {
  return page.locator(
    `${DEMO} [data-slot="${slot}"] [data-contribution-id="${contributionId}"]`,
  );
}

function overlayPanel(page: Page, contributionId: string) {
  return page.locator(
    `${DEMO} .decaf-desktop-overlay [data-contribution-id="${contributionId}"]`,
  );
}

test.describe("plugin contribution demo", () => {
  test.beforeEach(async ({ page }) => {
    await mockContributionPlane(page);
  });

  test("renders one decorated sample in every frozen v1 outlet", async ({
    page,
  }) => {
    await openDemo(page);

    const samples = [
      { slot: "sidebar", id: "sample.sidebar", label: "Sidebar event field" },
      { slot: "dock", id: "sample.dock", label: "Dock event field" },
      {
        slot: "chat-region",
        id: "sample.chat-region",
        label: "Chat event field",
      },
    ];

    for (const sample of samples) {
      const outlet = slotPanel(page, sample.slot, sample.id);
      await expect(outlet).toBeVisible();
      await expect(outlet.locator("ngx-decaf-crud-form")).toBeVisible();
      await expect(
        outlet.getByLabel(sample.label, { exact: true }),
      ).toBeVisible();
    }

    // `pages` is mounted through the page outlet (id lookup), not a slot.
    const pageOutlet = page.locator(`${DEMO} .decaf-page-outlet`);
    await expect(pageOutlet).toHaveAttribute("data-page-target", "sample-page");
    await expect(
      pageOutlet.locator('[data-contribution-id="sample-page"]'),
    ).toBeVisible();
    await expect(
      pageOutlet.getByLabel("Page event field", { exact: true }),
    ).toBeVisible();

    // `desktop.overlay` is a fixed overlay outlet.
    const overlay = overlayPanel(page, "sample.desktop-overlay");
    await expect(overlay).toBeVisible();
    await expect(
      overlay.getByLabel("Overlay event field", { exact: true }),
    ).toBeVisible();
  });

  test("places the desktop.overlay sample fixed at the bottom-right", async ({
    page,
  }) => {
    await openDemo(page);

    const overlay = overlayPanel(page, "sample.desktop-overlay");
    await expect(overlay).toBeVisible();

    const style = await overlay.evaluate((element) => {
      const computed = getComputedStyle(element);
      return {
        position: computed.position,
        right: computed.right,
        bottom: computed.bottom,
        zIndex: computed.zIndex,
      };
    });
    expect(style.position).toBe("fixed");
    expect(style.right).toBe("24px");
    expect(style.bottom).toBe("24px");
    expect(style.zIndex).toBe("40");

    const box = await overlay.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (box && viewport) {
      // Right-aligned within 24px of the viewport edge; bottom edge visible.
      expect(viewport.width - (box.x + box.width)).toBeLessThanOrEqual(24);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      expect(box.y).toBeGreaterThan(viewport.height / 2);
    }
  });

  test("carries @uion handleClick metadata on every rendered sample field", async ({
    page,
  }) => {
    await openDemo(page);

    const result = await page.evaluate(() => {
      const ng = (globalThis as unknown as {
        ng?: { getComponent(element: Element): unknown };
      }).ng;
      if (!ng?.getComponent) return { supported: false, panels: [] };

      const panelIds = [
        "sample.sidebar",
        "sample.dock",
        "sample.chat-region",
        "sample-page",
        "sample.desktop-overlay",
      ];
      const panels = panelIds.map((id) => {
        const panel = document.querySelector(
          `[data-contribution-id="${id}"]`,
        );
        const field = panel?.querySelector("harness-sample-event-field");
        const component = field
          ? (ng.getComponent(field) as { events?: Record<string, unknown> })
          : undefined;
        return {
          id,
          found: !!field,
          hasHandleClick: typeof component?.events?.["handleClick"] === "function",
        };
      });
      return { supported: true, panels };
    });

    expect(result.supported).toBe(true);
    for (const panel of result.panels) {
      expect(panel.found, `field for ${panel.id}`).toBe(true);
      expect(panel.hasHandleClick, `@uion metadata for ${panel.id}`).toBe(true);
    }
  });

  test("invokes the parsed @uion handler and updates the trace", async ({
    page,
  }) => {
    await openDemo(page);

    await expect(page.locator("html")).not.toHaveAttribute(
      "data-harness-uion-clicks",
    );

    const invoked = await page.evaluate(() => {
      const ng = (globalThis as unknown as {
        ng?: { getComponent(element: Element): unknown };
      }).ng;
      const panel = document.querySelector(
        '.harness-plugin-demo [data-contribution-id="sample.sidebar"]',
      );
      const field = panel?.querySelector("harness-sample-event-field");
      const component = field
        ? (ng?.getComponent?.(field) as {
            events?: Record<string, () => unknown>;
          })
        : undefined;
      const factory = component?.events?.["handleClick"];
      if (typeof factory !== "function") return false;
      // The decorator stores a factory; the framework calls it to obtain the
      // concrete handler before invoking it.
      const handler = factory();
      if (typeof handler !== "function") return false;
      (handler as () => void)();
      return true;
    });

    expect(invoked).toBe(true);
    await expect(page.locator("html")).toHaveAttribute(
      "data-harness-uion-clicks",
      "1",
    );
  });

  test("fires the @uion handleClick trace when a sample field is clicked", async ({
    page,
  }) => {
    await openDemo(page);

    await expect(page.locator("html")).not.toHaveAttribute(
      "data-harness-uion-clicks",
    );

    const clickTargets = [
      slotPanel(page, "sidebar", "sample.sidebar").getByLabel(
        "Sidebar event field",
        { exact: true },
      ),
      slotPanel(page, "dock", "sample.dock").getByLabel("Dock event field", {
        exact: true,
      }),
      slotPanel(page, "chat-region", "sample.chat-region").getByLabel(
        "Chat event field",
        { exact: true },
      ),
      page
        .locator(
          `${DEMO} .decaf-page-outlet [data-contribution-id="sample-page"]`,
        )
        .getByLabel("Page event field", { exact: true }),
      // The shell and the demo both mount `desktop.overlay`, and their fixed
      // panels coincide at the bottom-right. The shell copy is painted last, so
      // it is the panel a user can actually hit; it is the same decorated
      // sample contribution rendered through the same overlay outlet.
      page
        .locator('.decaf-desktop-overlay [data-contribution-id="sample.desktop-overlay"]')
        .last()
        .getByLabel("Overlay event field", { exact: true }),
    ];

    for (const [index, field] of clickTargets.entries()) {
      await expect(field).toBeVisible();
      await field.click();
      await expect(page.locator("html")).toHaveAttribute(
        "data-harness-uion-clicks",
        String(index + 1),
        { timeout: 3_000 },
      );
    }
  });
});
