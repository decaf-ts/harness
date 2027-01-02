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
import { en as appEn, pt as appPt } from "@harness/testing/catalogs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import pluginPt from "../../i18n/pt.json";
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
  code: { code: "return output.length > 0;" },
};

const EXPECTED_RULES: Record<string, string> = {
  length: "tokens >= 1",
  regex: "matches /^yes/",
  boolean: "equals true",
  text: 'contains "hello"',
  number: "equals 42",
  json: "valid JSON object",
  format: "valid YAML",
  judge: "LLM judges 1 criterion (threshold 4)",
  time: "time <= 5 s",
  external: "POST to https://example.com/evaluate",
  schema: "JSON object with keys: name",
  cost: "cost <= 1 USD",
  code: "JavaScript check",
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

  it("warns when a code evaluator is listed while the sandbox cannot isolate the network", async () => {
    fixture.destroy();
    transport["codeSandbox"].mockResolvedValue({ bwrap: true, networkIsolated: false });
    fixture = TestBed.createComponent(DcfHarnessEvaluatorListComponent);
    fixture.componentRef.setInput("promptId", "p1");
    fixture.componentRef.setInput("evaluators", [
      promptStudioEvaluator({
        id: "ev-code",
        promptId: "p1",
        name: "Code check",
        kind: "code",
        config: { code: "return true;" },
      }),
    ]);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        (fixture.nativeElement as HTMLElement).querySelector(
          '[data-testid="prompt-studio-code-network-notice"]'
        )
      ).not.toBeNull();
    });
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('[data-testid="prompt-studio-code-network-notice"]')!
        .textContent
    ).toContain("Network is not isolated");
  });

  it("refreshes the sandbox isolation when the list changes so the notice follows a later code run", async () => {
    const row = (): PromptStudioEvaluatorView =>
      promptStudioEvaluator({
        id: "ev-code",
        promptId: "p1",
        name: "Code check",
        kind: "code",
        config: { code: "return true;" },
      });
    transport["codeSandbox"].mockResolvedValue({ bwrap: true, networkIsolated: true });
    fixture.componentRef.setInput("evaluators", [row()]);
    fixture.detectChanges();
    await vi.waitFor(() => expect(transport["codeSandbox"]).toHaveBeenCalled());
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-code-network-notice"]')).toBeNull();
    const calls = (transport["codeSandbox"] as unknown as { mock: { calls: unknown[] } }).mock
      .calls.length;

    transport["codeSandbox"].mockResolvedValue({ bwrap: true, networkIsolated: false });
    fixture.componentRef.setInput("evaluators", [row()]);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host.querySelector('[data-testid="prompt-studio-code-network-notice"]')
      ).not.toBeNull();
    });
    expect(
      (transport["codeSandbox"] as unknown as { mock: { calls: unknown[] } }).mock.calls.length
    ).toBeGreaterThan(calls);
  });

  it("[C14] Edit reopens the form after keeping the typed edits from the X and after discarding", async () => {
    const evaluator = promptStudioEvaluator({
      id: "ev-1",
      promptId: "p1",
      name: "Editable",
      kind: "text",
      config: CONFIGS["text"],
    });
    fixture.componentRef.setInput("evaluators", [evaluator]);
    const patchEvaluator = transport["patchEvaluator"] as unknown as (
      id: string,
      body: Record<string, unknown>
    ) => Promise<unknown>;
    await patchEvaluator("ev-1", { name: "Editable", config: CONFIGS["text"] });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const edit = (): HTMLButtonElement =>
      host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-edit"] button')!;
    const body = (): Element | null =>
      host.querySelector('[data-testid="prompt-studio-evaluator-form-body"]');
    const name = (): HTMLInputElement =>
      host.querySelector<HTMLInputElement>('[data-testid="prompt-studio-evaluator-field-name"] input')!;

    edit().click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(body()).not.toBeNull();
    });
    name().value = "Changed";
    name().dispatchEvent(new Event("input"));
    fixture.detectChanges();

    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-form"] [data-testid="dialog-close"] button'
      )!
      .click();
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-keep-editing"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(body()).not.toBeNull();
    expect(name().value).toBe("Changed");

    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-cancel"] button')!
      .click();
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard-confirm"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(body()).toBeNull();

    edit().click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(body()).not.toBeNull();
    });
    expect(name().value).toBe("Editable");
  });

  it("reloads the stored evaluator so reopening after a stale 409 shows the other tab's values", async () => {
    const evaluator = promptStudioEvaluator({
      id: "ev-1",
      promptId: "p1",
      name: "Original",
      description: "Old",
      kind: "text",
      config: CONFIGS["text"],
      configVersion: 2,
    });
    fixture.componentRef.setInput("evaluators", [evaluator]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const edit = (): HTMLButtonElement =>
      host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-edit"] button')!;
    const body = (): Element | null =>
      host.querySelector('[data-testid="prompt-studio-evaluator-form-body"]');
    const name = (): HTMLInputElement =>
      host.querySelector<HTMLInputElement>('[data-testid="prompt-studio-evaluator-field-name"] input')!;
    const description = (): HTMLInputElement =>
      host.querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-evaluator-field-description"] input'
      )!;

    edit().click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(body()).not.toBeNull();
    });
    name().value = "Mine";
    name().dispatchEvent(new Event("input"));
    fixture.detectChanges();
    const patchEvaluator = transport["patchEvaluator"] as unknown as (
      id: string,
      body: Record<string, unknown>
    ) => Promise<unknown>;
    await patchEvaluator("ev-1", { name: "Other tab", description: "Other text" });

    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-save"] button')!
      .click();
    await vi.waitFor(() =>
      expect(host.querySelector('[data-testid="prompt-studio-evaluator-form-stale"]')).not.toBeNull()
    );
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-cancel"] button')!
      .click();
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard-confirm"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(body()).toBeNull();

    edit().click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(body()).not.toBeNull();
    });
    expect(name().value).toBe("Other tab");
    expect(description().value).toBe("Other text");
  });

  it("[C15] every kind row shows its icon, name, version, rule, description and toggle sends PATCH enabled", async () => {
    fixture.componentRef.setInput("evaluators", allKinds());
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const rows = [...host.querySelectorAll<HTMLElement>('[data-testid="prompt-studio-evaluator-row"]')];
    expect(rows.length).toBe(13);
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
      expect(rule, `${kind} rule`).toBe(EXPECTED_RULES[kind]);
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

  it("[C15] writes a negated text rule with its own grammar and translates the rule lines", () => {
    const negated = promptStudioEvaluator({
      id: "ev-negated",
      promptId: "p1",
      name: "No hello",
      kind: "text",
      config: { negate: true, mode: "contains", caseSensitive: true, text: "hello" },
    });
    fixture.componentRef.setInput("evaluators", [negated]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const rule = (): string =>
      host.querySelector('[data-testid="prompt-studio-evaluator-rule"]')?.textContent?.trim() ?? "";
    expect(rule()).toBe('does not contain "hello"');
    const first = rule();
    expect(first).not.toContain("does not contains");

    const service = TestBed.inject(TranslateService);
    const base = appPt as unknown as { harness?: Record<string, unknown> };
    service.setTranslation("pt", {
      ...(appPt as object),
      harness: { ...(base.harness ?? {}), ...pluginPt.harness },
    });
    service.use("pt");
    fixture.detectChanges();
    expect(rule()).toBe('não contém "hello"');
  });

  it("[C26] imported code evaluator is off and turning it on asks a confirmation showing its code", async () => {
    const code = "return output === 'ok';";
    const evaluator = promptStudioEvaluator({
      id: "ev-code",
      promptId: "p1",
      name: "Imported code",
      kind: "code",
      enabled: false,
      config: { code },
    });
    fixture.componentRef.setInput("evaluators", [evaluator]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const toggle = (): HTMLInputElement =>
      host.querySelector<HTMLInputElement>('[data-testid="prompt-studio-evaluator-toggle"] input')!;
    expect(toggle().checked).toBe(false);
    toggle().click();
    fixture.detectChanges();
    expect(transport["patchEvaluator"]).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-evaluator-code"]')).not.toBeNull();
    });
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-code"]')!.textContent
    ).toContain(code);
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-code-cancel"] button')!
      .click();
    fixture.detectChanges();
    expect(transport["patchEvaluator"]).not.toHaveBeenCalled();
    expect(toggle().checked).toBe(false);
    toggle().click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-evaluator-code-confirm"]')).not.toBeNull();
    });
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-code-confirm"] button')!
      .click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenCalledWith("ev-code", {
        enabled: true,
        confirmCode: true,
        baseUpdatedAt: evaluator.updatedAt,
      })
    );
  });

  it("[C36] a stale code confirmation answers 409, reloads the row and shows the other tab's code before turning on", async () => {
    const createEvaluator = transport["createEvaluator"] as unknown as (
      promptId: string,
      body: Record<string, unknown>
    ) => Promise<PromptStudioEvaluatorView>;
    const patchEvaluator = transport["patchEvaluator"] as unknown as (
      id: string,
      body: Record<string, unknown>
    ) => Promise<PromptStudioEvaluatorView>;
    const created = await createEvaluator("p1", {
      name: "Toggle code",
      kind: "code",
      description: "",
      config: { code: "return true;" },
    });
    const stored = await patchEvaluator(created.id, { enabled: false });
    fixture.componentRef.setInput("evaluators", [stored]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const toggle = (): HTMLInputElement =>
      host.querySelector<HTMLInputElement>('[data-testid="prompt-studio-evaluator-toggle"] input')!;
    expect(toggle().checked).toBe(false);
    toggle().click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-evaluator-code"]')).not.toBeNull();
    });
    const otherTab = await patchEvaluator(stored.id, {
      config: { code: "return false;" },
    });
    expect(otherTab.updatedAt).toBeGreaterThan(stored.updatedAt);
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-code-confirm"] button')!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-evaluators-error"]')).not.toBeNull();
    });
    expect(toggle().checked).toBe(false);
    toggle().click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host.querySelector('[data-testid="prompt-studio-evaluator-code"]')?.textContent
      ).toContain("return false;");
    });
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-code-confirm"] button')!
      .click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenCalledWith(stored.id, {
        enabled: true,
        confirmCode: true,
        baseUpdatedAt: otherTab.updatedAt,
      })
    );
  });

  it("[C68] imported external evaluator is off and turning it on asks a confirmation showing its URL", async () => {
    const external = promptStudioEvaluator({
      id: "ev-ext",
      promptId: "p1",
      name: "Remote",
      kind: "external",
      enabled: false,
      config: { url: "https://example.com/hook", timeoutSeconds: 5 },
    });
    fixture.componentRef.setInput("evaluators", [external]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const toggle = (): HTMLInputElement =>
      host.querySelector<HTMLInputElement>('[data-testid="prompt-studio-evaluator-toggle"] input')!;
    expect(toggle().checked).toBe(false);
    toggle().click();
    fixture.detectChanges();
    expect(transport["patchEvaluator"]).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-evaluator-external-url"]')).not.toBeNull();
    });
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-external-url"]')!.textContent
    ).toContain("https://example.com/hook");
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-external-cancel"] button')!
      .click();
    fixture.detectChanges();
    expect(transport["patchEvaluator"]).not.toHaveBeenCalled();
    toggle().click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-evaluator-external-confirm"]')).not.toBeNull();
    });
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-external-confirm"] button')!
      .click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenCalledWith("ev-ext", { enabled: true })
    );
  });
});
