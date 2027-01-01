/**
 * @module harness-prompt-studio/ui/components/evaluator-form/spec
 * @summary Evaluator form: the twelve kinds with only the chosen type's fields; edit version and
 * executed mark; unsaved input asks before closing; a stale save keeps the typed values and
 * reloads the head version as the new base.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioEvaluatorView } from "../../../shared/contracts";
import {
  fakePromptStudioTransport,
  promptStudioEvaluator,
} from "../../testing/fake-transport";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessEvaluatorFormComponent } from "./evaluator-form.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const KIND_NAMES = [
  "Length",
  "Regex",
  "Boolean",
  "Text",
  "Number",
  "JSON",
  "Format",
  "LLM",
  "Time",
  "External",
  "Schema",
  "Cost",
];

const REQUIRED_FIELDS: Record<string, string[]> = {
  length: ["min-op", "min-value", "max-op", "max-value", "exact", "exact-value", "unit"],
  regex: ["pattern", "negate"],
  boolean: ["expected"],
  text: ["mode", "text", "caseSensitive", "negate"],
  number: ["number-value", "min-op", "min-value", "max-op", "max-value"],
  json: ["rootType"],
  format: ["format"],
  judge: ["provider", "model", "rubric", "criterion-0", "weight-0", "add-criterion", "threshold"],
  time: ["max-op", "max-value", "min-op", "min-value", "unit"],
  external: ["url", "timeoutSeconds"],
  schema: ["requiredKeys"],
  cost: ["max-op", "max-value", "currency"],
};

const UNIQUE_FIELDS: Record<string, string> = {
  length: "exact",
  regex: "pattern",
  boolean: "expected",
  text: "caseSensitive",
  number: "number-value",
  json: "rootType",
  format: "format",
  judge: "rubric",
  external: "url",
  schema: "requiredKeys",
  cost: "currency",
};

describe("DcfHarnessEvaluatorFormComponent", () => {
  let fixture: ComponentFixture<DcfHarnessEvaluatorFormComponent>;
  let transport: ReturnType<typeof fakePromptStudioTransport>;
  let host: HTMLElement;

  const field = (name: string): HTMLElement | null =>
    host.querySelector(`[data-testid="prompt-studio-evaluator-field-${name}"]`);

  const open = (evaluator: PromptStudioEvaluatorView | null = null): void => {
    fixture.componentRef.setInput("promptId", "p1");
    fixture.componentRef.setInput("evaluator", evaluator);
    fixture.componentRef.setInput("open", true);
    fixture.detectChanges();
  };

  const pick = async (name: string, text: string): Promise<void> => {
    field(name)!
      .querySelector<HTMLElement>('[role="combobox"]')!
      .click();
    await vi.waitFor(() => {
      expect(document.querySelector('[role="option"]')).not.toBeNull();
    });
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (entry) => entry.textContent?.trim() === text
    )!;
    option.click();
    fixture.detectChanges();
  };

  const type = (name: string, value: string): void => {
    const input = field(name)!.querySelector<HTMLInputElement>("input")!;
    input.value = value;
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
  };

  beforeEach(() => {
    document.body.replaceChildren();
    transport = fakePromptStudioTransport({
      evaluators: {
        p1: [
          promptStudioEvaluator({
            id: "ev-1",
            promptId: "p1",
            configVersion: 4,
            executed: true,
          }),
        ],
      },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessEvaluatorFormComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessEvaluatorFormComponent);
    host = fixture.nativeElement as HTMLElement;
  });

  it("[C14] asks name, type and description, offers exactly the twelve kinds and shows only the chosen type's fields", async () => {
    open();
    expect(field("name")).not.toBeNull();
    expect(field("description")).not.toBeNull();
    expect(field("kind")).not.toBeNull();
    field("kind")!
      .querySelector<HTMLElement>('[role="combobox"]')!
      .click();
    await vi.waitFor(() => {
      expect(document.querySelector('[role="option"]')).not.toBeNull();
    });
    const offers = [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((node) =>
      node.textContent?.trim()
    );
    expect(offers).toEqual(KIND_NAMES);
    expect(offers).not.toContain("Code");
    document.querySelector<HTMLElement>('[role="option"]')!.click();
    fixture.detectChanges();

    const kinds: Record<string, string> = {
      Length: "length",
      Regex: "regex",
      Boolean: "boolean",
      Text: "text",
      Number: "number",
      JSON: "json",
      Format: "format",
      LLM: "judge",
      Time: "time",
      External: "external",
      Schema: "schema",
      Cost: "cost",
    };
    for (const label of KIND_NAMES) {
      await pick("kind", label);
      const kind = kinds[label];
      const required = REQUIRED_FIELDS[kind];
      for (const name of required) {
        expect(field(name), `${label} shows ${name}`).not.toBeNull();
      }
      for (const [other, marker] of Object.entries(UNIQUE_FIELDS)) {
        if (other === kind) continue;
        expect(field(marker), `${label} hides ${other} field ${marker}`).toBeNull();
      }
    }
  });

  it("[C16] opening an evaluator for edit shows its version and EXECUTED or NOT EXECUTED", () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1", configVersion: 4, executed: true }));
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-version"]')?.textContent
    ).toContain("(v4)");
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-executed"]')?.textContent?.trim()
    ).toBe("EXECUTED");

    fixture.componentRef.setInput("open", false);
    fixture.detectChanges();
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1", configVersion: 2, executed: false }));
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-version"]')?.textContent
    ).toContain("(v2)");
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-executed"]')?.textContent?.trim()
    ).toBe("NOT EXECUTED");
  });

  it("asks before closing with unsaved input and keeps editing when told", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1" }));
    type("name", "Changed");
    const cancel = host.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-evaluator-cancel"] button'
    )!;
    cancel.click();
    fixture.detectChanges();
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-discard"] [role="dialog"]')
    ).not.toBeNull();
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-keep-editing"] button')!
      .click();
    fixture.detectChanges();
    expect((field("name")!.querySelector<HTMLInputElement>("input")!).value).toBe("Changed");
    cancel.click();
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard-confirm"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-evaluator-form-body"]')).toBeNull();
  });

  it("refuses a stale save with the head version as the new base and keeps the typed text", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1", configVersion: 4, executed: true }));
    type("name", "Mine");
    // Another tab saves the evaluator first: the head moves to version 2.
    const otherTab = transport["patchEvaluator"] as unknown as (
      id: string,
      body: Record<string, unknown>
    ) => Promise<unknown>;
    await otherTab("ev-1", {
      baseVersion: 4,
      config: { negate: false, mode: "equals", caseSensitive: false, text: "other" },
    });
    const save = host.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-evaluator-save"] button'
    )!;
    save.click();
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-testid="prompt-studio-evaluator-form-stale"]')
      ).not.toBeNull()
    );
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-version"]')?.textContent
    ).toContain("(v5)");
    expect((field("name")!.querySelector<HTMLInputElement>("input")!).value).toBe("Mine");
    save.click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenLastCalledWith(
        "ev-1",
        expect.objectContaining({ name: "Mine", baseVersion: 5 })
      )
    );
  });
});
