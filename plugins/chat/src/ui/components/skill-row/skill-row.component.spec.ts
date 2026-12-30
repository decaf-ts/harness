import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ElementRef, isSignal, signal } from "@angular/core";
import { By } from "@angular/platform-browser";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DcfBadgeComponent,
  DcfCardComponent,
  DcfIconComponent,
  NgxMediaService,
} from "@decaf-ts/for-angular";

import { DcfHarnessChatSkillRowComponent } from "./skill-row.component";
import { harnessChatSkillRowTheme } from "./theme";
import { chatCard } from "../../theme/line";
import {
  firstLine,
  resolveSkillInstructions,
  resolveSkillName,
  resolveSkillRowView,
  resolveSkillState,
} from "./skill-row.model";

let dark = signal(false);

function providers() {
  return [
    provideTranslateService(),
    {
      provide: NgxMediaService,
      useValue: {
        isDarkModeSignal: dark,
        toggleClass: (
          host: ElementRef<HTMLElement>,
          name: string,
          value: boolean
        ) => host.nativeElement.classList.toggle(name, value),
      },
    },
  ];
}

function mount(
  inputs: Record<string, unknown> = {}
): ComponentFixture<DcfHarnessChatSkillRowComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatSkillRowComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function element(
  fixture: ComponentFixture<DcfHarnessChatSkillRowComponent>
): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function triggerOf(
  fixture: ComponentFixture<DcfHarnessChatSkillRowComponent>
): HTMLButtonElement {
  return element(fixture).querySelector(
    'ngx-decaf-button[data-action="trigger"] button'
  ) as HTMLButtonElement;
}

/** Simulates the browser's native button activation for Enter and Space in jsdom. */
function pressKey(
  fixture: ComponentFixture<DcfHarnessChatSkillRowComponent>,
  key: "Enter" | " "
): void {
  const button = triggerOf(fixture);
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  const allowed = button.dispatchEvent(event);
  if (allowed && (key === "Enter" || key === " ")) button.click();
  fixture.detectChanges();
}

/**
 * Asserts one theme slot renders: scans the DOM for ONE element carrying every token of the
 * slot's class string, then asserts each token individually (theme contract rule).
 */
function expectSlotRendered(
  root: HTMLElement,
  classes: string,
  message: string
): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const host = Array.from(root.querySelectorAll("*")).find((node) =>
    tokens.every((token) => node.classList.contains(token))
  );
  expect(
    host,
    `${message}: no element carries the full slot class list`
  ).toBeTruthy();
  for (const token of tokens) {
    expect(
      (host as HTMLElement).classList.contains(token),
      `${message}: missing "${token}"`
    ).toBe(true);
  }
}

describe("chat skill row view model", () => {
  it("resolves the skill name from an object, a JSON string, a truncated string and the raw name", () => {
    expect(resolveSkillName({ name: "summarize-release" }, "skill")).toBe(
      "summarize-release"
    );
    expect(resolveSkillName('{"name":"review-changes"}', "skill")).toBe(
      "review-changes"
    );
    expect(resolveSkillName('{"name":"review-cha', "skill")).toBe(
      '{"name":"review-cha'
    );
    expect(resolveSkillName(undefined, "skill")).toBe("skill");
    expect(resolveSkillName({ other: 1 }, "fallback-name")).toBe(
      "fallback-name"
    );
  });

  it("keeps only the first physical line", () => {
    expect(firstLine("first\nsecond")).toBe("first");
    expect(firstLine("only")).toBe("only");
  });

  it("serializes the instructions of a string, an empty string, null and an object", () => {
    expect(resolveSkillInstructions("Use the checklist.")).toBe(
      "Use the checklist."
    );
    expect(resolveSkillInstructions("")).toBeNull();
    expect(resolveSkillInstructions(null)).toBeNull();
    expect(resolveSkillInstructions(undefined)).toBeNull();
    expect(resolveSkillInstructions({ steps: 2 })).toBe('{\n  "steps": 2\n}');
  });

  it("maps every tool status onto the four display states", () => {
    expect(resolveSkillState("queued")).toBe("running");
    expect(resolveSkillState("running")).toBe("running");
    expect(resolveSkillState("succeeded")).toBe("ok");
    expect(resolveSkillState("failed")).toBe("error");
  });

  it("summarizes the error only in the error state and expands only with instructions", () => {
    const failed = resolveSkillRowView({
      name: "skill",
      status: "failed",
      input: { name: "review-changes" },
      output: "Skill timed out\nsecond line",
      error: "Skill timed out\nsecond line",
    });
    expect(failed.state).toBe("error");
    expect(failed.title).toBe("review-changes");
    expect(failed.errorSummary).toBe("Skill timed out");

    const succeeded = resolveSkillRowView({
      name: "skill",
      status: "succeeded",
      output: "Body",
      error: "ignored",
    });
    expect(succeeded.errorSummary).toBeNull();
    expect(succeeded.expandable).toBe(true);

    const empty = resolveSkillRowView({
      name: "skill",
      status: "succeeded",
      output: null,
    });
    expect(empty.expandable).toBe(false);
    expect(empty.instructions).toBeNull();
  });
});

