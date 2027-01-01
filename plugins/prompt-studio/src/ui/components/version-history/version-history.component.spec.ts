/**
 * @module harness-prompt-studio/ui/components/version-history/spec
 * @summary Version history dialog: every version newest first, head marked current, copy
 * control and text difference to the previous version through the library diff.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { fakePromptStudioTransport } from "../../testing/fake-transport";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessPromptStudioVersionHistoryComponent } from "./version-history.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioVersionHistoryComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioVersionHistoryComponent>;
  let writeText: ReturnType<typeof vi.fn>;
  let transport: ReturnType<typeof fakePromptStudioTransport>;

  beforeEach(() => {
    document.body.replaceChildren();
    writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    transport = fakePromptStudioTransport({
      variantVersions: {
        v1: [
          { id: "ver1", number: 1, body: "first text", usedAt: 10 },
          { id: "ver3", number: 3, body: "third text" },
          { id: "ver2", number: 2, body: "second text", usedAt: 20 },
        ],
      },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioVersionHistoryComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioVersionHistoryComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("variantId", "v1");
    fixture.componentRef.setInput("variantName", "Formal");
    fixture.componentRef.setInput("open", true);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const dialog = (): HTMLElement =>
    document.body.querySelector<HTMLElement>('[data-testid="prompt-studio-version-history"]')!;

  it("[C17] shows every version newest first, marks the head current, copies text and diffs against the previous", async () => {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(dialog()?.querySelector('[data-testid="prompt-studio-version-3"]')).not.toBeNull();
    });
    const numbers = [...dialog().querySelectorAll<HTMLElement>('[data-testid^="prompt-studio-version-"]')]
      .map((element) => element.dataset["testid"] ?? "")
      .filter((id) => /^prompt-studio-version-\d+$/.test(id));
    expect(numbers).toEqual([
      "prompt-studio-version-3",
      "prompt-studio-version-2",
      "prompt-studio-version-1",
    ]);
    expect(dialog().querySelector('[data-testid="prompt-studio-version-current-3"]')).not.toBeNull();
    expect(dialog().querySelector('[data-testid="prompt-studio-version-current-2"]')).toBeNull();
    expect(dialog().querySelector('[data-testid="prompt-studio-version-current-1"]')).toBeNull();

    expect(dialog().querySelector('[data-testid="prompt-studio-version-diff-1"]')).toBeNull();
    const diffTwo = dialog().querySelector('[data-testid="prompt-studio-version-diff-2"]')!;
    const diffThree = dialog().querySelector('[data-testid="prompt-studio-version-diff-3"]')!;
    expect(diffTwo.querySelector("ngx-decaf-harness-git-artifact-diff")).not.toBeNull();
    expect(diffThree.querySelector("ngx-decaf-harness-git-artifact-diff")).not.toBeNull();
    const diffInput = (testid: string): { previous: string; current: string } => {
      const debug = fixture.debugElement.query(By.css(`[data-testid="${testid}"] ngx-decaf-harness-git-artifact-diff`));
      const instance = debug.componentInstance as {
        previous: () => string;
        current: () => string;
      };
      return { previous: instance.previous(), current: instance.current() };
    };
    expect(diffInput("prompt-studio-version-diff-2")).toEqual({
      previous: "first text",
      current: "second text",
    });
    expect(diffInput("prompt-studio-version-diff-3")).toEqual({
      previous: "second text",
      current: "third text",
    });

    dialog()
      .querySelector<HTMLElement>('[data-testid="prompt-studio-version-copy-2"] button, [data-testid="prompt-studio-version-copy-2"]')!
      .click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("second text"));
  });
});
