/**
 * @module harness-prompt-studio/ui/components/preview/spec
 * @summary Preview dialog: SHA-256 hash, composed system and user text, copy controls, and the
 * same composed text and hash Generate sends.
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
import { composePrompt, versionsFromTexts } from "../../../shared/compose";
import { sha256Hex } from "../../../shared/sha256";
import { promptStudioPrompt } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioPreviewComponent } from "./preview.component";

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const PROMPT = promptStudioPrompt({
  id: "p1",
  variables: { name: "World" },
  texts: { "sys-v1": "You are helpful, {{name}}.", "user-v1": "Hello {{name}}" },
});

describe("DcfHarnessPromptStudioPreviewComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioPreviewComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioPreviewComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioPreviewComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("open", true);
    fixture.componentRef.setInput("prompt", PROMPT);
    fixture.componentRef.setInput(
      "texts",
      PROMPT.texts
    );
    fixture.componentRef.setInput("projectVariables", {});
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  const host = (): HTMLElement => document.body;

  it("[C46] shows the SHA-256 hash, the composed system and user text and a copy control on each", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-preview"]')).not.toBeNull();
    }, 4000);
    const hash = host().querySelector('[data-testid="prompt-studio-fingerprint-hash"]')?.textContent?.trim();
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const system = host().querySelector('[data-testid="prompt-studio-preview-system"]')?.textContent ?? "";
    const user = host().querySelector('[data-testid="prompt-studio-preview-user"]')?.textContent ?? "";
    expect(system).toContain("You are helpful, World.");
    expect(user).toContain("Hello World");
    host()
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-preview-copy-hash"] button')!
      .click();
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-preview-copy-system"] button')!.click();
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-preview-copy-user"] button')!.click();
    expect(writeText).toHaveBeenNthCalledWith(1, hash);
    expect(writeText).toHaveBeenNthCalledWith(2, "You are helpful, World.");
    expect(writeText).toHaveBeenNthCalledWith(3, "Hello World");
  });

  it("[C48] wraps the system and user text preserving line breaks and breaking long unbroken strings", async () => {
    fixture.componentRef.setInput("texts", {
      "sys-v1": "You are helpful, {{name}}.\n" + "x".repeat(400),
      "user-v1": "Hello {{name}}\n" + "y".repeat(400),
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-preview"]')).not.toBeNull();
    }, 4000);
    for (const side of ["system", "user"] as const) {
      const block = host().querySelector(`[data-testid="prompt-studio-preview-${side}-text"]`);
      expect(block).not.toBeNull();
      for (const slot of ["pre", "code"] as const) {
        const element = block!.querySelector(`[data-slot="${slot}"]`)!;
        expect(element.className).toContain("whitespace-pre-wrap");
        expect(element.className).toContain("break-words");
      }
    }
  });

  it("[C47] composes the same system and user text and SHA-256 hash as Generate", async () => {
    const expected = composePrompt(
      { messages: PROMPT.messages, variables: PROMPT.variables },
      versionsFromTexts(PROMPT.texts, PROMPT.versions),
      {}
    );
    expect(expected.hash).toBe(sha256Hex(JSON.stringify(expected.sent)));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-preview"]')).not.toBeNull();
    }, 4000);
    expect(host().querySelector('[data-testid="prompt-studio-fingerprint-hash"]')?.textContent?.trim()).toBe(
      expected.hash
    );
    expect(host().querySelector('[data-testid="prompt-studio-preview-system"]')?.textContent).toContain(
      expected.sent.find((message) => message.role === "system")!.text
    );
    expect(host().querySelector('[data-testid="prompt-studio-preview-user"]')?.textContent).toContain(
      expected.sent.find((message) => message.role === "user")!.text
    );
  });
});