describe("DcfHarnessChatSkillRowComponent", () => {
  beforeEach(() => {
    dark = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatSkillRowComponent],
      providers: providers(),
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("[C16] renders the skill icon, the Skill title and the requested name when collapsed", () => {
    const fixture = mount({ toolInput: { name: "review-pr" } });
    const host = element(fixture);
    const icons = fixture.debugElement
      .queryAll(By.directive(DcfIconComponent))
      .map((icon) => (icon.componentInstance as DcfIconComponent).name());

    expect(icons).toContain("wand");
    expect(host.querySelector('[data-slot="label"]')?.textContent?.trim()).toBe(
      "Skill"
    );
    expect(host.querySelector('[data-slot="name"]')?.textContent?.trim()).toBe(
      "review-pr"
    );
    expect(host.querySelector("section")?.getAttribute("data-state")).toBe(
      "running"
    );
  });

  it("[C16] adds the running highlight class only while the call is running", () => {
    const fixture = mount({
      status: "running",
      toolInput: { name: "review-pr" },
    });
    const name = element(fixture).querySelector(
      '[data-slot="name"]'
    ) as HTMLElement;
    const highlight = harnessChatSkillRowTheme.highlight
      .split(/\s+/)
      .filter(Boolean);

    for (const token of highlight)
      expect(name.classList.contains(token), token).toBe(true);
    expect(name.getAttribute("data-running")).toBe("true");
    expect(harnessChatSkillRowTheme.highlight).toContain(
      "motion-reduce:animate-none"
    );

    fixture.componentRef.setInput("status", "succeeded");
    fixture.detectChanges();
    for (const token of highlight)
      expect(name.classList.contains(token), token).toBe(false);
    expect(name.getAttribute("data-running")).toBeNull();
  });

  it("[C16] shows the first error line instead of the name on failure", () => {
    const fixture = mount({
      status: "failed",
      toolInput: { name: "review-pr" },
      error: "boom\nstack",
    });
    const host = element(fixture);
    const name = host.querySelector('[data-slot="name"]') as HTMLElement;

    expect(name.textContent?.trim()).toBe("boom");
    expect(host.textContent).not.toContain("review-pr");
    for (const token of harnessChatSkillRowTheme.nameError
      .split(/\s+/)
      .filter(Boolean)) {
      expect(name.classList.contains(token), token).toBe(true);
    }
    expect(
      host.querySelector('[data-slot="status"]')?.textContent?.trim()
    ).toBe("error");
  });

  it("[C17] opens a card with the skill name in a chip and the exact output in a scroll container", () => {
    const output =
      "# Release checklist\n\n- Run the tests.\n- Tag the release.";
    const fixture = mount({
      status: "succeeded",
      toolInput: { name: "review-pr" },
      toolOutput: output,
    });
    const trigger = triggerOf(fixture);

    trigger.click();
    fixture.detectChanges();
    fixture.detectChanges();

    const host = element(fixture);
    const card = host.querySelector(
      '[data-slot="instructions"]'
    ) as HTMLElement;
    const header = card?.querySelector(
      '[data-slot="instructions-header"]'
    ) as HTMLElement;
    const body = card?.querySelector('[data-slot="body"]') as HTMLElement;

    expect(card).not.toBeNull();
    expect(card.getAttribute("role")).toBe("region");
    expect(card.getAttribute("aria-label")).toBe("Instructions");
    expect(card.id).toBe(fixture.componentInstance.contentId());
    expect(header?.firstElementChild?.textContent?.trim()).toBe("Skill");
    expect(card.querySelector('[data-slot="chip"]')?.textContent).toBe(
      "review-pr"
    );
    expect(host.querySelector('[data-slot="chevron"]')?.classList).toContain(
      harnessChatSkillRowTheme.chevronOpen
    );
    expect(body?.textContent).toBe(output);
    expect(body.classList.contains("max-h-52")).toBe(true);
    expect(body.classList.contains("overflow-auto")).toBe(true);
  });

  it("C20 the skill card and its chip are library components", () => {
    const fixture = mount({
      status: "succeeded",
      toolInput: { name: "review-pr" },
      toolOutput: "x",
      open: true,
    });
    const cards = fixture.debugElement.queryAll(By.directive(DcfCardComponent));
    const badges = fixture.debugElement.queryAll(By.directive(DcfBadgeComponent));
    expect(cards).toHaveLength(1);
    expect(badges).toHaveLength(1);
    expect(badges[0].nativeElement.textContent.trim()).toBe("review-pr");
    // The surface of the card is the shared one; the chip has none of its own.
    expect(harnessChatSkillRowTheme.card).toBe(chatCard);
    expect(harnessChatSkillRowTheme.chip).not.toMatch(/(^|[\s:])(border|rounded|bg-)/);
  });

  it("draws every mono class of the card with the mono font of the component stylesheet", () => {
    const scss = readFileSync(
      join(process.cwd(), "../../plugins/chat/src/ui/components/skill-row/skill-row.component.scss"),
      "utf8"
    ).replace(/\/\*[\s\S]*?\*\//g, "");
    const selector = scss.match(/([^{}]+)\{[^{}]*font-family[^{}]*\}/)![1].trim();
    const fixture = mount({ status: "succeeded", toolInput: { name: "review-pr" }, toolOutput: "x", open: true });
    const mono = (fixture.nativeElement as HTMLElement).querySelectorAll(".font-mono");
    expect(mono.length).toBe(3);
    for (const element of Array.from(mono)) expect(element.matches(selector)).toBe(true);
  });

  it("[C19] toggles with the mouse, Enter and Space and flips aria-expanded", () => {
    const fixture = mount({
      status: "succeeded",
      toolOutput: "Instructions body",
    });
    const events: boolean[] = [];
    fixture.componentInstance.toggle.subscribe((value) => events.push(value));
    const trigger = triggerOf(fixture);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-controls")).toBe(
      fixture.componentInstance.contentId()
    );

    trigger.click();
    fixture.detectChanges();
    expect(events).toEqual([true]);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(
      element(fixture).querySelector('[data-slot="instructions"]')
    ).not.toBeNull();

    pressKey(fixture, "Enter");
    expect(events).toEqual([true, false]);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(
      element(fixture).querySelector('[data-slot="instructions"]')
    ).toBeNull();

    pressKey(fixture, " ");
    expect(events).toEqual([true, false, true]);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("disables the trigger and renders no chevron or disclosure region without output", () => {
    const fixture = mount({ toolOutput: null, open: true });
    const host = element(fixture);
    const trigger = triggerOf(fixture);

    expect(trigger.hasAttribute("disabled")).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBeNull();
    expect(trigger.getAttribute("aria-controls")).toBeNull();
    expect(host.querySelector('[data-slot="chevron"]')).toBeNull();
    expect(host.querySelector('[data-slot="instructions"]')).toBeNull();
  });

  it("joins the theme root with the caller className in elementClass", () => {
    const fixture = mount({ className: "custom-root" });
    const component = fixture.componentInstance;

    expect(component.elementClass()).toContain(harnessChatSkillRowTheme.root);
    expect(component.elementClass()).toContain("custom-root");
    expect(element(fixture).querySelector("section")?.className).toContain(
      "custom-root"
    );
  });

  it("receives the dark palette class and ignores it when enableDarkMode is false", () => {
    dark.set(true);
    expect((mount().nativeElement as HTMLElement).classList).toContain(
      "dcf-palette-dark"
    );
    expect(
      (mount({ enableDarkMode: false }).nativeElement as HTMLElement).classList
    ).not.toContain("dcf-palette-dark");
  });

  it("exposes the IDecafComponent members as signals", () => {
    const component = mount().componentInstance as unknown as Record<
      string,
      unknown
    >;
    for (const name of [
      "className",
      "uid",
      "locale",
      "refreshing",
      "enableDarkMode",
    ])
      expect(isSignal(component[name])).toBe(true);
  });

  it("renders every theme slot through the DOM", () => {
    const open = element(
      mount({
        status: "succeeded",
        toolInput: { name: "review-pr" },
        toolOutput: "Check the files.",
        open: true,
      })
    );
    for (const [slot, classes] of Object.entries({
      root: harnessChatSkillRowTheme.root,
      trigger: harnessChatSkillRowTheme.trigger,
      label: harnessChatSkillRowTheme.label,
      icon: harnessChatSkillRowTheme.icon,
      name: harnessChatSkillRowTheme.name,
      chevron: harnessChatSkillRowTheme.chevron,
      chevronOpen: harnessChatSkillRowTheme.chevronOpen,
      cardHost: harnessChatSkillRowTheme.cardHost,
      card: harnessChatSkillRowTheme.card,
      cardContent: harnessChatSkillRowTheme.cardContent,
      chipText: harnessChatSkillRowTheme.chipText,
      cardHeader: harnessChatSkillRowTheme.cardHeader,
      chip: harnessChatSkillRowTheme.chip,
      body: harnessChatSkillRowTheme.body,
    }))
      expectSlotRendered(open, classes, slot);

    const running = element(mount({ status: "running" }));
    expectSlotRendered(
      running,
      harnessChatSkillRowTheme.highlight,
      "highlight"
    );
    expectSlotRendered(running, harnessChatSkillRowTheme.status, "status");

    const failed = element(
      mount({ status: "failed", error: "boom", toolOutput: "x", open: true })
    );
    expectSlotRendered(failed, harnessChatSkillRowTheme.nameError, "nameError");
    expectSlotRendered(failed, harnessChatSkillRowTheme.bodyError, "bodyError");
  });
});
