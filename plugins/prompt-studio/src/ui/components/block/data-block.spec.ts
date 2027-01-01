/**
 * @module harness-prompt-studio/ui/components/block/data-block/spec
 * @summary Data blocks of Prompt Studio: Add Data asks the dataset with its item count, the block
 * shows its dataset link, chip per item and wrapped active item, picking a chip composes literally
 * and editing a data block saves the dataset item under the versioning rule.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { ActivatedRoute, NavigationEnd, Router } from "@angular/router";
import { EditorView } from "@codemirror/view";
import { Subject } from "rxjs";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioPromptView } from "../../../shared/contracts";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import type { PromptStudioTransport } from "../../transport/client";
import type { FakePromptStudioTransport } from "../../testing/fake-transport";
import {
  fakePromptStudioTransport,
  projectView,
  promptStudioDataset,
  promptStudioDatasetView,
  promptStudioItem,
  promptStudioPrompt,
  promptStudioSummary,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioPreviewComponent } from "../preview/preview.component";
import { DcfHarnessPromptStudioRowComponent } from "../row/row.component";
import { DcfHarnessPromptStudioWorkspaceComponent } from "../workspace/workspace.component";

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

const TEXT_VIEW = promptStudioPrompt({
  id: "p1",
  name: "Alpha",
  revision: 1,
  texts: { "sys-v1": "System text", "user-v1": "User text" },
});

function dataPrompt(prefix = "{{", suffix = "}}"): PromptStudioPromptView {
  return promptStudioPrompt({
    id: "p1",
    name: "Alpha",
    revision: 1,
    variables: { name: "World" },
    messages: [
      {
        role: "system",
        blocks: [
          { id: "sys-block", kind: "text", muted: false, activeId: "sys-v1", variants: [{ id: "sys-v1" }] },
        ],
      },
      {
        role: "user",
        blocks: [
          {
            id: "data-block",
            kind: "data",
            datasetId: "d1",
            muted: false,
            activeId: "i1",
            variants: [],
          },
        ],
      },
    ],
    texts: { "sys-v1": "System text" },
    versions: { "sys-v1": 1 },
    ...(prefix === "{{" && suffix === "}}" ? {} : {}),
  });
}

function datasetView(prefix = "Pre: ", suffix = " :Suf") {
  return promptStudioDatasetView({
    id: "d1",
    name: "Tickets",
    prefix,
    suffix,
    items: [
      promptStudioItem({ id: "i2", datasetId: "d1", order: 1, text: "Second item", version: 1 }),
      promptStudioItem({ id: "i1", datasetId: "d1", order: 0, text: "Hi {{name}}", version: 1 }),
    ],
  });
}

interface IMountOptions {
  promptView?: PromptStudioPromptView;
  summaryDatasets?: ReturnType<typeof promptStudioDataset>[];
  datasetView?: ReturnType<typeof datasetView>;
  promptId?: string;
}

let fixture: ComponentFixture<DcfHarnessPromptStudioWorkspaceComponent>;
let transport: FakePromptStudioTransport;
let fakeRouter: { url: string; events: Subject<NavigationEnd> };

async function mount(options: IMountOptions = {}): Promise<void> {
  TestBed.resetTestingModule();
  const promptView = options.promptView ?? TEXT_VIEW;
  const dataset = options.datasetView ?? datasetView();
  transport = fakePromptStudioTransport({
    projects: [projectView()],
    prompts: {
      default: [
        promptStudioSummary({
          id: "p1",
          name: "Alpha",
          revision: 1,
          completionCount: 0,
        }),
      ],
    },
    datasets: { default: options.summaryDatasets ?? [] },
    datasetViews: { d1: dataset },
    promptViews: { p1: promptView },
    completions: { p1: [] },
  });
  const fake = { url: "/studio/prompts", events: new Subject<NavigationEnd>() };
  fakeRouter = fake;
  TestBed.configureTestingModule({
    imports: [
      DcfHarnessPromptStudioWorkspaceComponent,
      DcfHarnessPromptStudioRowComponent,
      DcfHarnessPromptStudioPreviewComponent,
    ],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [] } },
      {
        provide: Router,
        useValue: {
          get url(): string {
            return fake.url;
          },
          events: fake.events,
          navigate: vi.fn(async (commands: unknown[]) => {
            const url = `/${commands
              .map((command) => String(command).replace(/^\/+/, ""))
              .join("/")}`;
            fake.url = url;
            fake.events.next(new NavigationEnd(1, url, url));
            return true;
          }),
        },
      },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: { get: () => null } } },
      },
      {
        provide: HARNESS_UPDATES,
        useValue: {
          observe: () => () => undefined,
        },
      },
    ],
  });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  translate();
  fixture = TestBed.createComponent(DcfHarnessPromptStudioWorkspaceComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(transport["listPrompts"]).toHaveBeenCalledWith("default");
  }, 4000);
  if (options.promptId !== "") await openPrompt();
}

const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
const api = (): PromptStudioTransport => transport as unknown as PromptStudioTransport;

async function openPrompt(): Promise<void> {
  const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
    (entry) => entry.textContent?.includes("Alpha")
  )!;
  row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="prompt-studio-message-blocks-user"]')).not.toBeNull();
  }, 4000);
}

async function blockEditor(blockId: string): Promise<EditorView> {
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(
      host().querySelector(`[data-testid="prompt-studio-block-editor-${blockId}"] .cm-editor`)
    ).not.toBeNull();
  }, 4000);
  return EditorView.findFromDOM(
    host().querySelector(
      `[data-testid="prompt-studio-block-editor-${blockId}"] .cm-editor`
    ) as HTMLElement
  )!;
}

function setEditorText(editor: EditorView, text: string): void {
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } });
  fixture.detectChanges();
}

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

afterEach(() => {
  fixture?.destroy();
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("data block", () => {
  it("[C26] Add on a Data block asks Select dataset with the datasets and their item counts", async () => {
    await mount({
      promptId: "",
      summaryDatasets: [promptStudioDataset({ id: "d1", name: "Tickets", itemCount: 2 })],
    });
    await openPrompt();
    const user = host().querySelector('[data-testid="prompt-studio-message-user"]')!;
    user.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-add-block"] button')!.click();
    fixture.detectChanges();
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-data"]')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        document.body.querySelector('[data-testid="prompt-studio-select-dataset-modal"]')
      ).not.toBeNull();
    }, 4000);
    const option = document.body.querySelector('[data-testid="prompt-studio-select-dataset-d1"]')!;
    expect(option.textContent).toContain("Tickets");
    expect(
      document.body.querySelector('[data-testid="prompt-studio-select-dataset-count-d1"]')?.textContent?.trim()
    ).toBe("2");
    option.querySelector<HTMLButtonElement>("button")!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-select-dataset-confirm"] button')!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid^="prompt-studio-block-dataset-"]')).not.toBeNull();
    }, 4000);
    const call = transport["patchPrompt"].mock.calls.at(-1)!;
    const docPatch = call[1] as {
      messages: { role: string; blocks: { kind: string; datasetId?: string; activeId?: string }[] }[];
    };
    const block = docPatch.messages
      .flatMap((message) => message.blocks)
      .find((entry) => entry.kind === "data")!;
    expect(block.datasetId).toBe("d1");
    expect(block.activeId).toBe("i1");
  });

  it("[C27] a data block shows its dataset link, the active item wrapped by prefix and suffix, and a chip per item", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const link = host().querySelector<HTMLElement>('[data-testid="prompt-studio-block-dataset-data-block"]')!;
    expect(link.textContent?.trim()).toBe("Tickets");
    expect(host().querySelector('[data-testid="prompt-studio-data-prefix-data-block"]')?.textContent).toBe("{{");
    expect(host().querySelector('[data-testid="prompt-studio-data-suffix-data-block"]')?.textContent).toBe("}}");
    const chip1 = host().querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-data-item-data-block-i1"] button'
    )!;
    const chip2 = host().querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-data-item-data-block-i2"] button'
    )!;
    expect(chip1.getAttribute("aria-pressed")).toBe("true");
    expect(chip2.getAttribute("aria-pressed")).toBe("false");
    const editor = await blockEditor("data-block");
    expect(editor.state.doc.toString()).toBe("Hi {{name}}");
  });

  it("[C28] picking an item chip makes it the active item, wrapped literally by the pair {{ }}", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    host()
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-data-item-data-block-i2"] button')!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const editor = EditorView.findFromDOM(
        host().querySelector(
          '[data-testid="prompt-studio-block-editor-data-block"] .cm-editor'
        ) as HTMLElement
      )!;
      expect(editor.state.doc.toString()).toBe("Second item");
    }, 4000);
    expect(
      host()
        .querySelector('[data-testid="prompt-studio-data-item-data-block-i2"] button')!
        .getAttribute("aria-pressed")
    ).toBe("true");
    expect(host().querySelector('[data-testid="prompt-studio-data-prefix-data-block"]')?.textContent).toBe("{{");
    expect(host().querySelector('[data-testid="prompt-studio-data-suffix-data-block"]')?.textContent).toBe("}}");
    await vi.waitFor(() =>
      expect(transport["patchPrompt"]).toHaveBeenCalled()
    );
    const call = transport["patchPrompt"].mock.calls.at(-1)!;
    const docPatch = call[1] as {
      messages: { blocks: { kind: string; activeId?: string }[] }[];
    };
    const block = docPatch.messages.flatMap((message) => message.blocks).find((entry) => entry.kind === "data")!;
    expect(block.activeId).toBe("i2");
  });

  it("[C29] editing a data block saves the dataset item with the item version as base", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const editor = await blockEditor("data-block");
    const item = datasetView("{{", "}}").items.find((entry) => entry.id === "i1")!;
    transport["patchItem"].mockResolvedValueOnce({ ...item, text: "Edited once", version: 2 });
    setEditorText(editor, "Edited once");
    editor.contentDOM.dispatchEvent(new FocusEvent("blur"));
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(transport["patchItem"]).toHaveBeenCalledWith("i1", {
        text: "Edited once",
        baseVersion: 1,
        baseUpdatedAt: 1_700_000_000_000,
      })
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport["patchItem"]).toHaveBeenCalledTimes(1);
    });
    setEditorText(editor, "Edited twice");
    editor.contentDOM.dispatchEvent(new FocusEvent("blur"));
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(transport["patchItem"]).toHaveBeenLastCalledWith("i1", {
        text: "Edited twice",
        baseVersion: 2,
        baseUpdatedAt: 1_700_000_000_000,
      })
    );
  });

  it("[F1] data block text typed before going back to the prompt list is saved", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const editor = await blockEditor("data-block");
    setEditorText(editor, "Typed then back");
    fakeRouter.url = "/studio/prompts";
    fakeRouter.events.next(
      new NavigationEnd(1, "/studio/prompts", "/studio/prompts")
    );
    fixture.detectChanges();
    await vi.waitFor(
      () =>
        expect(transport["patchItem"]).toHaveBeenCalledWith("i1", {
          text: "Typed then back",
          baseVersion: 1,
          baseUpdatedAt: 1_700_000_000_000,
        }),
      4000
    );
    expect(await api().getDataset("d1")).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ id: "i1", text: "Typed then back" }),
      ]),
    });
  });

  it("[F2] leaving locks the data block editor and flushes the draft once without dropping typed text", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const editor = await blockEditor("data-block");
    const item = datasetView("{{", "}}").items.find((entry) => entry.id === "i1")!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    transport["patchItem"].mockImplementation(async (id: string, body: any) => {
      calls += 1;
      if (calls === 1) await gate;
      return { ...item, text: body.text, version: 1, updatedAt: item.updatedAt + calls };
    });
    setEditorText(editor, "first part");
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-dataset-data-block"] button')!.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(transport["patchItem"]).toHaveBeenCalledTimes(1), 4000);
    // Typing while the leave save is in flight is refused: the editor is locked.
    setEditorText(editor, "first part SECOND PART");
    editor.contentDOM.dispatchEvent(new FocusEvent("blur"));
    fixture.detectChanges();
    release();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-dataset-title"]')).not.toBeNull();
    }, 4000);
    expect(transport["patchItem"]).toHaveBeenCalledTimes(1);
    expect(transport["patchItem"]).toHaveBeenCalledWith("i1", {
      text: "first part",
      baseVersion: 1,
      baseUpdatedAt: 1_700_000_000_000,
    });
  });

  it("[F3] a stale data block edit keeps both texts as versions and shows a notice", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const editor = await blockEditor("data-block");
    // Another tab changes the same unused-head item first.
    await api().patchItem("i1", {
      text: "OTHER TAB",
      baseVersion: 1,
      baseUpdatedAt: 1_700_000_000_000,
    });
    setEditorText(editor, "MINE");
    editor.contentDOM.dispatchEvent(new FocusEvent("blur"));
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(transport["patchItem"]).toHaveBeenLastCalledWith("i1", {
        text: "MINE",
        baseVersion: 1,
        baseUpdatedAt: 1_700_000_000_000,
      })
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-merge-notice"][data-kind="item-conflict"]')).not.toBeNull();
    }, 4000);
    const view = await api().getDataset("d1");
    expect(view.items.find((entry: any) => entry.id === "i1")).toMatchObject({
      text: "MINE",
      version: 2,
    });
  });

  it("[F4] returning from the dataset page shows its newer item and prefix and does not overwrite them", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    // Follow the dataset link to its page.
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-dataset-data-block"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-dataset-title"]')).not.toBeNull();
    }, 4000);
    const item = datasetView("{{", "}}").items.find((entry) => entry.id === "i1")!;
    const dataset = await api().getDataset("d1");
    await api().patchItem("i1", {
      text: "DATASET PAGE TEXT",
      baseVersion: 1,
      baseUpdatedAt: item.updatedAt,
    });
    await api().patchDataset("d1", {
      prefix: "[[",
      baseUpdatedAt: dataset.updatedAt,
    });
    // Click the prompt row in the side menu to return to the prompt.
    const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector('[data-testid="prompt-studio-block-editor-data-block"] .cm-editor')
      ).not.toBeNull();
    }, 4000);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-data-prefix-data-block"]')?.textContent).toBe("[[");
    }, 4000);
    const editor = await blockEditor("data-block");
    expect(editor.state.doc.toString()).toBe("DATASET PAGE TEXT");
    setEditorText(editor, "DATASET PAGE TEXT EDIT");
    editor.contentDOM.dispatchEvent(new FocusEvent("blur"));
    fixture.detectChanges();
    await vi.waitFor(() => {
      const last = transport["patchItem"].mock.calls.at(-1)!;
      expect(last[0]).toBe("i1");
      expect((last[1] as any).text).toBe("DATASET PAGE TEXT EDIT");
    }, 4000);
    const view = await api().getDataset("d1");
    expect(view.items.find((entry: any) => entry.id === "i1")?.text).toBe("DATASET PAGE TEXT EDIT");
  });

  it("[C7-fix] Ctrl/Cmd + Enter in a data block saves the item text without adding a newline", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const editor = await blockEditor("data-block");
    setEditorText(editor, "stored more");
    editor.contentDOM.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    editor.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })
    );
    fixture.detectChanges();
    await vi.waitFor(
      () =>
        expect(transport["patchItem"]).toHaveBeenCalledWith("i1", {
          text: "stored more",
          baseVersion: 1,
          baseUpdatedAt: 1_700_000_000_000,
        }),
      4000
    );
    expect(editor.state.doc.toString()).toBe("stored more");
  });

  it("[F8] a data block whose active item no longer exists edits the first remaining item", async () => {
    const prompt = dataPrompt("{{", "}}");
    prompt.messages = [
      { role: "system", blocks: [] },
      {
        role: "user",
        blocks: [
          {
            id: "data-block",
            kind: "data",
            datasetId: "d1",
            muted: false,
            activeId: "item-deleted",
            variants: [],
          },
        ],
      },
    ];
    await mount({ promptView: prompt, datasetView: datasetView("{{", "}}") });
    const chip = host().querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-data-item-data-block-i1"] button'
    )!;
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    const editor = await blockEditor("data-block");
    expect(editor.state.doc.toString()).toBe("Hi {{name}}");
    setEditorText(editor, "Recovered edit");
    editor.contentDOM.dispatchEvent(new FocusEvent("blur"));
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(transport["patchItem"]).toHaveBeenCalledWith("i1", {
        text: "Recovered edit",
        baseVersion: 1,
        baseUpdatedAt: 1_700_000_000_000,
      })
    );
  });

  it("[F9] the selected item chip uses the readable accent-weak token, not the opaque light tint", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const selected = host().querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-data-item-data-block-i1"] button'
    )!;
    expect(selected.className).toContain("var(--dcf-harness-accent-weak)");
    expect(selected.className).not.toContain("var(--dcf-harness-color-primary-tint)");
  });

  it("[F6-prevent] beforeunload blocks when the local backup cannot be stored", async () => {
    await mount({ promptView: dataPrompt("{{", "}}"), datasetView: datasetView("{{", "}}") });
    const editor = await blockEditor("data-block");
    setEditorText(editor, "unsaved draft");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("data block preview composition", () => {
  let preview: ComponentFixture<DcfHarnessPromptStudioPreviewComponent>;

  afterEach(() => {
    preview?.destroy();
    document.body.replaceChildren();
  });

  it("[C28] preview composes prefix, item text with {{name}} and suffix literally, pair {{ }} included", async () => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioPreviewComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    const prompt = dataPrompt("{{", "}}");
    preview = TestBed.createComponent(DcfHarnessPromptStudioPreviewComponent);
    document.body.appendChild(preview.nativeElement);
    preview.componentRef.setInput("open", true);
    preview.componentRef.setInput("prompt", prompt);
    preview.componentRef.setInput("texts", prompt.texts);
    preview.componentRef.setInput("datasets", [datasetView("{{", "}}")]);
    preview.componentRef.setInput("dataTexts", {});
    preview.componentRef.setInput("projectVariables", {});
    preview.detectChanges();
    await vi.waitFor(() => {
      preview.detectChanges();
      expect(document.body.querySelector('[data-testid="prompt-studio-preview"]')).not.toBeNull();
    }, 4000);
    const user =
      document.body.querySelector('[data-testid="prompt-studio-preview-user-text"]')?.textContent ?? "";
    expect(user.trim()).toBe("{{Hi {{name}}}}");
  });
});
