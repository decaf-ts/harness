/**
 * @jest-environment ./tests/unit/client/core/script-realm/jsdom.environment.cjs
 */
import "@angular/compiler";
import { Injector, runInInjectionContext } from "@angular/core";
import { ChatSkillsBarComponent } from "../../../../src/client/app/pages/chat/skills-bar/skills-bar.component";

// The component uses Angular signal inputs/outputs, so it is built inside an
// injection context. We exercise the behaviour that does not depend on the
// `skills` input here; the rendered list/toggle markup is pinned by the
// template-contract suite (signal inputs cannot be JIT-bound under ts-jest).
function buildBar(): ChatSkillsBarComponent {
  return runInInjectionContext(Injector.create({ providers: [] }), () => new ChatSkillsBarComponent());
}

function escapeEvent(): KeyboardEvent {
  return { key: "Escape", preventDefault: jest.fn() } as unknown as KeyboardEvent;
}

describe("ChatSkillsBarComponent behaviour", () => {
  it("toggles the panel open and closed", () => {
    const bar = buildBar();
    expect(bar.open()).toBe(false);
    bar.toggle();
    expect(bar.open()).toBe(true);
    bar.toggle();
    expect(bar.open()).toBe(false);
  });

  it("emits the selected skill name and closes the panel", () => {
    const bar = buildBar();
    const emitted: string[] = [];
    bar.select.subscribe((name: string) => emitted.push(name));

    bar.toggle();
    bar.choose({ name: "release-notes", description: "Draft release notes" });

    expect(emitted).toEqual(["release-notes"]);
    expect(bar.open()).toBe(false);
  });

  it("closes on Escape and prevents the default action", () => {
    const bar = buildBar();
    bar.toggle();
    const event = escapeEvent();

    bar.onKeydown(event);

    expect(bar.open()).toBe(false);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("ignores Escape while the panel is closed and ignores other keys", () => {
    const bar = buildBar();
    const closedEscape = escapeEvent();
    bar.onKeydown(closedEscape);
    expect(closedEscape.preventDefault).not.toHaveBeenCalled();
    expect(bar.open()).toBe(false);

    bar.toggle();
    const other = { key: "Enter", preventDefault: jest.fn() } as unknown as KeyboardEvent;
    bar.onKeydown(other);
    expect(bar.open()).toBe(true);
    expect(other.preventDefault).not.toHaveBeenCalled();
  });

  it("closes without throwing when the toggle button is not resolved", () => {
    const bar = buildBar();
    bar.toggle();
    expect(() => bar.close()).not.toThrow();
    expect(bar.open()).toBe(false);
  });

  it("reports no skills and a zero count for the default empty catalog", () => {
    const bar = buildBar();
    expect(bar.hasSkills()).toBe(false);
    expect(bar.count()).toBe(0);
  });

  it("keeps a stable per-instance panel id for aria-controls", () => {
    const first = buildBar();
    const second = buildBar();
    expect(first.panelId).toMatch(/^harness-chat-skills-bar-\d+$/);
    expect(first.panelId).not.toBe(second.panelId);
    expect(first.panelId).toBe(first.panelId);
  });
});
