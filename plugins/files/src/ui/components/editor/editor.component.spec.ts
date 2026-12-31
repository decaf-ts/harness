import { ElementRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceFilesRequestError } from "../../../shared/workspace-files";
import { readDraft, writeDraft } from "../../helpers/draft-backup";
import { fileBuffer, isFileUnsaved, moveFileText } from "../../helpers/buffers";
import { WORKSPACE_FILES_CHAT } from "../../transport/chat";
import { WORKSPACE_FILES_EXTRAS } from "../../transport/extras.transport";
import { WORKSPACE_FILES_TRANSPORT } from "../../transport/workspace.transport";
import { DcfHarnessFileEditorComponent } from "./editor.component";

interface Internals {
  ask(message: string, title: string): Promise<boolean>;
  editor: { setText(text: string): void } | null;
}

const transport = {
  save: vi.fn(async (_w: string, path: string) => ({ path, version: "v2", size: 1 })),
  content: vi.fn(async () => ({ version: "v9" })),
  create: vi.fn(async (_w: string, path: string, kind: string) => ({ path, kind })),
  settings: vi.fn(async () => ({ askUnsaved: false })),
};

const chat = { addReference: vi.fn(), addQuote: vi.fn() };

async function mount(
  answer: boolean,
  inputs: Record<string, unknown> = {},
  extras: unknown = { list: vi.fn(async () => []), file: vi.fn(), events: vi.fn() }
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessFileEditorComponent],
    providers: [
      provideTranslateService(),
      { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
      { provide: WORKSPACE_FILES_CHAT, useValue: chat },
      {
        provide: WORKSPACE_FILES_EXTRAS,
        useValue: extras,
      },
      {
        provide: NgxMediaService,
        useValue: {
          isDarkModeSignal: signal(false),
          toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
            host.nativeElement.classList.toggle(name, enabled),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessFileEditorComponent);
  fixture.componentRef.setInput("workspaceId", "w1");
  fixture.componentRef.setInput("path", "a.ts");
  fixture.componentRef.setInput("root", "/r");
  fixture.componentRef.setInput("file", { content: "one", version: "v1", writable: true });
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const component = fixture.componentInstance;
  const internals = component as unknown as Internals;
  const ask = vi.spyOn(internals, "ask").mockResolvedValue(answer);
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(internals.editor).not.toBeNull();
  });
  return { fixture, component, ask, type: (text: string) => internals.editor!.setText(text) };
}

// jsdom has no layout; CodeMirror measures text ranges.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

