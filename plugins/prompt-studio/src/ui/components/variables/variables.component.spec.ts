/**
 * @module harness-prompt-studio/ui/components/variables/spec
 * @summary Variables tab: prompt variables editable, project variables read only, with a link to
 * the project panel.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { IPromptStudioVariableChange } from "../variable-popover/variable-popover.component";
import { DcfHarnessPromptStudioVariablesComponent } from "./variables.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioVariablesComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioVariablesComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioVariablesComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioVariablesComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("promptVariables", { topic: "Archery" });
    fixture.componentRef.setInput("projectVariables", { locale: "pt-BR" });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it("[C32] prompt variables are editable and project variables are read only with a link to the project panel", () => {
    const promptInput = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-prompt-variable-input-topic"] input'
    );
    expect(promptInput).not.toBeNull();
    expect(promptInput!.value).toBe("Archery");
    expect(promptInput!.disabled).toBe(false);
    const label = host().querySelector<HTMLLabelElement>(
      '[data-testid="prompt-studio-prompt-variable-topic"] label'
    );
    expect(label?.textContent?.trim()).toBe("Value topic");
    expect(host().querySelector('[data-testid="prompt-studio-prompt-variable-topic"]')?.textContent).not.toContain(
      "{{topic}}"
    );
    expect(host().querySelector('[data-testid="prompt-studio-project-variable-locale"]')?.textContent).toContain(
      "pt-BR"
    );
    expect(
      host().querySelector('[data-testid="prompt-studio-project-variable-locale"] input')
    ).toBeNull();
    let opened = 0;
    fixture.componentInstance.openProjectEvent.subscribe(() => (opened += 1));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-open-project"] button')!.click();
    expect(opened).toBe(1);
  });

  it("[finding 6] puts the wrap classes on the label itself and its text span for long names", () => {
    const longName = "customer_billing_address_with_a_very_long_descriptive_name_here";
    fixture.componentRef.setInput("promptVariables", { [longName]: "Archery" });
    fixture.detectChanges();
    const row = host().querySelector(`[data-testid="prompt-studio-prompt-variable-${longName}"]`)!;
    const wrap = row.firstElementChild!;
    expect(wrap.classList.contains("min-w-0")).toBe(true);
    expect(wrap.classList.contains("flex-1")).toBe(true);
    const label = row.querySelector("label")!;
    expect(label.classList.contains("flex-wrap")).toBe(true);
    expect(label.classList.contains("break-words")).toBe(true);
    expect(label.classList.contains("min-w-0")).toBe(true);
    const span = label.querySelector("span")!;
    expect(span.textContent).toContain(longName);
    expect(label.classList.contains("[&_span]:min-w-0")).toBe(true);
    expect(label.classList.contains("[&_span]:break-words")).toBe(true);
  });

  it("[C32] saving a prompt variable value emits the change", () => {
    const changes: IPromptStudioVariableChange[] = [];
    fixture.componentInstance.promptVariableChange.subscribe((change) => changes.push(change));
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-prompt-variable-input-topic"] input'
    )!;
    input.value = "Basketball";
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    host()
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-prompt-variable-save-topic"] button')!
      .click();
    expect(changes).toEqual([{ name: "topic", scope: "prompt", value: "Basketball" }]);
  });
});
