/**
 * @module harness-prompt-studio/ui/components/completion-card/spec
 * @summary Completion card: output, model, sent parameters, duration, tokens per second,
 * tokens in/out, cost and relative time.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { expectNoAxeViolations } from "@harness/testing/harness-ui-testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import pluginPt from "../../i18n/pt.json";
import {
  formatPromptStudioMoney,
  promptStudioAgo,
  promptStudioDuration,
  promptStudioTokensPerSecond,
} from "../../helpers/format";
import { promptStudioCompletion } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioCompletionCardComponent } from "./completion-card.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as {
    harness?: Record<string, unknown>;
  };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioCompletionCardComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioCompletionCardComponent>;
  const now = 1_700_000_200_000;
  const createdAt = 1_700_000_000_000;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioCompletionCardComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioCompletionCardComponent);
  });

  it("shows output, model, sent parameters, duration, tokens per second, tokens in/out, cost and relative time [C87]", async () => {
    fixture.componentRef.setInput("now", now);
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        createdAt,
        output: "The answer is 42.",
        provider: "openai",
        model: "gpt-4o",
        params: { temperature: 0.5, maxTokens: 100 },
        durationMs: 2000,
        usage: { inputTokens: 10, outputTokens: 20 },
        cost: 0.0012,
        currency: "USD",
        priceKnown: true,
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const text = (id: string): string =>
      host.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "";
    expect(text("prompt-studio-completion-output")).toBe("The answer is 42.");
    expect(text("prompt-studio-completion-model")).toContain("openai");
    expect(text("prompt-studio-completion-model")).toContain("gpt-4o");
    expect(text("prompt-studio-completion-params")).toContain("temperature=0.5");
    expect(text("prompt-studio-completion-params")).toContain("maxTokens=100");
    expect(text("prompt-studio-completion-duration")).toBe(promptStudioDuration(2000));
    expect(text("prompt-studio-completion-tps")).toBe(promptStudioTokensPerSecond(20, 2000));
    expect(text("prompt-studio-completion-tokens")).toBe("10 / 20");
    expect(text("prompt-studio-completion-cost")).toContain(
      formatPromptStudioMoney(0.0012, "USD", "en")
    );
    expect(text("prompt-studio-completion-ago")).toBe(promptStudioAgo(createdAt, now, "en"));
    expect(text("prompt-studio-completion-status")).toContain("Done");
    await expectNoAxeViolations(host);
  });

  it("offers Cancel on a queued or running completion, not on a finished one", () => {
    const cancelled: string[] = [];
    fixture.componentInstance.cancelEvent.subscribe((id) => cancelled.push(id));
    const host = fixture.nativeElement as HTMLElement;
    for (const status of ["queued", "running"] as const) {
      fixture.componentRef.setInput("completion", promptStudioCompletion({ id: "c1", status }));
      fixture.detectChanges();
      const button = host.querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-completion-cancel"] button'
      );
      expect(button).not.toBeNull();
      expect(button!.textContent).toContain("Cancel");
      if (status === "running") button!.click();
    }
    expect(cancelled).toEqual(["c1"]);
    fixture.componentRef.setInput("completion", promptStudioCompletion({ id: "c1", status: "done" }));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-completion-cancel"]')).toBeNull();
  });

  it("strips the internal class and status prefixes of the completion error", () => {
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        status: "failed",
        output: undefined,
        error: "[ConnectionError][503] The provider is unavailable",
        priceKnown: false,
        cost: undefined,
        currency: undefined,
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const error = host.querySelector('[data-testid="prompt-studio-completion-error"]');
    expect(error?.textContent?.trim()).toBe("The provider is unavailable");
    expect(error?.textContent).not.toContain("[ConnectionError]");
    expect(error?.textContent).not.toContain("[503]");
  });

  it("shows the error and no price of a failed completion of a priced model, not Price unknown", () => {
    fixture.componentRef.setInput("now", now);
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        status: "failed",
        output: undefined,
        error: "rate limited",
        priceKnown: false,
        cost: undefined,
        currency: undefined,
        durationMs: undefined,
        usage: undefined,
        params: {},
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-completion-error"]')?.textContent).toContain(
      "rate limited"
    );
    const cost = host.querySelector('[data-testid="prompt-studio-completion-cost"]')?.textContent ?? "";
    expect(cost).toContain("None");
    expect(cost).not.toContain("Price unknown");
    expect(host.querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent).toContain(
      "Failed"
    );
    expect(host.querySelector('[data-testid="prompt-studio-completion-params"]')?.textContent).toContain(
      "None"
    );
  });

  it("shows Price unknown only on a finished completion without a known price", () => {
    fixture.componentRef.setInput("now", now);
    const host = fixture.nativeElement as HTMLElement;
    const cost = (): string =>
      host.querySelector('[data-testid="prompt-studio-completion-cost"]')?.textContent ?? "";
    for (const status of ["queued", "running", "interrupted", "cancelled"] as const) {
      fixture.componentRef.setInput(
        "completion",
        promptStudioCompletion({ status, priceKnown: false, output: undefined })
      );
      fixture.detectChanges();
      expect(cost()).toContain("None");
      expect(cost()).not.toContain("Price unknown");
    }
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({ status: "done", priceKnown: false, cost: undefined, currency: undefined })
    );
    fixture.detectChanges();
    expect(cost()).toContain("Price unknown");
  });

  it("never shows a real non-zero cost as zero", () => {
    fixture.componentRef.setInput("now", now);
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        status: "done",
        cost: 0.000045,
        currency: "USD",
        priceKnown: true,
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const text = host.querySelector('[data-testid="prompt-studio-completion-cost"]')?.textContent?.trim() ?? "";
    expect(text).toContain(formatPromptStudioMoney(0.000045, "USD", "en"));
    expect(text).not.toMatch(/\$0\.00\b/);
    expect(text).toContain("0.000045");
  });

  it("follows a language change without a reload", () => {
    const service = TestBed.inject(TranslateService);
    const base = appEn as unknown as { harness?: Record<string, unknown> };
    service.setTranslation("pt", {
      ...(appEn as object),
      harness: { ...(base.harness ?? {}), ...pluginPt.harness },
    });
    fixture.componentRef.setInput("now", now);
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        createdAt,
        status: "done",
        output: "Answer",
        params: { temperature: 0.5 },
        cost: 0.0012,
        currency: "USD",
        priceKnown: true,
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const text = (id: string): string =>
      host.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "";
    expect(text("prompt-studio-completion-params")).toContain("temperature=0.5");
    expect(text("prompt-studio-completion-status")).toContain("Done");
    service.use("pt");
    fixture.detectChanges();
    expect(text("prompt-studio-completion-status")).toContain("Concluída");
    expect(text("prompt-studio-completion-params")).not.toContain("None");
    fixture.componentRef.setInput("completion", promptStudioCompletion({ createdAt, params: {} }));
    fixture.detectChanges();
    expect(text("prompt-studio-completion-params")).toContain("Nenhum");
    expect(text("prompt-studio-completion-params")).not.toContain("None");
  });

  it("[C32] draws Text raw, Markdown through the markdown reader and JSON as a code block in both formats", () => {
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({ id: "c1", output: "**bold** answer" })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-completion-output"]')?.textContent).toContain(
      "**bold** answer"
    );
    expect(host.querySelector("ngx-decaf-harness-markdown")).toBeNull();
    fixture.componentRef.setInput("format", "markdown");
    fixture.detectChanges();
    const markdown = host.querySelector('[data-testid="prompt-studio-completion-output-markdown"]');
    expect(markdown?.querySelector("ngx-decaf-harness-markdown")).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-completion-output"]')).toBeNull();

    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({ id: "c1", output: '{"answer":42}' })
    );
    for (const format of ["text", "markdown"] as const) {
      fixture.componentRef.setInput("format", format);
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-completion-output-json"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="prompt-studio-completion-output"]')).toBeNull();
      expect(host.querySelector('[data-testid="prompt-studio-completion-output-markdown"]')).toBeNull();
      for (const slot of ["pre", "code"] as const) {
        const element = host.querySelector(
          `[data-testid="prompt-studio-completion-output-json"] [data-slot="${slot}"]`
        )!;
        expect(element.className).toContain("whitespace-pre-wrap");
        expect(element.className).toContain("break-words");
      }
    }
  });

  it("[C34] collapsing one completion hides its body and leaves only its footer line", () => {
    fixture.componentRef.setInput("completion", promptStudioCompletion({ id: "c1", output: "Body text" }));
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-completion-body"]')).not.toBeNull();
    host
      .querySelector<HTMLElement>('[data-testid="prompt-studio-completion-collapse"] button, [data-testid="prompt-studio-completion-collapse"]')!
      .click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-completion-body"]')).toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-completion-footer"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-completion-output"]')).toBeNull();
    host
      .querySelector<HTMLElement>('[data-testid="prompt-studio-completion-collapse"] button, [data-testid="prompt-studio-completion-collapse"]')!
      .click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-completion-body"]')).not.toBeNull();
  });

  it("[C22] each evaluation result shows a status icon with type, name, rule, status and reason on focus and hover", () => {
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        id: "c1",
        output: "hi",
        evaluations: [
          {
            evaluatorId: "e1",
            versionId: "v1",
            status: "passed",
            evaluatorName: "Greeting",
            kind: "text",
            configVersion: 1,
            config: { negate: false, mode: "contains", caseSensitive: true, text: "hi" },
            rule: 'contains "hi"',
            reason: "output contains hi",
          },
          {
            evaluatorId: "e2",
            versionId: "v2",
            status: "failed",
            evaluatorName: "Length check",
            kind: "length",
            configVersion: 2,
            config: { max: { op: "<=", value: 3, unit: "words" } },
            rule: "words <= 3",
            reason: "output has 5 words",
          },
          {
            evaluatorId: "e3",
            versionId: "v3",
            status: "error",
            evaluatorName: "Remote check",
            kind: "external",
            configVersion: 1,
            config: { url: "https://example.com/evaluate", timeoutSeconds: 5 },
            rule: "POST to https://example.com/evaluate",
            reason: "The external evaluator answered 500",
          },
        ],
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const icons = [...host.querySelectorAll<HTMLElement>('[data-testid="prompt-studio-completion-evaluation"]')];
    expect(icons.length).toBe(3);
    expect(icons.map((icon) => icon.getAttribute("data-status"))).toEqual(["passed", "failed", "error"]);
    icons[0].focus();
    fixture.detectChanges();
    const passedTip = icons[0].querySelector(".dcf-tooltip")?.textContent ?? "";
    expect(passedTip).toContain("Text: Greeting");
    expect(passedTip).toContain('contains "hi"');
    expect(passedTip).toContain("PASSED");
    expect(passedTip).toContain("output contains hi");
    icons[1].dispatchEvent(new MouseEvent("mouseenter"));
    fixture.detectChanges();
    const failedTip = icons[1].querySelector(".dcf-tooltip")?.textContent ?? "";
    expect(failedTip).toContain("Length: Length check");
    expect(failedTip).toContain("words <= 3");
    expect(failedTip).toContain("FAILED");
    expect(failedTip).toContain("output has 5 words");
    icons[2].focus();
    fixture.detectChanges();
    const errorTip = icons[2].querySelector(".dcf-tooltip")?.textContent ?? "";
    expect(errorTip).toContain("External: Remote check");
    expect(errorTip).toContain("ERROR");
    expect(errorTip).toContain("The external evaluator answered 500");
  });

  it("[C43] the copy control puts the output on the clipboard", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({ id: "c1", output: "Copy this output." })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host
      .querySelector<HTMLElement>('[data-testid="prompt-studio-completion-copy"] button, [data-testid="prompt-studio-completion-copy"]')!
      .click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("Copy this output."));
  });
});
