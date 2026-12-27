/**
 * @module harness-core/ui/components/text-editor/spec
 * @summary The shared text editor: a form field with label, error and help; the Edit/Preview switch
 * names the editable content and keeps the typed text.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it } from "vitest";
import { DcfHarnessTextEditorComponent } from "./text-editor.component";

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

let fixture: ComponentFixture<DcfHarnessTextEditorComponent>;

function mount(value = "", more: Record<string, unknown> = {}): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessTextEditorComponent],
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
  });
  TestBed.inject(TranslateService).setTranslation("en", {
    harness: { textEditor: { edit: "Edit", preview: "Preview" } },
  });
  fixture = TestBed.createComponent(DcfHarnessTextEditorComponent);
  for (const [name, input] of Object.entries({ value, label: "Instructions", language: "markdown", ...more })) {
    fixture.componentRef.setInput(name, input);
  }
  fixture.detectChanges();
}

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessTextEditorComponent", () => {
  it("ties the label to the editable content and marks an error", async () => {
    mount("hello", { error: "too long", help: "in Markdown" });
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    fixture.componentRef.setInput("error", "too long");
    fixture.detectChanges();
    const content = fixture.nativeElement.querySelector('[contenteditable="true"]') as HTMLElement;
    expect(content.getAttribute("aria-invalid")).toBe("true");
    expect(content.getAttribute("aria-describedby")).toContain("error");
    const label = fixture.nativeElement.querySelector("label") as HTMLLabelElement;
    expect(label.getAttribute("for")).toBe(content.id);
  });

  it("switches to the Markdown preview and back, keeping the text", async () => {
    mount("# Title");
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    const edit = fixture.nativeElement.querySelector('[data-testid="text-editor-mode-edit"] button') as HTMLButtonElement;
    const preview = fixture.nativeElement.querySelector('[data-testid="text-editor-mode-preview"] button') as HTMLButtonElement;
    preview.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="text-editor-preview"]')).not.toBeNull();
    expect(fixture.componentInstance.value()).toBe("# Title");
    edit.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="text-editor-preview"]')).toBeNull();
  });
});
