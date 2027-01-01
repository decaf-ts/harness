/**
 * @module harness-prompt-studio/ui/components/fragments/spec
 * @summary Fragments trail: one step per fragment in message order with block, variant, `(vN)`
 * above 1, and a popover with role, frozen resolved text and marked variable values.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioFragment, PromptStudioVariableValue } from "../../../shared/contracts";
import { DcfHarnessPromptStudioFragmentsComponent } from "./fragments.component";

const FRAGMENTS: PromptStudioFragment[] = [
  {
    role: "system",
    blockId: "b1",
    blockName: "Instructions",
    refId: "v1",
    refName: "Formal",
    versionId: "ver1",
    versionNumber: 1,
    text: "Answer for ACME in formal tone.",
    template: "Answer for {{company}} in {{tone}} tone.",
  },
  {
    role: "user",
    blockId: "b2",
    blockName: "Data",
    refId: "i1",
    refName: "Row 1",
    versionId: "ver2",
    versionNumber: 3,
    text: "Explain ACME to a beginner.",
    template: "Explain {{company}} to a beginner.",
  },
  {
    role: "user",
    blockId: "b3",
    refId: "v4",
    versionId: "ver4",
    versionNumber: 2,
    text: "Frozen text.",
  },
];

const VARIABLES: PromptStudioVariableValue[] = [
  { name: "company", scope: "project", value: "ACME" },
  { name: "tone", scope: "prompt", value: "formal" },
];

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioFragmentsComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioFragmentsComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioFragmentsComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioFragmentsComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("fragments", FRAGMENTS);
    fixture.componentRef.setInput("variables", VARIABLES);
    fixture.detectChanges();
  });

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it("[C13] draws one step per fragment in message order with block and variant names and (vN) only above 1", () => {
    const steps = host().querySelectorAll<HTMLElement>('[data-testid^="prompt-studio-fragment-"]');
    const ordered = [...steps].filter((step) => /^prompt-studio-fragment-\d+$/.test(step.dataset["testid"] ?? ""));
    expect(ordered).toHaveLength(3);
    expect(ordered[0].textContent).toContain("Instructions");
    expect(ordered[0].textContent).toContain("Formal");
    expect(ordered[0].textContent).not.toContain("(v");
    expect(ordered[1].textContent).toContain("Data");
    expect(ordered[1].textContent).toContain("Row 1");
    expect(ordered[1].textContent).toContain("(v3)");
    expect(ordered[2].textContent).toContain("(v2)");
    expect(ordered[2].textContent).toContain("Block b3");
    expect(ordered[2].textContent).toContain("Unnamed variant");
  });

  it("[C14] pointing at or focusing a step shows its role, frozen resolved text and marked variable values", () => {
    const step = host().querySelector<HTMLElement>('[data-testid="prompt-studio-fragment-0"]')!;
    step.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    fixture.detectChanges();
    let popover = host().querySelector<HTMLElement>('[data-testid="prompt-studio-fragment-popover"]')!;
    expect(popover).not.toBeNull();
    expect(popover.querySelector('[data-testid="prompt-studio-fragment-role"]')?.textContent?.trim()).toBe("System");
    expect(popover.textContent).toContain("Answer for ACME in formal tone.");
    let marks = [...popover.querySelectorAll<HTMLElement>('[data-testid="prompt-studio-fragment-variable"]')];
    expect(marks.map((mark) => [mark.dataset["variable"], mark.dataset["scope"], mark.textContent])).toEqual([
      ["company", "project", "ACME"],
      ["tone", "prompt", "formal"],
    ]);
    step.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="prompt-studio-fragment-popover"]')).toBeNull();

    const second = host().querySelector<HTMLElement>('[data-testid="prompt-studio-fragment-1"]')!;
    second.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    fixture.detectChanges();
    popover = host().querySelector<HTMLElement>('[data-testid="prompt-studio-fragment-popover"]')!;
    expect(popover.querySelector('[data-testid="prompt-studio-fragment-role"]')?.textContent?.trim()).toBe("User");
    expect(popover.textContent).toContain("Explain ACME to a beginner.");
    marks = [...popover.querySelectorAll<HTMLElement>('[data-testid="prompt-studio-fragment-variable"]')];
    expect(marks).toHaveLength(1);
    expect(marks[0].dataset["variable"]).toBe("company");
  });

  it("[finding 6] marks a variable only at the position the template composed it", () => {
    fixture.componentRef.setInput("fragments", [
      {
        role: "user",
        blockId: "block-fruit123",
        blockName: "Block#fruit1",
        refId: "v1",
        refName: "Variant 1",
        versionId: "ver1",
        versionNumber: 1,
        text: "Rate a a and say a lot",
        template: "Rate a {{fruit}} and say a lot",
      },
    ]);
    fixture.componentRef.setInput("variables", [
      { name: "fruit", scope: "prompt", value: "a" },
    ]);
    fixture.detectChanges();
    const step = host().querySelector<HTMLElement>('[data-testid="prompt-studio-fragment-0"]')!;
    step.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    fixture.detectChanges();
    const popover = host().querySelector<HTMLElement>('[data-testid="prompt-studio-fragment-popover"]')!;
    const marks = [...popover.querySelectorAll<HTMLElement>('[data-testid="prompt-studio-fragment-variable"]')];
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe("a");
    expect(popover.textContent).toContain("Rate a a and say a lot");
  });

  it("[finding 4] shows distinct frozen default names for unnamed blocks and variants", () => {
    fixture.componentRef.setInput("fragments", [
      {
        role: "user",
        blockId: "block-abc123",
        blockName: "Block#abc123",
        refId: "var1",
        refName: "Variant 1",
        versionId: "ver1",
        versionNumber: 1,
        text: "One",
      },
      {
        role: "user",
        blockId: "block-def456",
        blockName: "Block#def456",
        refId: "var2",
        refName: "Variant 2",
        versionId: "ver2",
        versionNumber: 1,
        text: "Two",
      },
    ]);
    fixture.detectChanges();
    const labels = [...host().querySelectorAll<HTMLElement>('[data-testid="prompt-studio-fragment-block"]')].map(
      (element) => element.textContent?.trim()
    );
    const variants = [
      ...host().querySelectorAll<HTMLElement>('[data-testid="prompt-studio-fragment-variant"]'),
    ].map((element) => element.textContent?.trim());
    expect(labels).toEqual(["Block#abc123", "Block#def456"]);
    expect(variants).toEqual(["Variant 1", "Variant 2"]);
  });
});
