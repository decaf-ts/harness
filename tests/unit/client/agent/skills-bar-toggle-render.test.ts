/**
 * @jest-environment ./tests/unit/client/core/script-realm/jsdom.environment.cjs
 */
import "@angular/compiler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ɵresolveComponentResources as resolveComponentResources, ɵSIGNAL } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from "@angular/platform-browser-dynamic/testing";
import { TranslateService } from "@ngx-translate/core";
import { ChatSkillsBarComponent } from "../../../../src/client/app/pages/chat/skills-bar/skills-bar.component";

const COMPONENT_DIR = resolve(__dirname, "../../../../src/client/app/pages/chat/skills-bar");

/**
 * Regression coverage for SAA-3873 / UI-26.
 *
 * The template once declared the toggle button as `#toggle`, which shadowed
 * `ChatSkillsBarComponent.toggle()` inside the template. `(click)="toggle()"`
 * then called the element reference and threw `toggle_r2 is not a function`,
 * so the panel never opened. This suite mounts the real component and its real
 * template and drives the toggle through a DOM click, so the shadowing bug
 * fails the test instead of silently passing a text-only template assertion.
 */

/**
 * ts-jest does not emit Angular's class metadata, so the JIT compiler cannot
 * discover signal inputs and `ComponentRef.setInput` rejects them. Write the
 * input signal through its Angular signal node instead, keeping the real
 * component class and template under test.
 */
function applySignalInput(instance: object, name: string, value: unknown): void {
  const signal = (instance as Record<string, unknown>)[name] as Record<symbol, unknown>;
  const node = signal[ɵSIGNAL] as { applyValueToInputSignal(target: unknown, next: unknown): void };
  node.applyValueToInputSignal(node, value);
}

function createBar(): ReturnType<typeof TestBed.createComponent<ChatSkillsBarComponent>> {
  TestBed.configureTestingModule({
    imports: [ChatSkillsBarComponent],
    providers: [
      {
        provide: TranslateService,
        useValue: { instant: (key: string) => key },
      },
    ],
  });
  const fixture = TestBed.createComponent(ChatSkillsBarComponent);
  applySignalInput(fixture.componentInstance, "skills", [
    { name: "release-notes", description: "Draft release notes" },
  ]);
  fixture.detectChanges();
  return fixture;
}

function toggleButton(fixture: { nativeElement: HTMLElement }): HTMLButtonElement {
  return fixture.nativeElement.querySelector(
    "button.harness-skills-bar__toggle",
  ) as HTMLButtonElement;
}

beforeAll(async () => {
  TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
  await resolveComponentResources((url) =>
    Promise.resolve(readFileSync(resolve(COMPONENT_DIR, url.split("/").pop() ?? ""), "utf8")),
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
});

describe("ChatSkillsBarComponent rendered toggle", () => {
  it("opens the panel on click and exposes aria-expanded/aria-controls", () => {
    const fixture = createBar();
    const button = toggleButton(fixture);

    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe(fixture.componentInstance.panelId);
    expect(fixture.nativeElement.querySelector(".harness-skills-bar__panel")).toBeNull();

    button.click();
    fixture.detectChanges();

    expect(button.getAttribute("aria-expanded")).toBe("true");
    const panel = fixture.nativeElement.querySelector(".harness-skills-bar__panel") as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.id).toBe(button.getAttribute("aria-controls"));
    expect(panel.textContent).toContain("release-notes");

    button.click();
    fixture.detectChanges();

    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(fixture.nativeElement.querySelector(".harness-skills-bar__panel")).toBeNull();
  });

  it("closes the rendered panel on Escape", () => {
    const fixture = createBar();
    const button = toggleButton(fixture);
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute("aria-expanded")).toBe("true");

    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();

    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(fixture.nativeElement.querySelector(".harness-skills-bar__panel")).toBeNull();
  });
});
