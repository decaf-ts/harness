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
      })
    );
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
