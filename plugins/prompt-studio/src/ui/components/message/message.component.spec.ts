/**
 * @module harness-prompt-studio/ui/components/message/spec
 * @summary Message section of the editor: blocks, Add Block, token count, collapse, copy and the
 * save shortcuts shown below the messages.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { estimateContent } from "@decaf-ts/harness/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioBlock } from "../../../shared/contracts";
import { promptStudioPrompt } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioEditorComponent } from "../editor/editor.component";
import { DcfHarnessPromptStudioMessageComponent } from "./message.component";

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

const BLOCKS: PromptStudioBlock[] = [
  {
    id: "b1",
    kind: "text",
    muted: false,
    activeId: "v1",
    variants: [{ id: "v1" }],
  },
  {
    id: "b2",
    kind: "text",
    muted: true,
    activeId: "v2",
    variants: [{ id: "v2" }],
  },
];

describe("DcfHarnessPromptStudioMessageComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioMessageComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioMessageComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioMessageComponent);
    fixture.componentRef.setInput("role", "system");
    fixture.componentRef.setInput("blocks", BLOCKS);
    fixture.componentRef.setInput("texts", { v1: "You are {{who}}.", v2: "Muted text" });
    fixture.componentRef.setInput("promptVariables", { who: "Ana" });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("[C1] shows the title, blocks, Add Block, token count, collapse and copy controls", () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-message-title-system"]')?.textContent).toContain(
      "System Message"
    );
    expect(host.querySelector('[data-testid="prompt-studio-block-b1"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-block-b2"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-add-block"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-message-collapse-system"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-message-copy-system"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-message-tokens-system"]')?.textContent?.trim()).toBe(
      String(estimateContent("You are Ana."))
    );
  });

  it("[C2] copies the composed text of the message to the clipboard", () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const host = fixture.nativeElement as HTMLElement;
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-message-copy-system"] button')!
      .click();
    expect(writeText).toHaveBeenCalledWith("You are Ana.");
  });

  it("[C9] collapse keeps only the header and the token count", () => {
    const host = fixture.nativeElement as HTMLElement;
    const tokens = host.querySelector('[data-testid="prompt-studio-message-tokens-system"]')?.textContent;
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-message-collapse-system"] button')!
      .click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-block-b1"]')).toBeNull();
    expect(host.querySelector('[data-testid="prompt-studio-message-title-system"]')?.textContent).toContain(
      "System Message"
    );
    expect(host.querySelector('[data-testid="prompt-studio-message-tokens-system"]')?.textContent).toBe(
      tokens
    );
  });

  it("[C49] updates the message token count while text changes using estimateContent", () => {
    const host = fixture.nativeElement as HTMLElement;
    const tokenText = (): string =>
      host.querySelector('[data-testid="prompt-studio-message-tokens-system"]')?.textContent?.trim() ?? "";
    expect(tokenText()).toBe(String(estimateContent("You are Ana.")));
    fixture.componentRef.setInput("texts", {
      v1: "A much longer composed text of the system message",
      v2: "Muted text",
    });
    fixture.detectChanges();
    expect(tokenText()).toBe(
      String(estimateContent("A much longer composed text of the system message"))
    );
  });
});

describe("DcfHarnessPromptStudioEditorComponent shortcuts", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioEditorComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioEditorComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioEditorComponent);
    fixture.componentRef.setInput("prompt", promptStudioPrompt());
    fixture.componentRef.setInput("texts", {
      "sys-v1": "You are helpful.",
      "user-v1": "Hello {{name}}",
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  it("[C24] shows the two save shortcuts below the messages", () => {
    const shortcuts = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="prompt-studio-shortcuts"]'
    );
    expect(shortcuts?.textContent).toContain("Ctrl or Cmd + Enter");
    expect(shortcuts?.textContent).toContain("Ctrl or Cmd + Shift + Enter");
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="prompt-studio-message-user"]'
      )
    ).not.toBeNull();
  });
});
