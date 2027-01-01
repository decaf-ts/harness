/**
 * @module harness-prompt-studio/ui/components/evaluator-list/spec
 * @summary Evaluator list: empty state with explanation and Add New opening the form; every
 * kind row with icon, name, version, rule, description and toggle sending PATCH enabled.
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
import { PROMPT_STUDIO_EVALUATOR_KINDS } from "../../../shared/evaluators";
import { PROMPT_STUDIO_EVALUATOR_ICONS } from "../../helpers/evaluators";
import {
  fakePromptStudioTransport,
  promptStudioEvaluator,
} from "../../testing/fake-transport";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessEvaluatorListComponent } from "./evaluator-list.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const CONFIGS: Record<string, Record<string, unknown>> = {
  length: { min: { op: ">=", value: 1, unit: "tokens" } },
  regex: { pattern: "^yes", negate: false },
  boolean: { expected: true },
  text: { negate: false, mode: "contains", caseSensitive: true, text: "hello" },
  number: { value: 42 },
  json: { rootType: "object" },
  format: { format: "yaml" },
  judge: { provider: "local", model: "alpha", rubric: [{ criterion: "clear", weight: 1 }], threshold: 4 },
  time: { max: { op: "<=", value: 5 }, unit: "s" },
  external: { url: "https://example.com/evaluate", timeoutSeconds: 5 },
  schema: { requiredKeys: ["name"] },
  cost: { max: { op: "<=", value: 1 }, currency: "USD" },
};

function allKinds(): PromptStudioEvaluatorView[] {
  return PROMPT_STUDIO_EVALUATOR_KINDS.map((kind, index) =>
    promptStudioEvaluator({
      id: `ev-${kind}`,
      name: `Check ${kind}`,
      description: `Description ${kind}`,
      kind,
      order: index,
      configVersion: 3,
      config: CONFIGS[kind] ?? {},
    })
  );
}

describe("DcfHarnessEvaluatorListComponent", () => {
  let fixture: ComponentFixture<DcfHarnessEvaluatorListComponent>;
  let transport: ReturnType<typeof fakePromptStudioTransport>;

  beforeEach(() => {
    document.body.replaceChildren();
    transport = fakePromptStudioTransport({
      evaluators: { p1: [promptStudioEvaluator({ promptId: "p1" })] },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessEvaluatorListComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessEvaluatorListComponent);
    fixture.componentRef.setInput("promptId", "p1");
  });

  it("[C13] empty list explains what evaluators do and Add New opens the evaluator form", () => {
    fixture.componentRef.setInput("evaluators", []);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const empty = host.querySelector('[data-testid="prompt-studio-evaluators-empty"]');
    expect(empty).not.toBeNull();
    expect(empty!.textContent).toContain("Evaluators check every new answer automatically");
    const add = host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-add"]');
    expect(add).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-evaluator-form-body"]')).toBeNull();
    add!.click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-evaluator-form-body"]')).not.toBeNull();
  });

  it("[C15] every kind row shows its icon, name, version, rule, description and toggle sends PATCH enabled", async () => {
    fixture.componentRef.setInput("evaluators", allKinds());
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const rows = [...host.querySelectorAll<HTMLElement>('[data-testid="prompt-studio-evaluator-row"]')];
    expect(rows.length).toBe(12);
    for (const kind of PROMPT_STUDIO_EVALUATOR_KINDS) {
      const row = rows.find((entry) => entry.getAttribute("data-kind") === kind);
      expect(row, kind).toBeTruthy();
      const icon = row!.querySelector("ngx-decaf-icon");
      expect(icon, `${kind} icon`).not.toBeNull();
      const href =
        icon!.querySelector("use")?.getAttribute("href") ??
        icon!.querySelector("use")?.getAttribute("xlink:href") ??
        icon!.innerHTML;
      expect(href, `${kind} icon name`).toContain(PROMPT_STUDIO_EVALUATOR_ICONS[kind]);
      expect(row!.querySelector('[data-testid="prompt-studio-evaluator-name"]')?.textContent?.trim()).toBe(
        `Check ${kind}`
      );
      expect(row!.querySelector('[data-testid="prompt-studio-evaluator-version"]')?.textContent).toContain(
        "(v3)"
      );
      const rule = row!.querySelector('[data-testid="prompt-studio-evaluator-rule"]')?.textContent?.trim();
      expect(rule, `${kind} rule`).toBeTruthy();
      expect(row!.querySelector('[data-testid="prompt-studio-evaluator-description"]')?.textContent?.trim()).toBe(
        `Description ${kind}`
      );
      expect(row!.querySelector('[data-testid="prompt-studio-evaluator-toggle"]')).not.toBeNull();
    }
    const first = rows.find((entry) => entry.getAttribute("data-kind") === "length")!;
    const toggle = first.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-evaluator-toggle"] input'
    )!;
    expect(toggle).not.toBeNull();
    toggle.click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenCalledWith("ev-length", { enabled: false })
    );
  });
});
