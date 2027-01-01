/**
 * @module harness-prompt-studio/ui/components/prompt-dialog/spec
 * @summary Completion prompt dialog: hash, frozen texts, output, counts, tokens and copy controls.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { promptStudioCompletion } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioPromptDialogComponent } from "./prompt-dialog.component";

const COMPLETION = promptStudioCompletion({
  id: "c1",
  promptId: "p1",
  hash: "abc123hash",
  sent: [
    { role: "system", text: "Frozen system text." },
    { role: "user", text: "Frozen user text." },
  ],
  output: "One two three four five.",
  usage: { inputTokens: 12, outputTokens: 34 },
});

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioPromptDialogComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioPromptDialogComponent>;
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.body.replaceChildren();
    writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioPromptDialogComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioPromptDialogComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("completion", COMPLETION);
    fixture.componentRef.setInput("open", true);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const dialog = (): HTMLElement =>
    document.body.querySelector<HTMLElement>('[data-testid="prompt-studio-prompt-dialog"]')!;
  const text = (id: string): string =>
    dialog().querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "";

  it("[C15] shows the hash, frozen system and user text, output, counts and tokens", () => {
    expect(dialog()).not.toBeNull();
    expect(text("prompt-studio-prompt-dialog-hash")).toBe("abc123hash");
    expect(text("prompt-studio-prompt-dialog-system-text")).toContain("Frozen system text.");
    expect(text("prompt-studio-prompt-dialog-user-text")).toContain("Frozen user text.");
    expect(text("prompt-studio-prompt-dialog-output-text")).toContain("One two three four five.");
    expect(text("prompt-studio-prompt-dialog-output-chars")).toBe("24");
    expect(text("prompt-studio-prompt-dialog-output-words")).toBe("5");
    expect(text("prompt-studio-prompt-dialog-input-tokens")).toBe("12");
    expect(text("prompt-studio-prompt-dialog-output-tokens")).toBe("34");
  });

  it("[C15] each copy control puts its own text on the clipboard", async () => {
    dialog().querySelector<HTMLElement>('[data-testid="prompt-studio-prompt-dialog-copy-hash"] button, [data-testid="prompt-studio-prompt-dialog-copy-hash"]')!.click();
    dialog().querySelector<HTMLElement>('[data-testid="prompt-studio-prompt-dialog-copy-system"] button, [data-testid="prompt-studio-prompt-dialog-copy-system"]')!.click();
    dialog().querySelector<HTMLElement>('[data-testid="prompt-studio-prompt-dialog-copy-user"] button, [data-testid="prompt-studio-prompt-dialog-copy-user"]')!.click();
    dialog().querySelector<HTMLElement>('[data-testid="prompt-studio-prompt-dialog-copy-output"] button, [data-testid="prompt-studio-prompt-dialog-copy-output"]')!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(4));
    expect(writeText.mock.calls.map((call) => call[0])).toEqual([
      "abc123hash",
      "Frozen system text.",
      "Frozen user text.",
      "One two three four five.",
    ]);
  });
});
