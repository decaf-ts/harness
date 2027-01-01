/**
 * @module harness-prompt-studio/ui/components/dataset/spec
 * @summary Dataset page of Prompt Studio: statistics, item controls, affixes with preview, using
 * prompts, menu actions, rename and delete confirmations.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { EditorView } from "@codemirror/view";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { promptStudioTokenCount } from "../../../shared/tokens";
import type { PromptStudioDatasetView } from "../../../shared/contracts";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import type { FakePromptStudioTransport } from "../../testing/fake-transport";
import {
  fakePromptStudioTransport,
  promptStudioDatasetView,
  promptStudioItem,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioDatasetComponent } from "./dataset.component";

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

const ITEMS = [
  promptStudioItem({ id: "i3", datasetId: "d1", order: 2, text: "cd", version: 1 }),
  promptStudioItem({ id: "i2", datasetId: "d1", order: 1, text: "ab", name: "Second", version: 2 }),
  promptStudioItem({ id: "i1", datasetId: "d1", order: 0, text: "abcdefghijkl", name: "Top item", version: 1 }),
];

function view(overrides: Partial<PromptStudioDatasetView> = {}): PromptStudioDatasetView {
  return promptStudioDatasetView({
    id: "d1",
    name: "Tickets",
    prefix: "<<",
    suffix: ">>",
    items: ITEMS.map((item) => ({ ...item })),
    prompts: [{ id: "p1", name: "Alpha prompt" }],
    ...overrides,
  });
}

let fixture: ComponentFixture<DcfHarnessPromptStudioDatasetComponent>;
let transport: FakePromptStudioTransport;
let dataset: PromptStudioDatasetView;

const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
const body = (): HTMLElement => document.body;
const byTestId = (id: string, root: HTMLElement = host()): HTMLElement | null =>
  root.querySelector(`[data-testid="${id}"]`);
const button = (id: string, root: HTMLElement = host()): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>(`[data-testid="${id}"] button`)!;
const click = (id: string, root: HTMLElement = host()): void => {
  const host_ = root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const target = host_?.querySelector<HTMLButtonElement>("button") ?? host_;
  target?.click();
  fixture.detectChanges();
};
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

function typeInto(testId: string, value: string, root: HTMLElement = host()): void {
  const input = root.querySelector<HTMLInputElement>(`[data-testid="${testId}"] input`)!;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  fixture.detectChanges();
}

async function itemEditor(itemId: string): Promise<EditorView> {
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(
      host().querySelector(`[data-testid="prompt-studio-dataset-item-editor-${itemId}"] .cm-editor`)
    ).not.toBeNull();
  }, 4000);
  return EditorView.findFromDOM(
    host().querySelector(
      `[data-testid="prompt-studio-dataset-item-editor-${itemId}"] .cm-editor`
    ) as HTMLElement
  )!;
}

function setEditorText(editor: EditorView, text: string): void {
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } });
  fixture.detectChanges();
}

function keydown(editor: EditorView, init: KeyboardEventInit): void {
  editor.contentDOM.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  editor.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init })
  );
  fixture.detectChanges();
}

async function mount(initial?: PromptStudioDatasetView): Promise<void> {
  TestBed.resetTestingModule();
  dataset = initial ?? view();
  transport = fakePromptStudioTransport({ datasetViews: { d1: dataset } });
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioDatasetComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
    ],
  });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  translate();
  fixture = TestBed.createComponent(DcfHarnessPromptStudioDatasetComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.componentRef.setInput("dataset", dataset);
  fixture.detectChanges();
  await until(() => expect(byTestId("prompt-studio-dataset-title")).not.toBeNull());
}

function openDatasetMenu(): void {
  click("prompt-studio-dataset-menu-trigger");
  fixture.detectChanges();
}

beforeEach(async () => {
  localStorage.clear();
  document.body.replaceChildren();
  await mount();
});

afterEach(() => {
  fixture?.destroy();
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessPromptStudioDatasetComponent", () => {
  it("[C2] shows item count, average and median token count of the latest item texts", () => {
    const tokens = ITEMS.map((item) => promptStudioTokenCount(item.text));
    const average = Math.round(tokens.reduce((sum, value) => sum + value, 0) / tokens.length);
    const sorted = [...tokens].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    expect(byTestId("prompt-studio-dataset-item-count")?.textContent?.trim()).toBe("3");
    expect(byTestId("prompt-studio-dataset-average-tokens")?.textContent?.trim()).toBe(
      String(average)
    );
    expect(byTestId("prompt-studio-dataset-median-tokens")?.textContent?.trim()).toBe(
      String(median)
    );
  });

  it("[C3] Add Item adds an empty item at the top of the list", async () => {
    click("prompt-studio-dataset-add-item");
    await until(() =>
      expect(byTestId("prompt-studio-dataset-item-i-new-1")).not.toBeNull()
    );
    expect(transport["createItem"]).toHaveBeenCalledWith("d1", {});
    const items = [...host().querySelectorAll<HTMLElement>("[data-testid^='prompt-studio-dataset-item-i']")].map(
      (entry) => entry.getAttribute("data-testid")
    );
    expect(items[0]).toBe("prompt-studio-dataset-item-i-new-1");
    expect(items).toHaveLength(4);
  });

  it("[C4] Ctrl/Cmd + Enter saves the item; with Shift also it saves and adds the next empty item", async () => {
    const editor = await itemEditor("i1");
    setEditorText(editor, "Edited top item");
    keydown(editor, { ctrlKey: true });
    await until(() =>
      expect(transport["patchItem"]).toHaveBeenCalledWith("i1", {
        text: "Edited top item",
        baseVersion: 1,
        baseUpdatedAt: 1_700_000_000_000,
      })
    );
    await until(() =>
      expect(byTestId("prompt-studio-dataset-item-tokens-i1")?.textContent?.trim()).toBe(
        String(promptStudioTokenCount("Edited top item"))
      )
    );
    setEditorText(editor, "Saved then add");
    keydown(editor, { ctrlKey: true, shiftKey: true });
    await until(() =>
      expect(transport["createItem"]).toHaveBeenCalledWith("d1", {})
    );
    expect(transport["patchItem"]).toHaveBeenLastCalledWith("i1", {
      text: "Saved then add",
      baseVersion: 1,
      baseUpdatedAt: 1_700_000_000_001,
    });
  });

  it("[C5] renames, duplicates, collapses and deletes an item, and shows tokens and (vN)", async () => {
    expect(byTestId("prompt-studio-dataset-item-tokens-i1")?.textContent?.trim()).toBe(
      String(promptStudioTokenCount("abcdefghijkl"))
    );
    expect(byTestId("prompt-studio-dataset-item-version-i2")?.textContent?.trim()).toBe("(v2)");
    expect(byTestId("prompt-studio-dataset-item-version-i1")).toBeNull();
    click("prompt-studio-dataset-item-rename-i1");
    fixture.detectChanges();
    typeInto("prompt-studio-dataset-item-rename-input", "Renamed item", body());
    click("prompt-studio-dataset-item-rename-save", body());
    await until(() =>
      expect(transport["patchItem"]).toHaveBeenCalledWith("i1", { name: "Renamed item" })
    );
    await until(() =>
      expect(byTestId("prompt-studio-dataset-item-name-i1")?.textContent?.trim()).toBe(
        "Renamed item"
      )
    );
    click("prompt-studio-dataset-item-duplicate-i2");
    await until(() =>
      expect(transport["createItem"]).toHaveBeenCalledWith("d1", { text: "ab" })
    );
    await until(() =>
      expect(byTestId("prompt-studio-dataset-item-i-new-1")).not.toBeNull()
    );
    click("prompt-studio-dataset-item-collapse-i1");
    await until(() =>
      expect(byTestId("prompt-studio-dataset-item-editor-i1")).toBeNull()
    );
    expect(
      button("prompt-studio-dataset-item-collapse-i1").getAttribute("aria-expanded")
    ).toBe("false");
    click("prompt-studio-dataset-item-collapse-i1");
    await until(() =>
      expect(byTestId("prompt-studio-dataset-item-editor-i1")).not.toBeNull()
    );
    click("prompt-studio-dataset-item-delete-i3");
    await until(() =>
      expect(transport["deleteItem"]).toHaveBeenCalledWith("i3")
    );
    await until(() =>
      expect(byTestId("prompt-studio-dataset-item-i3")).toBeNull()
    );
    expect(byTestId("prompt-studio-dataset-item-count")?.textContent?.trim()).toBe("3");
  });

  it("[C7] searching keeps items whose name or latest text contains the text, ignoring case", () => {
    typeInto("prompt-studio-dataset-search", "TOP");
    expect(byTestId("prompt-studio-dataset-item-i1")).not.toBeNull();
    expect(byTestId("prompt-studio-dataset-item-i2")).toBeNull();
    expect(byTestId("prompt-studio-dataset-item-i3")).toBeNull();
    typeInto("prompt-studio-dataset-search", "SECOND");
    expect(byTestId("prompt-studio-dataset-item-i2")).not.toBeNull();
    expect(byTestId("prompt-studio-dataset-item-i1")).toBeNull();
    typeInto("prompt-studio-dataset-search", "cd");
    expect(byTestId("prompt-studio-dataset-item-i3")).not.toBeNull();
    typeInto("prompt-studio-dataset-search", "nothing-matches");
    expect(byTestId("prompt-studio-dataset-no-match")).not.toBeNull();
  });

  it("[C8] editing Prefix or Suffix wraps the first item under Item Preview", () => {
    const preview = (): string =>
      byTestId("prompt-studio-dataset-preview")?.textContent?.trim() ?? "";
    expect(preview()).toBe("<<abcdefghijkl>>");
    typeInto("prompt-studio-dataset-prefix", "{{");
    typeInto("prompt-studio-dataset-suffix", "}}");
    expect(preview()).toBe("{{abcdefghijkl}}");
  });

  it("[C11] lists the prompts that use the dataset as links, or the not-used text", async () => {
    const opened: string[] = [];
    fixture.componentInstance.openPromptEvent.subscribe((id) => opened.push(id));
    const link = byTestId("prompt-studio-dataset-prompt-p1")!;
    expect(link.textContent).toContain("Alpha prompt");
    button("prompt-studio-dataset-prompt-p1").click();
    expect(opened).toEqual(["p1"]);
    fixture.destroy();
    document.body.replaceChildren();
    await mount(view({ id: "d2", name: "Unused", prompts: [] }));
    expect(byTestId("prompt-studio-dataset-not-used")?.textContent?.trim()).toBe(
      "This dataset is not used in any prompts."
    );
  });

  it("[C47] the dataset menu offers Collapse items, Expand items, Delete all items and Delete dataset", () => {
    openDatasetMenu();
    const items = [...body().querySelectorAll<HTMLElement>("[data-testid^='prompt-studio-dataset-menu-']")];
    const texts = items.map((entry) => entry.textContent?.trim());
    expect(texts).toContain("Collapse items");
    expect(texts).toContain("Expand items");
    expect(texts).toContain("Delete all items");
    expect(texts).toContain("Delete dataset");
  });

  it("[C45] Collapse items and Expand items collapse and expand every item", async () => {
    openDatasetMenu();
    click("prompt-studio-dataset-menu-collapse", body());
    await until(() => {
      fixture.detectChanges();
      expect(byTestId("prompt-studio-dataset-item-editor-i1")).toBeNull();
      expect(byTestId("prompt-studio-dataset-item-editor-i2")).toBeNull();
      expect(byTestId("prompt-studio-dataset-item-editor-i3")).toBeNull();
    });
    openDatasetMenu();
    click("prompt-studio-dataset-menu-expand", body());
    await until(() => {
      fixture.detectChanges();
      expect(byTestId("prompt-studio-dataset-item-editor-i1")).not.toBeNull();
      expect(byTestId("prompt-studio-dataset-item-editor-i2")).not.toBeNull();
      expect(byTestId("prompt-studio-dataset-item-editor-i3")).not.toBeNull();
    });
  });

  it("[C43] Rename on the dataset page stores the new name and shows it", async () => {
    const changed = vi.fn();
    fixture.componentInstance.changedEvent.subscribe(changed);
    click("prompt-studio-dataset-rename");
    fixture.detectChanges();
    typeInto("prompt-studio-dataset-rename-input", "Support tickets", body());
    click("prompt-studio-dataset-rename-save", body());
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith("d1", { name: "Support tickets" })
    );
    await until(() =>
      expect(byTestId("prompt-studio-dataset-title")?.textContent?.trim()).toBe("Support tickets")
    );
    expect(changed).toHaveBeenCalled();
  });

  it("[C44] Delete asks confirmation first, sends DELETE only when confirmed and emits deleted", async () => {
    const deleted: string[] = [];
    fixture.componentInstance.deletedEvent.subscribe((id) => deleted.push(id));
    openDatasetMenu();
    click("prompt-studio-dataset-menu-delete-dataset", body());
    await until(() => expect(byTestId("prompt-studio-dataset-delete-confirm", body())).not.toBeNull());
    click("prompt-studio-dataset-delete-cancel", body());
    expect(transport["deleteDataset"]).not.toHaveBeenCalled();
    openDatasetMenu();
    click("prompt-studio-dataset-menu-delete-dataset", body());
    await until(() => expect(byTestId("prompt-studio-dataset-delete-confirm", body())).not.toBeNull());
    // The dataset is used by a prompt in the fixture store: the server refuses with 409.
    click("prompt-studio-dataset-delete-confirm", body());
    await until(() => expect(byTestId("prompt-studio-dataset-delete-error", body())).not.toBeNull());
    expect(deleted).toEqual([]);
    transport["deleteDataset"].mockResolvedValueOnce(undefined as never);
    click("prompt-studio-dataset-delete-confirm", body());
    await until(() => expect(deleted).toEqual(["d1"]));
  });

  it("[C46] Delete all items asks confirmation first, deletes every item and keeps the dataset", async () => {
    openDatasetMenu();
    click("prompt-studio-dataset-menu-delete-all", body());
    await until(() => expect(byTestId("prompt-studio-dataset-delete-items-confirm", body())).not.toBeNull());
    click("prompt-studio-dataset-delete-items-cancel", body());
    expect(transport["deleteDatasetItems"]).not.toHaveBeenCalled();
    openDatasetMenu();
    click("prompt-studio-dataset-menu-delete-all", body());
    await until(() => expect(byTestId("prompt-studio-dataset-delete-items-confirm", body())).not.toBeNull());
    click("prompt-studio-dataset-delete-items-confirm", body());
    await until(() =>
      expect(transport["deleteDatasetItems"]).toHaveBeenCalledWith("d1")
    );
    await until(() =>
      expect(byTestId("prompt-studio-dataset-no-items")).not.toBeNull()
    );
    expect(byTestId("prompt-studio-dataset-title")?.textContent?.trim()).toBe("Tickets");
    expect(byTestId("prompt-studio-dataset-item-count")?.textContent?.trim()).toBe("0");
  });

  it("[F5] a failed suffix save is backed up with its base and restored on reload", async () => {
    const patch = transport["patchDataset"].getMockImplementation();
    transport["patchDataset"].mockRejectedValueOnce(new Error("Failed to fetch"));
    typeInto("prompt-studio-dataset-suffix", "]]");
    const input = host().querySelector<HTMLInputElement>('[data-testid="prompt-studio-dataset-suffix"] input')!;
    input.dispatchEvent(new FocusEvent("blur"));
    fixture.detectChanges();
    await until(() =>
      expect(byTestId("prompt-studio-dataset-error")?.textContent).toContain("Failed to fetch")
    );
    const backup = Object.keys(localStorage)
      .filter((key) => key.startsWith("dcf-harness.prompt-studio.dataset-backup.d1."))
      .map((key) => JSON.parse(localStorage.getItem(key)!));
    expect(backup).toHaveLength(1);
    expect(backup[0].base.suffix).toBe(">>");
    expect(backup[0].local.suffix).toBe("]]");
    expect(backup[0].base.prefix).toBe("<<");
    expect(backup[0].local.prefix).toBe("<<");
    // Reload: a new component replays the stored entry over the unchanged server view.
    transport["patchDataset"].mockImplementation(patch!);
    fixture.destroy();
    document.body.replaceChildren();
    await mount(view());
    await until(() =>
      expect(
        host().querySelector<HTMLInputElement>('[data-testid="prompt-studio-dataset-suffix"] input')!.value
      ).toBe("]]")
    );
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ suffix: "]]", baseUpdatedAt: expect.any(Number) })
      )
    );
  });

  it("[C9] picking an inline affixation template fills prefix and suffix on the dataset page", async () => {
    click("prompt-studio-affix-double-curly");
    await until(() =>
      expect(
        host().querySelector<HTMLInputElement>('[data-testid="prompt-studio-dataset-prefix"] input')!.value
      ).toBe("{{")
    );
    expect(
      host().querySelector<HTMLInputElement>('[data-testid="prompt-studio-dataset-suffix"] input')!.value
    ).toBe("}}");
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ prefix: "{{", baseUpdatedAt: expect.any(Number) })
      )
    );
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ suffix: "}}", baseUpdatedAt: expect.any(Number) })
      )
    );
    expect(byTestId("prompt-studio-dataset-preview")?.textContent?.trim()).toBe("{{abcdefghijkl}}");
  });

  it("[C10] picking a block affixation template fills prefix and suffix on their own lines", async () => {
    click("prompt-studio-affix-dashed");
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ prefix: "---\n", baseUpdatedAt: expect.any(Number) })
      )
    );
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ suffix: "\n---", baseUpdatedAt: expect.any(Number) })
      )
    );
    await until(() =>
      expect(byTestId("prompt-studio-dataset-preview")?.textContent).toBe("---\nabcdefghijkl\n---")
    );
  });

  it("[F12] default Item N names use the unfiltered list position while searching", () => {
    typeInto("prompt-studio-dataset-search", "cd");
    expect(byTestId("prompt-studio-dataset-item-i3")).not.toBeNull();
    expect(byTestId("prompt-studio-dataset-item-name-i3")?.textContent?.trim()).toBe("Item 3");
  });

  it("[F5-keepalive] sendOnLeave sends the affix draft with keepalive and the server base", () => {
    typeInto("prompt-studio-dataset-prefix", "{{");
    fixture.componentInstance.backupDraft();
    fixture.componentInstance.sendOnLeave();
    expect(transport["patchDataset"]).toHaveBeenCalledWith(
      "d1",
      { prefix: "{{", baseUpdatedAt: 1_700_000_000_000 },
      { keepalive: true }
    );
  });

  it("[fix3] shows a notice with the text of an item deleted elsewhere", async () => {
    const editor = await itemEditor("i1");
    await (transport as unknown as { deleteItem(id: string): Promise<void> }).deleteItem("i1");
    setEditorText(editor, "ghost text");
    keydown(editor, { ctrlKey: true });
    await until(() =>
      expect(byTestId("prompt-studio-dataset-notice")?.getAttribute("data-kind")).toBe("item-deleted")
    );
    expect(byTestId("prompt-studio-notice-text")?.textContent).toBe("ghost text");
    expect(byTestId("prompt-studio-dataset-error")).toBeNull();
  });

  it("[F6] the backup stores only dirty items, not every item twice", async () => {
    const editor = await itemEditor("i1");
    setEditorText(editor, "dirty item text");
    fixture.componentInstance.backupDraft();
    const keys = Object.keys(localStorage).filter((key) =>
      key.startsWith("dcf-harness.prompt-studio.dataset-backup.d1.")
    );
    expect(keys).toHaveLength(1);
    const stored = JSON.parse(localStorage.getItem(keys[0])!);
    expect(Object.keys(stored.base.items)).toEqual(["i1"]);
    expect(Object.keys(stored.local.items)).toEqual(["i1"]);
    expect(stored.base.items.i1.text).toBe("abcdefghijkl");
    expect(stored.local.items.i1.text).toBe("dirty item text");
  });
});
