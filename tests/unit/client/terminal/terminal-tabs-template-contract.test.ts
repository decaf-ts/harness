/**
 * Verification tests for SAA-3240 (M0d) — terminal tablist structure + empty state.
 *
 * The tab component is rendered only by the browser, so the plain ts-jest
 * runner cannot mount it. Here the real template is pinned (same `readFileSync`
 * pattern as `workflow-panel-template-contract`) to prove the empty-state
 * `role="status"` paragraph is no longer a child of the `role="tablist"`
 * strip, and that the single empty state still resolves through the preserved
 * `.harness-terminal-tabs__empty-hint` selector. Live DOM behaviour is covered
 * by `tests/e2e/terminal-tabs-journey.e2e.ts`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HARNESS_ROOT = resolve(__dirname, "../../../../");
const TEMPLATE = "src/client/app/pages/terminal/terminal-tabs.component.html";

function read(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function tags(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((match) => match[0]);
}

describe("terminal tablist structure", () => {
  const html = read(TEMPLATE);
  const stripStart = html.indexOf("harness-terminal-tabs__strip");
  const stripEnd = html.indexOf("harness-terminal-tabs__action--primary");
  const strip = html.slice(stripStart, stripEnd);

  it("keeps role=tablist with an accessible label", () => {
    const tablist = tags(html, "div").find((tag) => tag.includes("harness-terminal-tabs__strip"));
    expect(tablist).toBeDefined();
    expect(tablist).toContain('role="tablist"');
    expect(tablist).toContain("aria-label");
  });

  it("renders no status or empty-state block inside the tablist strip", () => {
    expect(stripStart).toBeGreaterThan(-1);
    expect(stripEnd).toBeGreaterThan(stripStart);
    expect(strip).not.toContain('role="status"');
    expect(strip).not.toContain("harness-terminal-tabs__empty-hint");
    expect(strip).not.toContain("harness-terminal-tabs__placeholder");
    expect(strip).not.toContain("@empty");
  });

  it("renders each tab as role=tab with aria-selected and aria-controls", () => {
    const tabs = tags(html, "button").filter((tag) => tag.includes('role="tab"'));
    expect(tabs.length).toBeGreaterThanOrEqual(1);
    for (const tab of tabs) {
      expect(tab).toContain("aria-selected");
      expect(tab).toContain("aria-controls");
    }
  });
});

describe("terminal empty state", () => {
  const html = read(TEMPLATE);

  it("locates exactly one empty state through the preserved empty-hint class", () => {
    const occurrences = html.match(/harness-terminal-tabs__empty-hint/g) ?? [];
    expect(occurrences).toHaveLength(1);
  });

  it("carries role=status and the placeholder hint class on the single empty state", () => {
    const hint = tags(html, "p").find((tag) => tag.includes("harness-terminal-tabs__empty-hint"));
    expect(hint).toBeDefined();
    expect(hint).toContain('role="status"');
    expect(hint).toContain("harness-terminal-tabs__placeholder-hint");
    expect(hint).toContain("harness-terminal-tabs__empty-hint");
  });

  it("renders the empty state in the pane placeholder, not the tab strip", () => {
    const placeholder = html.indexOf("harness-terminal-tabs__placeholder");
    const hint = html.indexOf("harness-terminal-tabs__empty-hint");
    expect(placeholder).toBeGreaterThan(-1);
    expect(hint).toBeGreaterThan(placeholder);
  });
});
