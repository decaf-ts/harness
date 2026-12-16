/**
 * Verification tests for SAA-2774 — SAA-2693 Phase 6.8 (UI-08), a11y template contract.
 *
 * Scope (SAA-2774 exit assertion 3): `ngx-harness-workflow-panel` is a standalone
 * Angular component whose template the plain ts-jest transform cannot JIT-render,
 * and 6.11 owns the Playwright journey against the chat page. Here the real
 * template is pinned with `readFileSync` (same pattern as
 * `src/frontend/src/app/pages/chat/chat-template-contract.spec.ts` and
 * `src/frontend/src/app/pages/chat/composer/composer-template-contract.spec.ts`) so an ARIA,
 * accessible-name, disclosure, or bare-clickable-element regression fails
 * deterministically without mounting the component.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HARNESS_ROOT = process.cwd();
const TEMPLATE =
  "src/frontend/src/app/pages/chat/workflow/workflow-panel.component.html";

function read(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function tags(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((match) => match[0]);
}

interface ButtonParts {
  attrs: string;
  inner: string;
}

function buttons(html: string): ButtonParts[] {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(
    (match) => ({ attrs: match[1], inner: match[2] }),
  );
}

function hasAccessibleName(button: ButtonParts): boolean {
  if (/aria-label/i.test(button.attrs)) return true;
  const text = button.inner
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 0;
}

describe("workflow panel a11y template contract", () => {
  const html = read(TEMPLATE);

  it("gives the toggle aria-expanded and aria-controls", () => {
    const toggle = tags(html, "button").find((tag) => tag.includes("#toggleButton"));
    expect(toggle).toBeDefined();
    expect(toggle).toContain("aria-expanded");
    expect(toggle).toContain("aria-controls");
  });

  it("renders a role=tablist nav with aria-label", () => {
    const nav = tags(html, "nav").find((tag) => tag.includes('role="tablist"'));
    expect(nav).toBeDefined();
    expect(nav).toContain("aria-label");
  });

  it("renders each tab as role=tab with aria-selected and tabindex", () => {
    const tabs = tags(html, "button").filter((tag) => tag.includes('role="tab"'));
    expect(tabs.length).toBeGreaterThanOrEqual(1);
    for (const tab of tabs) {
      expect(tab).toContain('role="tab"');
      expect(tab).toContain("aria-selected");
      expect(tab).toContain("tabindex");
      expect(tab).toContain("aria-controls");
    }
  });

  it("renders all six surfaces as role=tabpanel with aria-labelledby", () => {
    const panels = tags(html, "section").filter((tag) => tag.includes('role="tabpanel"'));
    expect(panels).toHaveLength(6);
    for (const panel of panels) {
      expect(panel).toContain("aria-labelledby");
    }
  });

  it("renders the drawer as a labelled complementary landmark", () => {
    const aside = tags(html, "aside").find((tag) => tag.includes('role="complementary"'));
    expect(aside).toBeDefined();
    expect(aside).toContain("aria-label");
  });

  it("gives every button an accessible name (aria-label or visible text)", () => {
    const all = buttons(html);
    expect(all.length).toBeGreaterThanOrEqual(6);
    for (const button of all) {
      expect(hasAccessibleName(button)).toBe(true);
    }
  });

  it("labels the refresh and close icon actions", () => {
    expect(html).toContain("harness.workflow.refresh");
    expect(html).toContain("Refresh workflow state");
    expect(html).toContain("harness.workflow.close");
    expect(html).toContain("Close workflow panel");
  });

  it("labels the approve and reject actions and renders plan options as button text", () => {
    expect(html).toContain("harness.workflow.action.approve");
    expect(html).toContain("harness.workflow.action.reject");
    expect(html).toContain("{{ option.label }}");
  });

  it("renders plan cards as a details/summary disclosure", () => {
    expect(tags(html, "details").length).toBeGreaterThanOrEqual(1);
    expect(tags(html, "summary").length).toBeGreaterThanOrEqual(1);
    expect(tags(html, "pre").length).toBeGreaterThanOrEqual(1);
  });

  it("does not wire click handlers onto bare div or span elements", () => {
    for (const tag of [...tags(html, "div"), ...tags(html, "span")]) {
      expect(tag).not.toContain("(click)");
    }
  });
});
