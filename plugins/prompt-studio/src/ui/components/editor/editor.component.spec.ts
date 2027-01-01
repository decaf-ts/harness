/**
 * @module harness-prompt-studio/ui/components/editor/spec
 * @summary Editor area: composes the library tabs component and switches between the prompt
 * tab and the Details tab.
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
import { promptStudioPrompt } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioEditorComponent } from "./editor.component";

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

describe("DcfHarnessPromptStudioEditorComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioEditorComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioEditorComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioEditorComponent);
    fixture.componentRef.setInput("prompt", promptStudioPrompt());
    fixture.componentRef.setInput("texts", { "sys-v1": "You are helpful.", "user-v1": "Hello {{name}}" });
    fixture.detectChanges();
  });

  it("composes the library tabs component and switches between the prompt tab and the Details tab [C79]", () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector("ngx-decaf-tab")).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-prompt-tab"]')).not.toBeNull();
    const system = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-system"] textarea'
    )!;
    expect(system.value).toBe("You are helpful.");
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    const detailsTab = tabs.find((tab) => (tab.textContent ?? "").includes("Details"))!;
    expect(detailsTab).toBeTruthy();
    detailsTab.click();
    fixture.detectChanges();
    const details = host.querySelector('[data-testid="prompt-studio-details"]')!;
    const promptTabEl = host.querySelector('[data-testid="prompt-studio-prompt-tab"]')!;
    expect(details).not.toBeNull();
    expect((details.closest("section[role='tabpanel']") as HTMLElement).hidden).toBe(false);
    expect((promptTabEl.closest("section[role='tabpanel']") as HTMLElement).hidden).toBe(true);
    const promptTab = tabs.find((tab) => (tab.textContent ?? "").trim() === "Prompt")!;
    promptTab.click();
    fixture.detectChanges();
    expect(
      (host.querySelector('[data-testid="prompt-studio-prompt-tab"]')!.closest("section[role='tabpanel']") as HTMLElement).hidden
    ).toBe(false);
    expect(
      (host.querySelector('[data-testid="prompt-studio-details"]')!.closest("section[role='tabpanel']") as HTMLElement).hidden
    ).toBe(true);
  });

  it("emits the typed text of the variant and the save press", () => {
    const host = fixture.nativeElement as HTMLElement;
    const changed: { id: string; value: string }[] = [];
    let saved = 0;
    fixture.componentInstance.textChange.subscribe((event) => changed.push(event));
    fixture.componentInstance.saveEvent.subscribe(() => (saved += 1));
    const user = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-user"] textarea'
    )!;
    user.value = "Hi {{name}}";
    user.dispatchEvent(new Event("input"));
    expect(changed.at(-1)).toEqual({ id: "user-v1", value: "Hi {{name}}" });
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
    expect(saved).toBe(1);
  });
});
