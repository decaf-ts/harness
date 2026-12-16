/**
 * Verification tests for SAA-2799 — SAA-2695 Phase 6.10 (UI-10), composer
 * interactions.
 *
 * Scope (exit assertion 5): the four composer interaction templates are
 * standalone Angular components that the plain ts-jest transform cannot
 * JIT-render (no jest-preset-angular / ngtsc), and 6.11 owns the Playwright
 * parity journeys. Here we pin the *real* templates with `readFileSync` (same
 * pattern as `composer-template-contract.test.ts`) so accessible names, ARIA
 * roles, listbox/combobox wiring, roving tabindex, and keyboard bindings cannot
 * regress without a deterministic failure.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HARNESS_ROOT = process.cwd();

function read(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

const TRIGGER_MENU =
  "src/frontend/src/app/pages/chat/composer/composer-trigger-menu.component.html";
const COMMAND_PALETTE =
  "src/frontend/src/app/pages/chat/composer/composer-command-palette.component.html";
const QUESTION_CARD =
  "src/frontend/src/app/pages/chat/composer/composer-question-card.component.html";
const CONTEXT_MENU =
  "src/frontend/src/app/pages/chat/composer/composer-context-menu.component.html";

describe("composer trigger menu a11y contract", () => {
  const html = read(TRIGGER_MENU);

  it("renders the popover as a labelled vertical listbox with an active descendant", () => {
    expect(html).toContain('role="listbox"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(html).toContain("harness.composer.trigger.label");
    expect(html).toContain("[attr.aria-activedescendant]=\"activeDescendant()\"");
  });

  it("announces a pending group with aria-busy and a status message", () => {
    expect(html).toContain("[attr.aria-busy]=\"pending() ? 'true' : null\"");
    expect(html).toContain('role="status"');
    expect(html).toContain("harness.composer.trigger.loading");
  });

  it("labels every group with role=group referenced by aria-labelledby", () => {
    expect(html).toContain('role="group"');
    expect(html).toContain("[attr.aria-labelledby]=\"groupTitleId(group.source)\"");
    expect(html).toContain("groupTitleId(group.source)");
  });

  it("renders each candidate as a selectable option with aria-selected", () => {
    expect(html).toContain('role="option"');
    expect(html).toContain("[attr.aria-selected]=\"isActive(group.source, index)\"");
  });

  it("gives the drill button an accessible name and disables rows with [disabled]", () => {
    expect(html).toContain("harness.composer.trigger.drill");
    expect(html).toContain('role="option"');
    expect(html).toContain("[disabled]=\"disabled()\"");
  });

  it("binds the keyboard handler on the listbox root", () => {
    expect(html).toContain("(keydown)=\"onKeydown($event)\"");
  });
});

describe("composer command palette a11y contract", () => {
  const html = read(COMMAND_PALETTE);

  it("renders a labelled dialog containing a combobox search input", () => {
    expect(html).toContain('role="dialog"');
    expect(html).toContain("harness.composer.commands.label");
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-autocomplete="list"');
  });

  it("wires the combobox expanded/controls/activedescendant attributes", () => {
    expect(html).toContain("[attr.aria-expanded]=\"filtered().length > 0\"");
    expect(html).toContain("[attr.aria-controls]=\"listId\"");
    expect(html).toContain("[attr.aria-activedescendant]=\"activeDescendant()\"");
  });

  it("renders a labelled listbox of groups", () => {
    expect(html).toContain('role="listbox"');
    expect(html).toContain('role="group"');
    expect(html).toContain("[attr.aria-label]=\"groupLabel(group.group)\"");
  });

  it("renders every command as an option with aria-selected", () => {
    expect(html).toContain('role="option"');
    expect(html).toContain(
      "[attr.aria-selected]=\"activeIndex() === flatIndex(command)\""
    );
  });

  it("announces the empty result through a status role", () => {
    expect(html).toContain('role="status"');
    expect(html).toContain("harness.composer.commands.empty");
  });
});

describe("composer question card a11y contract", () => {
  const html = read(QUESTION_CARD);

  it("renders a labelled group region", () => {
    expect(html).toContain('role="group"');
    expect(html).toContain("[attr.aria-labelledby]=\"titleId\"");
    expect(html).toContain('aria-live="polite"');
  });

  it("shows the plan-review eyebrow and the agent-question fallback", () => {
    expect(html).toContain("harness.composer.question.planReview");
    expect(html).toContain("harness.composer.question.eyebrow");
  });

  it("exposes the countdown as a timer", () => {
    expect(html).toContain('role="timer"');
    expect(html).toContain("harness.composer.question.expiry");
  });

  it("announces the expired state through a status role", () => {
    expect(html).toContain('role="status"');
    expect(html).toContain("harness.composer.question.expired");
  });

  it("mounts the shared terminal question form with disabled bound to actionable state", () => {
    expect(html).toContain("<ngx-decaf-terminal-question");
    expect(html).toContain("[questions]=\"card.questions\"");
    expect(html).toContain("[disabled]=\"disabled() || !actionable()\"");
    expect(html).toContain("(answered)=\"onAnswered($event)\"");
    expect(html).toContain("(cancel)=\"onCancel()\"");
  });
});

describe("composer context menu a11y contract", () => {
  const html = read(CONTEXT_MENU);

  it("renders a labelled vertical menu with a keyboard handler", () => {
    expect(html).toContain('role="menu"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(html).toContain("harness.composer.context.label");
    expect(html).toContain("(keydown)=\"onKeydown($event)\"");
  });

  it("renders items with a roving tabindex and aria-disabled", () => {
    expect(html).toContain('role="menuitem"');
    expect(html).toContain("[attr.tabindex]=\"activeIndex() === index ? 0 : -1\"");
    expect(html).toContain("[attr.aria-disabled]=\"item.disabled === true ? 'true' : null\"");
    expect(html).toContain("[disabled]=\"item.disabled === true\"");
  });

  it("renders separators as role=separator rows", () => {
    expect(html).toContain('role="separator"');
  });

  it("gives every menuitem a translated label", () => {
    expect(html).toContain("item.labelKey | translateFallback: item.label");
  });
});
