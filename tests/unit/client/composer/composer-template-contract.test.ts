/**
 * Verification tests for SAA-2761 — SAA-2692 Phase 6.7 (UI-07), accessibility
 * template contract.
 *
 * Scope (SAA-2761 exit assertion 3): the composer attachment and deliverable
 * list components are standalone Angular components that the plain ts-jest
 * transform cannot JIT-render (no jest-preset-angular / ngtsc), and 6.11 owns
 * the Playwright parity journeys against the chat page. Here we pin the *real*
 * templates with `readFileSync` (same pattern as
 * `tests/unit/client/agent/chat-template-contract.test.ts`) so an accessible
 * name, ARIA list, progressbar, or dialog regression is caught deterministically
 * without mounting the components.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HARNESS_ROOT = resolve(__dirname, "../../../../");
const FIXTURE_ROOT = resolve(HARNESS_ROOT, "tests/fixtures");

function read(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function readRepo(relative: string): string {
  return readFileSync(resolve(FIXTURE_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function tags(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((match) => match[0]);
}

const COMPOSER = "src/client/app/pages/chat/composer/composer-attachments.component.html";
const DELIVERABLES = "src/client/app/pages/chat/composer/deliverable-list.component.html";
const ATTACHMENT_INPUT =
  "for-angular/agent/components/chat-attachment-input/chat-attachment-input.component.html";

describe("composer attachments a11y contract", () => {
  const html = read(COMPOSER);

  it("gives every button an accessible name via aria-label", () => {
    const buttons = tags(html, "button");
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const button of buttons) {
      expect(button).toContain("aria-label");
    }
  });

  it("labels the retry, remove, open-preview, and close-preview actions", () => {
    expect(html).toContain('data-action="retry"');
    expect(html).toContain("harness.composer.attachments.retry");
    expect(html).toContain('data-action="remove"');
    expect(html).toContain("harness.composer.attachments.remove");
    expect(html).toContain("harness.composer.attachments.openPreview");
    expect(html).toContain("harness.composer.attachments.closePreview");
  });

  it("renders the pending queue as a labelled ARIA list with list items", () => {
    const lists = tags(html, "ul");
    expect(lists.some((tag) => tag.includes('role="list"'))).toBe(true);
    expect(html).toContain("harness.composer.attachments.pending");
    expect(html.match(/<li\b/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it("renders the upload progress as an aria-valuenow progressbar", () => {
    const bars = tags(html, "span").filter((tag) => tag.includes('role="progressbar"'));
    expect(bars).toHaveLength(1);
    expect(bars[0]).toContain("aria-valuemin");
    expect(bars[0]).toContain("aria-valuemax");
    expect(bars[0]).toContain("aria-valuenow");
    expect(bars[0]).toContain("progressPercent(item)");
  });

  it("renders the image preview as a labelled modal dialog", () => {
    const dialogs = tags(html, "div").filter((tag) => tag.includes('role="dialog"'));
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toContain('aria-modal="true"');
    expect(dialogs[0]).toContain("aria-labelledby");
    expect(dialogs[0]).toContain("previewTitleId");
  });
});

describe("deliverable list a11y contract", () => {
  const html = read(DELIVERABLES);

  it("gives every button an accessible name via aria-label", () => {
    const buttons = tags(html, "button");
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const button of buttons) {
      expect(button).toContain("aria-label");
    }
  });

  it("labels the refresh, open, close-preview, and preview-retry actions", () => {
    expect(html).toContain('data-action="refresh"');
    expect(html).toContain("harness.composer.deliverables.refresh");
    expect(html).toContain('data-action="open"');
    expect(html).toContain("harness.composer.deliverables.open");
    expect(html).toContain("harness.composer.deliverables.closePreview");
    expect(html).toContain("harness.composer.deliverables.retryPreview");
  });

  it("renders the deliverable list as a labelled ARIA list with list items", () => {
    const lists = tags(html, "ul");
    expect(lists.some((tag) => tag.includes('role="list"'))).toBe(true);
    expect(html).toContain("harness.composer.deliverables.list");
    expect(html.match(/<li\b/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it("renders the deliverable preview as a labelled modal dialog", () => {
    const dialogs = tags(html, "div").filter((tag) => tag.includes('role="dialog"'));
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toContain('aria-modal="true"');
    expect(dialogs[0]).toContain("aria-labelledby");
    expect(dialogs[0]).toContain("dialogTitleId");
  });
});

describe("for-angular attachment input a11y contract", () => {
  const html = readRepo(ATTACHMENT_INPUT);

  it("keeps an aria-label on the file input", () => {
    const inputs = tags(html, "input");
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toContain("aria-label");
    expect(inputs[0]).toContain("agent.chat.attachments.add");
  });

  it("keeps aria-label on the visible attach trigger button", () => {
    const buttons = tags(html, "button");
    expect(buttons.length).toBeGreaterThanOrEqual(1);
    for (const button of buttons) {
      expect(button).toContain("aria-label");
    }
  });
});
