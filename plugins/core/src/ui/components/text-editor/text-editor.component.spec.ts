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

  it("starts a value from outside with no undo history and no cursor of the other text", async () => {
    mount("Text of A");
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    const { EditorView } = await import("@codemirror/view");
    const { undo } = await import("@codemirror/commands");
    const view = EditorView.findFromDOM(fixture.nativeElement.querySelector(".cm-editor") as HTMLElement)!;
    const emitted: string[] = [];
    fixture.componentInstance.valueChange.subscribe((text) => emitted.push(text));
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "Edited A" } });
    fixture.detectChanges();
    expect(emitted).toContain("Edited A");
    fixture.componentRef.setInput("value", "Text of B");
    fixture.detectChanges();
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("Text of B"));
    undo(view);
    expect(view.state.doc.toString()).toBe("Text of B");
    view.dispatch({ changes: { from: view.state.doc.length, to: view.state.doc.length, insert: "!" } });
    undo(view);
    expect(view.state.doc.toString()).toBe("Text of B");
  });

  it("R6 starts a new state on a new document even when its text equals the old one", async () => {
    mount("Same", { documentId: "agent-a", language: "plain", label: "" });
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    const { EditorView } = await import("@codemirror/view");
    const { undo } = await import("@codemirror/commands");
    const view = EditorView.findFromDOM(fixture.nativeElement.querySelector(".cm-editor") as HTMLElement)!;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "Edited in A" } });
    fixture.detectChanges();
    // The parent keeps the same bound text for B; only the document identity changes.
    fixture.componentRef.setInput("documentId", "agent-b");
    fixture.detectChanges();
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("Same"));
    undo(view);
    expect(view.state.doc.toString()).toBe("Same");
  });

  it("names the editable content by the path when no label is given", async () => {
    mount("hello", { label: "", language: "plain", path: "src/a.ts" });
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    const content = fixture.nativeElement.querySelector(".cm-content") as HTMLElement;
    expect(content.getAttribute("aria-label")).toBe("src/a.ts");
  });

  it("hands over its snapshot and scroll before the view is destroyed", async () => {
    mount("one");
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    const { EditorView } = await import("@codemirror/view");
    const view = EditorView.findFromDOM(fixture.nativeElement.querySelector(".cm-editor") as HTMLElement)!;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "typed" } });
    fixture.componentInstance.setScrollTop(42);
    fixture.destroy();
    expect(fixture.componentInstance.snapshot().doc).toBe("typed");
    expect(fixture.componentInstance.scrollTop()).toBe(42);
  });

  it("applies the value and read-only state that changed while CodeMirror was loading", async () => {
    mount("Text of A", { language: "plain", label: "" });
    // Still loading: the imports of CodeMirror are on their way.
    fixture.componentRef.setInput("value", "Text of B");
    fixture.componentRef.setInput("readOnly", true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    const { EditorView } = await import("@codemirror/view");
    const view = EditorView.findFromDOM(fixture.nativeElement.querySelector(".cm-editor") as HTMLElement)!;
    expect(view.state.doc.toString()).toBe("Text of B");
    expect(view.state.readOnly).toBe(true);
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

/** Extension that marks every match of `pattern` with the class its match picks. */
async function markMatches(
  pattern: RegExp,
  className: (match: RegExpExecArray) => string
): Promise<unknown> {
  const { StateField } = await import("@codemirror/state");
  const { Decoration, EditorView } = await import("@codemirror/view");
  const build = (text: string) => {
    const marks: ReturnType<typeof Decoration.mark>[] = [];
    const ranges: Array<{ from: number; to: number; value: ReturnType<typeof Decoration.mark> }> = [];
    for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g"))) {
      const from = match.index ?? 0;
      const to = from + match[0].length;
      if (to <= from) continue;
      const mark = Decoration.mark({ class: className(match as unknown as RegExpExecArray) });
      marks.push(mark);
      ranges.push({ from, to, value: mark });
    }
    void marks;
    return Decoration.set(ranges.map(({ from, to, value }) => value.range(from, to)), true);
  };
  return StateField.define({
    create: (state) => build(state.doc.toString()),
    update: (value, transaction) =>
      transaction.docChanged ? build(transaction.state.doc.toString()) : value,
    provide: (field) => EditorView.decorations.from(field),
  });
}

describe("DcfHarnessTextEditorComponent extensions", () => {
  it("[C13] applies the extensions input to the editor and leaves the editor unchanged without it", async () => {
    const probe = await markMatches(/\{\{[A-Za-z_][A-Za-z0-9_]*\}\}/, () => "probe-mark");
    mount("Hello {{name}}", { language: "plain", label: "", extensions: [probe] });
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelector(".cm-content .probe-mark")).not.toBeNull()
    );
    const marked = [...fixture.nativeElement.querySelectorAll(".cm-content .probe-mark")];
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toBe("{{name}}");
    fixture.destroy();

    mount("Hello {{name}}", { language: "plain", label: "" });
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    expect(fixture.nativeElement.querySelector(".cm-content .probe-mark")).toBeNull();
  });

  it("[C13] applies extensions that arrive after the editor mounted", async () => {
    mount("Hello {{name}}", { language: "plain", label: "" });
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    expect(fixture.nativeElement.querySelector(".cm-content .late-mark")).toBeNull();
    const probe = await markMatches(/\{\{[A-Za-z_][A-Za-z0-9_]*\}\}/, () => "late-mark");
    fixture.componentRef.setInput("extensions", [probe]);
    fixture.detectChanges();
    await vi.waitFor(
      () => expect(fixture.nativeElement.querySelector(".cm-content .late-mark")).not.toBeNull(),
      4000
    );
    expect(fixture.nativeElement.querySelector(".cm-content .late-mark")?.textContent).toBe(
      "{{name}}"
    );
  });

  it("[C30] renders the highlight decorations of the extensions with their distinguishable classes", async () => {
    const { EditorView } = await import("@codemirror/view");
    const probe = await markMatches(/\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/, (match) =>
      match[1] === "project" ? "var-project" : "var-prompt"
    );
    mount("{{prompt}} and {{project}} and {{project}}", {
      language: "plain",
      label: "",
      extensions: [probe],
    });
    await vi.waitFor(() => expect(fixture.componentInstance.hasEditor()).toBe(true));
    const view = EditorView.findFromDOM(
      fixture.nativeElement.querySelector(".cm-editor") as HTMLElement
    )!;
    expect(view.state.doc.toString()).toBe("{{prompt}} and {{project}} and {{project}}");
    await vi.waitFor(() => expect(fixture.nativeElement.querySelector(".var-project")).not.toBeNull());
    const prompt = fixture.nativeElement.querySelector(".cm-content .var-prompt") as HTMLElement;
    const projects = [...fixture.nativeElement.querySelectorAll(".cm-content .var-project")];
    expect(prompt.textContent).toBe("{{prompt}}");
    expect(projects.map((node: HTMLElement) => node.textContent)).toEqual([
      "{{project}}",
      "{{project}}",
    ]);
    expect(prompt.classList.contains("var-project")).toBe(false);
    expect(projects[0].classList.contains("var-prompt")).toBe(false);
  });
});
