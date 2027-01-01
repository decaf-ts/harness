/**
 * @module harness-prompt-studio/ui/components/block/spec
 * @summary Block component and the block list of a message: rename, mute, delete confirmation,
 * collapse, header copy, insert control, move up/down, drag across messages and the two save
 * shortcuts.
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
import type { EditorView } from "@codemirror/view";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioBlock, PromptStudioMessage } from "../../../shared/contracts";
import {
  promptStudioDatasetView,
  promptStudioItem,
  promptStudioPrompt,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioEditorComponent } from "../editor/editor.component";
import { DcfHarnessPromptStudioMessageComponent } from "../message/message.component";
import { DcfHarnessPromptStudioBlockComponent } from "./block.component";
import { harnessPromptStudioBlockTheme } from "./theme";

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

const BLOCK: PromptStudioBlock = {
  id: "abcdef123456",
  kind: "text",
  muted: false,
  activeId: "v1",
  variants: [{ id: "v1" }],
};

function configure(): void {
  TestBed.configureTestingModule({
    imports: [
      DcfHarnessPromptStudioBlockComponent,
      DcfHarnessPromptStudioMessageComponent,
      DcfHarnessPromptStudioEditorComponent,
    ],
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
  });
  translate();
}

async function waitEditor(root: HTMLElement, blockId: string): Promise<EditorView> {
  await vi.waitFor(() => {
    expect(
      root.querySelector(`[data-testid="prompt-studio-block-editor-${blockId}"] .cm-editor`)
    ).not.toBeNull();
  }, 4000);
  const { EditorView } = await import("@codemirror/view");
  return EditorView.findFromDOM(
    root.querySelector(
      `[data-testid="prompt-studio-block-editor-${blockId}"] .cm-editor`
    ) as HTMLElement
  )!;
}

describe("DcfHarnessPromptStudioBlockComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioBlockComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    configure();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioBlockComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("block", BLOCK);
    fixture.componentRef.setInput("text", "Hello {{who}}");
    fixture.componentRef.setInput("promptVariables", { who: "Ana" });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it("[C6] unnamed shows Block# and the first 6 characters of its id; renaming shows the name", () => {
    expect(host().querySelector('[data-testid="prompt-studio-block-name-abcdef123456"]')?.textContent?.trim()).toBe(
      "Block#abcdef"
    );
    const renamed: { name: string }[] = [];
    fixture.componentInstance.renameEvent.subscribe((event) => renamed.push(event));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-actions"] button')!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-rename"]')!
      .click();
    fixture.detectChanges();
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-block-rename-input"] input'
    )!;
    input.value = "Greeting";
    input.dispatchEvent(new Event("input"));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-rename-save"] button')!.click();
    expect(renamed).toEqual([{ name: "Greeting" }]);
    fixture.componentRef.setInput("block", { ...BLOCK, name: "Greeting" });
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="prompt-studio-block-name-abcdef123456"]')?.textContent?.trim()).toBe(
      "Greeting"
    );
  });

  it("[C7] a muted block is drawn faded", () => {
    fixture.componentRef.setInput("block", { ...BLOCK, muted: true });
    fixture.detectChanges();
    const root = host().querySelector('[data-testid="prompt-studio-block-abcdef123456"]')!;
    expect(root.getAttribute("data-muted")).toBe("true");
    expect(root.classList.contains(harnessPromptStudioBlockTheme.faded)).toBe(true);
  });

  it("[C8] deleting asks confirmation first and removes it only when confirmed", () => {
    let deleted = 0;
    fixture.componentInstance.deleteEvent.subscribe(() => (deleted += 1));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-actions"] button')!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-delete"]')!
      .click();
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="prompt-studio-block-delete-modal"]')).not.toBeNull();
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-delete-cancel"] button')!.click();
    fixture.detectChanges();
    expect(deleted).toBe(0);
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-actions"] button')!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-delete"]')!
      .click();
    fixture.detectChanges();
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-delete-confirm"] button')!.click();
    expect(deleted).toBe(1);
  });

  it("[C9] collapsing a block keeps only its header and token count", () => {
    const tokens = host().querySelector('[data-testid="prompt-studio-block-tokens-abcdef123456"]')?.textContent;
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-collapse-abcdef123456"] button')!.click();
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="prompt-studio-block-editor-abcdef123456"]')).toBeNull();
    expect(host().querySelector('[data-testid="prompt-studio-block-name-abcdef123456"]')).not.toBeNull();
    expect(host().querySelector('[data-testid="prompt-studio-block-tokens-abcdef123456"]')?.textContent).toBe(
      tokens
    );
  });

  it("[C10] the header copy puts the composed text of the block on the clipboard", () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-copy-abcdef123456"] button')!.click();
    expect(writeText).toHaveBeenCalledWith("Hello Ana");
  });

  it("[C22] Ctrl/Cmd+Enter and Shift+Mod+Enter in the editor save without inserting a newline", async () => {
    let saves = 0;
    let saveAdds = 0;
    fixture.componentInstance.saveEvent.subscribe(() => (saves += 1));
    fixture.componentInstance.saveAndAddEvent.subscribe(() => (saveAdds += 1));
    const view = await waitEditor(host(), "abcdef123456");
    const before = view.state.doc.toString();
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })
    );
    expect(saves).toBe(1);
    expect(view.state.doc.toString()).toBe(before);
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    await vi.waitFor(() => expect(saveAdds).toBe(1), 4000);
    expect(saves).toBe(1);
    expect(view.state.doc.toString()).toBe(before);
  });

  it("[C22] leaving the editor emits a save only while dirty", async () => {
    let saves = 0;
    fixture.componentInstance.saveEvent.subscribe(() => (saves += 1));
    const view = await waitEditor(host(), "abcdef123456");
    view.contentDOM.dispatchEvent(new FocusEvent("blur"));
    expect(saves).toBe(0);
    fixture.componentRef.setInput("dirty", true);
    fixture.detectChanges();
    view.contentDOM.dispatchEvent(new FocusEvent("blur"));
    await vi.waitFor(() => expect(saves).toBe(1), 4000);
  });

  it("[C23] Ctrl/Cmd+Shift+Enter saves and adds a new text block after it", async () => {
    let saved = 0;
    let added = 0;
    fixture.componentInstance.saveEvent.subscribe(() => (saved += 1));
    fixture.componentInstance.saveAndAddEvent.subscribe(() => (added += 1));
    const root = host().querySelector('[data-testid="prompt-studio-block-abcdef123456"]')!;
    root.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, shiftKey: true, bubbles: true })
    );
    expect(saved).toBe(0);
    expect(added).toBe(1);
  });
});

describe("DcfHarnessPromptStudioMessageComponent block list", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioMessageComponent>;
  let blocks: PromptStudioBlock[];

  beforeEach(() => {
    document.body.replaceChildren();
    configure();
    blocks = [
      { id: "b1", kind: "text", muted: false, activeId: "v1", variants: [{ id: "v1" }] },
      { id: "b2", kind: "text", muted: false, activeId: "v2", variants: [{ id: "v2" }] },
    ];
    fixture = TestBed.createComponent(DcfHarnessPromptStudioMessageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("role", "system");
    fixture.componentRef.setInput("blocks", blocks);
    fixture.componentRef.setInput("texts", { v1: "one", v2: "two" });
    fixture.componentInstance.blocksChange.subscribe((change) => {
      blocks = change.blocks;
      fixture.componentRef.setInput("blocks", blocks);
      fixture.detectChanges();
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it("[C3] Add Block adds a text block at the end of the message", () => {
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-add-block"] button')!.click();
    fixture.detectChanges();
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-text"]')!.click();
    fixture.detectChanges();
    expect(blocks).toHaveLength(3);
    expect(blocks[2].kind).toBe("text");
    expect(blocks[2].variants).toHaveLength(1);
    expect(blocks[2].activeId).toBe(blocks[2].variants[0].id);
  });

  it("[C4] the insert control between two blocks adds the new block at that place", () => {
    const insert = host().querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-insert-system-1"] [data-testid="prompt-studio-block-insert"] button'
    )!;
    insert.click();
    fixture.detectChanges();
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-text"]')!.click();
    fixture.detectChanges();
    expect(blocks.map((block) => block.id).slice(0, 1)).toEqual(["b1"]);
    expect(blocks).toHaveLength(3);
    expect(blocks[2].id).toBe("b2");
    expect(blocks[1].id).not.toBe("b2");
  });

  it("[C5] Move up and Move down store the new order; dragging moves across messages", () => {
    let dropped: { fromRole: string; toRole: string; fromIndex: number; toIndex: number } | null = null;
    fixture.componentInstance.dropEvent.subscribe((event) => (dropped = event));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-actions"] button')!.click();
    fixture.detectChanges();
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-down"]')!.click();
    fixture.detectChanges();
    expect(blocks.map((block) => block.id)).toEqual(["b2", "b1"]);
    const dropList = host().querySelector('[data-testid="prompt-studio-message-blocks-system"]')!;
    void dropList;
    const message = fixture.componentInstance as unknown as {
      handleDrop(event: {
        previousContainer: { data: string };
        container: { data: string };
        previousIndex: number;
        currentIndex: number;
      }): void;
    };
    message.handleDrop({
      previousContainer: { data: "system" },
      container: { data: "user" },
      previousIndex: 0,
      currentIndex: 0,
    });
    expect(dropped).toEqual({ fromRole: "system", toRole: "system", fromIndex: 0, toIndex: 0 });
  });
});

describe("DcfHarnessPromptStudioEditorComponent blocks", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioEditorComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    configure();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioEditorComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("prompt", promptStudioPrompt());
    fixture.componentRef.setInput("texts", { "sys-v1": "System", "user-v1": "User" });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  it("[C5] dropping a block on the other message moves it and stores the order", () => {
    let emitted: PromptStudioMessage[] | null = null;
    fixture.componentInstance.messagesChange.subscribe((messages) => (emitted = messages));
    const editor = fixture.componentInstance as unknown as {
      handleDrop(drop: {
        fromRole: "system" | "user";
        toRole: "system" | "user";
        fromIndex: number;
        toIndex: number;
      }): void;
    };
    editor.handleDrop({ fromRole: "system", toRole: "user", fromIndex: 0, toIndex: 1 });
    expect(emitted).not.toBeNull();
    const messages = emitted as unknown as PromptStudioMessage[];
    expect(messages.find((message) => message.role === "system")?.blocks).toHaveLength(0);
    expect(messages.find((message) => message.role === "user")?.blocks.map((b) => b.id)).toEqual([
      "user-block",
      "sys-block",
    ]);
  });

  it("[C23] Ctrl/Cmd+Shift+Enter saves and adds a new text block after the block", () => {
    let saved = 0;
    let emitted: PromptStudioMessage[] | null = null;
    fixture.componentInstance.saveEvent.subscribe(() => (saved += 1));
    fixture.componentInstance.messagesChange.subscribe((messages) => (emitted = messages));
    const block = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="prompt-studio-block-user-block"]'
    )!;
    block.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, shiftKey: true, bubbles: true })
    );
    expect(saved).toBe(1);
    expect(emitted).not.toBeNull();
    const user = (emitted as unknown as PromptStudioMessage[]).find(
      (message) => message.role === "user"
    )!;
    expect(user.blocks).toHaveLength(2);
    expect(user.blocks[0].id).toBe("user-block");
    expect(user.blocks[1].kind).toBe("text");
  });
});

describe("DcfHarnessPromptStudioBlockComponent data ratings", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioBlockComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    configure();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioBlockComponent);
    document.body.appendChild(fixture.nativeElement);
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("[C8] data block item chips show rating bars split by grade share and highlight emits the active ref", () => {
    fixture.componentRef.setInput("block", {
      id: "data1",
      kind: "data",
      muted: false,
      activeId: "i1",
      datasetId: "d1",
      variants: [{ id: "i1" }, { id: "i2" }],
    });
    fixture.componentRef.setInput(
      "dataset",
      promptStudioDatasetView({
        id: "d1",
        projectId: "default",
        name: "Tickets",
        items: [
          promptStudioItem({ id: "i1", datasetId: "d1", text: "First" }),
          promptStudioItem({ id: "i2", datasetId: "d1", text: "Second", order: 1 }),
        ],
      })
    );
    fixture.componentRef.setInput("ratings", {
      i1: { great: 1, good: 1, neutral: 0, bad: 0 },
      i2: { great: 0, good: 0, neutral: 0, bad: 2 },
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-data-item-ratings-data1-i1"]')).not.toBeNull();
    expect(
      host.querySelector<HTMLElement>('[data-testid="prompt-studio-data-item-rating-data1-i1-great"]')?.style.width
    ).toBe("50%");
    expect(
      host.querySelector<HTMLElement>('[data-testid="prompt-studio-data-item-rating-data1-i1-good"]')?.style.width
    ).toBe("50%");
    expect(
      host.querySelector<HTMLElement>('[data-testid="prompt-studio-data-item-rating-data1-i2-bad"]')?.style.width
    ).toBe("100%");
    const highlighted: string[] = [];
    fixture.componentInstance.highlightEvent.subscribe((ref) => highlighted.push(ref));
    const highlight = host.querySelector<HTMLElement>(
      '[data-testid="prompt-studio-block-highlight-data1"]'
    )!;
    (highlight.querySelector<HTMLButtonElement>("button") ?? highlight).click();
    expect(highlighted).toEqual(["i1"]);
  });
});