describe("DcfHarnessFileEditorComponent", () => {
  // The unsaved texts live in the module, which every spec of the worker shares: the last test cleans up too.
  const forget = () => {
    TestBed.resetTestingModule();
    for (const path of ["a.csv", "a.md", "a.ts", "b.ts", "c.txt", "d", "e"]) moveFileText(`/r::${path}`, null);
    localStorage.clear();
  };
  afterEach(forget);

  beforeEach(() => {
    forget();
    transport.save.mockClear();
    transport.settings.mockResolvedValue({ askUnsaved: false });
  });

  it("shows the CSV table preview, or the reason and a download when its code does not come", async () => {
    const sheets = {
      list: vi.fn(async () => [{ id: "sheets", state: "installed" }]),
      file: vi.fn(
        (_id: string, _name: string, signal: AbortSignal) =>
          new Promise<Blob>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)))
      ),
      events: vi.fn(),
    };
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 20);
      return controller.signal;
    });
    const { fixture } = await mount(true, { path: "a.csv" }, sheets);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector("iframe")).toBeNull();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector('[data-testid="workspace-files-sheets-download"]')).not.toBeNull();
    });
    expect(element.querySelector('[data-testid="workspace-files-sheets-error"]')?.textContent).toContain(
      "harness.files.document.failed"
    );
    expect(timeout).toHaveBeenCalledWith(30000);
    timeout.mockRestore();
    fixture.destroy();
  });

  it("C63 the editor saves with its version and shows its state", async () => {
    const { fixture, component, type } = await mount(true);
    expect(component.dirty()).toBe(false);
    type("two");
    expect(component.dirty()).toBe(true);
    await component.save();
    expect(transport.save).toHaveBeenCalledWith("w1", "a.ts", "two", "v1");
    expect(component.dirty()).toBe(false);
    transport.save.mockRejectedValueOnce(new Error("disk full"));
    type("three");
    await component.save();
    expect(component.dirty()).toBe(true);
    fixture.destroy();
  });

  it("C64 a conflict asks before anything is overwritten", async () => {
    const { component, ask, fixture, type } = await mount(false);
    type("two");
    transport.save.mockRejectedValueOnce(new WorkspaceFilesRequestError("changed", 409));
    await component.save();
    expect(transport.save).toHaveBeenCalledTimes(1);
    ask.mockResolvedValue(true);
    transport.save.mockRejectedValueOnce(new WorkspaceFilesRequestError("changed", 409));
    await component.save();
    expect(transport.save).toHaveBeenLastCalledWith("w1", "a.ts", "two", "v9");
    fixture.destroy();
  });

  it("C76 a selection becomes a quote chip and lines are revealed", async () => {
    const { component, fixture } = await mount(true);
    const internals = component as unknown as {
      editor: { reveal(start: number, end: number): void };
      selection: { set(value: unknown): void };
    };
    const reveal = vi.spyOn(internals.editor, "reveal");
    fixture.componentRef.setInput("reveal", { start: 1, end: 1 });
    fixture.detectChanges();
    expect(reveal).toHaveBeenCalledWith(1, 1);
    internals.selection.set({ text: "one", lines: { start: 1, end: 1 }, left: 0, top: 0 });
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="workspace-files-quote"] button')!
      .click();
    expect(chat.addQuote).toHaveBeenCalledWith({
      kind: "quote",
      path: "a.ts",
      lines: { start: 1, end: 1 },
      text: "```a.ts:1\none\n```",
    });
    fixture.destroy();
  });

  it("C63 a CRLF file is clean when opened and after undoing", async () => {
    const { component, fixture, type } = await mount(true);
    fixture.componentRef.setInput("file", { content: "a\r\nb", version: "v1", writable: true });
    const other = TestBed.createComponent(DcfHarnessFileEditorComponent);
    other.componentRef.setInput("workspaceId", "w1");
    other.componentRef.setInput("path", "c.txt");
    other.componentRef.setInput("file", { content: "a\r\nb", version: "v1", writable: true });
    other.detectChanges();
    const internals = other.componentInstance as unknown as { editor: { setText(text: string): void } | null };
    await vi.waitFor(() => expect(internals.editor).not.toBeNull());
    internals.editor!.setText("a\nbx");
    internals.editor!.setText("a\nb");
    expect(other.componentInstance.dirty()).toBe(false);
    other.destroy();
    void component;
    void type;
    fixture.destroy();
  });

  it("C69 the preview keeps its scroll between Preview and Edit", async () => {
    const { fixture } = await mount(true, {
      path: "a.md",
      file: { content: "# One\n\ntext", version: "v1", writable: true },
    });
    const surface = (): HTMLElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="harness-file-preview-surface"]'
      );
    await vi.waitFor(() => expect(surface()).not.toBeNull());
    surface()!.scrollTop = 120;
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="workspace-files-mode-edit"] button')!
      .click();
    fixture.detectChanges();
    expect(surface()).toBeNull();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="workspace-files-mode-preview"] button')!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(surface()?.scrollTop).toBe(120);
    });
    fixture.destroy();
  });

  it("keeps unsaved text when the editor goes away, and asks nothing with the setting off", async () => {
    const first = await mount(true);
    first.type("mine");
    expect(await first.component.confirmDiscard()).toBe(true);
    expect(first.ask).not.toHaveBeenCalled();
    first.fixture.destroy();
    expect(isFileUnsaved("/r::a.ts")).toBe(true);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    // The file changed on disk meanwhile: the text of the person stays, the save says so.
    const again = await mount(false, { file: { content: "theirs", version: "v3", writable: true } });
    expect(again.component.text()).toBe("mine");
    expect(again.component.dirty()).toBe(true);
    transport.save.mockRejectedValueOnce(new WorkspaceFilesRequestError("changed", 409));
    await again.component.save();
    expect(transport.save).toHaveBeenLastCalledWith("w1", "a.ts", "mine", "v1");
    expect(again.ask).toHaveBeenCalled();
    again.fixture.destroy();
  });

  it("asks before discarding with the setting on", async () => {
    transport.settings.mockResolvedValue({ askUnsaved: true });
    const { component, ask, fixture, type } = await mount(false);
    type("mine");
    expect(await component.confirmDiscard()).toBe(false);
    expect(component.dirty()).toBe(true);
    ask.mockResolvedValue(true);
    expect(await component.confirmDiscard()).toBe(true);
    expect(component.dirty()).toBe(false);
    expect(isFileUnsaved("/r::a.ts")).toBe(false);
    fixture.destroy();
  });

  it("saves a restored draft against the version it was typed over, so a change on disk is asked", async () => {
    writeDraft("/r::a.ts", "drafted", "v0");
    const { component, fixture } = await mount(false);
    await vi.waitFor(() => expect(component.text()).toBe("drafted"));
    transport.save.mockRejectedValueOnce(new WorkspaceFilesRequestError("changed", 409));
    await component.save();
    expect(transport.save).toHaveBeenLastCalledWith("w1", "a.ts", "drafted", "v0");
    fixture.destroy();
  });

  it("goes back to the saved text when the person discards", async () => {
    transport.settings.mockResolvedValue({ askUnsaved: true });
    const { component, fixture, type } = await mount(true);
    type("mine");
    expect(await component.confirmDiscard()).toBe(true);
    expect(component.text()).toBe("one");
    fixture.destroy();
    expect(readDraft("/r::a.ts")).toBeNull();
  });

  it("moves or drops the text of a file whose tab is closed", async () => {
    const first = await mount(true, { path: "d/a.ts" });
    first.type("mine");
    first.fixture.destroy();
    moveFileText("/r::d", "/r::e");
    expect(isFileUnsaved("/r::d/a.ts")).toBe(false);
    expect(isFileUnsaved("/r::e/a.ts")).toBe(true);
    expect(readDraft("/r::d/a.ts")).toBeNull();
    expect(readDraft("/r::e/a.ts")?.text).toBe("mine");
    moveFileText("/r::e/a.ts", null);
    expect(isFileUnsaved("/r::e/a.ts")).toBe(false);
    expect(readDraft("/r::e/a.ts")).toBeNull();
  });

  it("does not put the old text of a late save over newer typing", async () => {
    let answer!: () => void;
    transport.save.mockImplementationOnce(
      (_w: string, path: string) => new Promise((resolve) => (answer = () => resolve({ path, version: "v2", size: 1 })))
    );
    const first = await mount(true);
    first.type("one A");
    const saving = first.component.save();
    first.fixture.destroy();
    const second = await mount(true);
    second.type("one A B");
    answer();
    await saving;
    expect(fileBuffer("/r::a.ts")).toMatchObject({ text: "one A B", saved: "one A", version: "v2" });
    second.fixture.destroy();
    const third = await mount(true);
    expect(third.component.text()).toBe("one A B");
    expect(third.component.dirty()).toBe(true);
    third.fixture.destroy();
  });

  it("always asks before a reload drops unsaved text, also with the setting off", async () => {
    const { component, ask, fixture, type } = await mount(false);
    expect(await component.confirmReload()).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    type("mine");
    expect(await component.confirmReload()).toBe(false);
    expect(component.text()).toBe("mine");
    ask.mockResolvedValue(true);
    expect(await component.confirmReload()).toBe(true);
    expect(component.text()).toBe("one");
    expect(isFileUnsaved("/r::a.ts")).toBe(false);
    fixture.destroy();
  });

  it("creates a deleted file again on save, with its folder", async () => {
    const { component, fixture, type } = await mount(true, { path: "d/a.ts" });
    type("back");
    transport.save.mockRejectedValueOnce(new WorkspaceFilesRequestError("gone", 404));
    await component.save();
    expect(transport.create.mock.calls.map(([, path, kind]) => [path, kind])).toEqual([
      ["d", "directory"],
      ["d/a.ts", "file"],
    ]);
    expect(transport.save).toHaveBeenLastCalledWith("w1", "d/a.ts", "back", "v9");
    expect(component.dirty()).toBe(false);
    fixture.destroy();
  });

  it("C65 unsaved text is asked for or kept as a draft", async () => {
    transport.settings.mockResolvedValue({ askUnsaved: true });
    writeDraft("/r::a.ts", "drafted", "v0");
    const { component, ask, fixture } = await mount(true);
    await vi.waitFor(() => expect(component.text()).toBe("drafted"));
    expect(ask).toHaveBeenCalledWith(
      "harness.workspaces.files.editor.restoreChangedMessage",
      "harness.workspaces.files.editor.restoreTitle"
    );
    fixture.destroy();
    expect(readDraft("/r::a.ts")?.text).toBe("drafted");
  });

  it("never loses a text the draft cannot hold without a question", async () => {
    const { fixture, type } = await mount(true);
    type("x".repeat(200_001));
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    fixture.destroy();
  });

  it("moves the draft with a rename of the open file", async () => {
    const { fixture, type } = await mount(true);
    type("unsaved");
    fixture.componentRef.setInput("path", "b.ts");
    fixture.detectChanges();
    TestBed.tick();
    expect(readDraft("/r::b.ts")?.text).toBe("unsaved");
    expect(readDraft("/r::a.ts")).toBeNull();
    fixture.destroy();
  });


  it("B1 keeps the height and scroll of a long file, and the height of a preview", async () => {
    const { fixture } = await mount(true, { file: { content: "line\n".repeat(300), version: "v1", writable: true } });
    const root = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="workspace-files-editor"]')!;
    expect(root.className).toContain("flex-col");
    expect(root.className).toContain("flex-1");
    const frame = root.querySelector('[class*="flex-col"]');
    expect(frame).not.toBeNull();
    const theme = (fixture.componentInstance as unknown as { theme: { textEditor: { root: string; frame: string } } }).theme;
    expect(theme.textEditor.root).toContain("flex");
    expect(theme.textEditor.root).toContain("flex-col");
    expect(theme.textEditor.frame).toContain("flex-col");
    // S9: the message line shares the bar row and wraps under the buttons.
    expect((fixture.componentInstance as unknown as { theme: { bar: string } }).theme.bar).toContain("flex-wrap");
    fixture.destroy();
  });

  it("B2 hands over undo history, cursor and scroll before the editor closes", async () => {
    const first = await mount(true);
    first.type("mine");
    const scroller = (first.fixture.nativeElement as HTMLElement).querySelector(".cm-scroller") as HTMLElement;
    scroller.scrollTop = 42;
    first.fixture.destroy();
    const kept = fileBuffer("/r::a.ts");
    expect(kept?.state?.doc).toBe("mine");
    expect((kept?.state as { selection?: unknown } | undefined)?.selection).toBeDefined();
    const again = await mount(true);
    await vi.waitFor(() => {
      first.fixture.detectChanges();
      const box = (again.fixture.nativeElement as HTMLElement).querySelector(".cm-scroller") as HTMLElement;
      expect(box.scrollTop).toBe(42);
    });
    again.fixture.destroy();
  });

  it("B3 does not put an older draft over newer text kept in memory", async () => {
    const first = await mount(true);
    first.type("newer in memory");
    first.fixture.destroy();
    // A draft from an earlier session sits in browser storage with the same key.
    writeDraft("/r::a.ts", "older draft", "v0");
    transport.settings.mockResolvedValue({ askUnsaved: true });
    const again = await mount(true);
    await vi.waitFor(() => expect(again.component.text()).toBe("newer in memory"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    again.fixture.detectChanges();
    expect(again.component.text()).toBe("newer in memory");
    expect(again.ask).not.toHaveBeenCalled();
    again.fixture.destroy();
  });

  it("hides the save button with hideSave while Ctrl+S still saves", async () => {
    const { fixture, type } = await mount(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="workspace-files-save"]')).not.toBeNull();
    fixture.componentRef.setInput("hideSave", true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="workspace-files-save"]')).toBeNull();
    type("two");
    const root = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="workspace-files-editor"]')!;
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(transport.save).toHaveBeenCalledWith("w1", "a.ts", "two", "v1"));
    fixture.destroy();
  });

  it("B4 draws line numbers", async () => {
    const { fixture } = await mount(true);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector(".cm-lineNumbers")).not.toBeNull();
    expect(element.querySelector(".cm-gutters")).not.toBeNull();
    fixture.destroy();
  });

  it("B5 names the editable content by the file path", async () => {
    const { fixture } = await mount(true);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector(".cm-content")!.getAttribute("aria-label")).toBe("a.ts");
    fixture.destroy();
  });

  it("S2 does not jump to Preview when the extras answer after typing", async () => {
    let answer!: (list: unknown[]) => void;
    const extras = {
      list: vi.fn(() => new Promise<unknown[]>((resolve) => (answer = resolve))),
      file: vi.fn(),
      events: vi.fn(),
    };
    const { fixture, component, type } = await mount(true, { path: "a.csv" }, extras);
    expect(component["previewing"]()).toBe(false);
    type("a,b\n1,2");
    answer([{ id: "sheets", state: "installed" }]);
    await vi.waitFor(() => expect(extras.list).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();
    expect(component["previewing"]()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="workspace-files-editor-editor"]')).not.toBeNull();
    fixture.destroy();
  });

});
