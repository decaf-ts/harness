/**
 * @module harness-prompt-studio/ui/components/dataset/workspace/spec
 * @summary Workspace flow around datasets: the + creates a dataset and opens its page, a batch
 * shows its live completion state from the PromptStudio update source, and renaming a dataset
 * shows the new name in the side menu and in the data blocks that use it.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { ActivatedRoute, NavigationEnd, Router } from "@angular/router";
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
  promptStudioCompletion,
  promptStudioDatasetView,
  promptStudioItem,
  promptStudioPrompt,
  promptStudioSummary,
} from "../../testing/fake-transport";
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

const DATA_PROMPT: PromptStudioPromptView = promptStudioPrompt({
  id: "p1",
  name: "Alpha",
  revision: 1,
  messages: [
    { role: "system", blocks: [] },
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
  texts: {},
  versions: {},
});

function datasetView(): ReturnType<typeof promptStudioDatasetView> {
  return promptStudioDatasetView({
    id: "d1",
    name: "Tickets",
    prefix: "[",
    suffix: "]",
    items: [
      promptStudioItem({ id: "i1", datasetId: "d1", order: 0, text: "first", version: 1 }),
      promptStudioItem({ id: "i2", datasetId: "d1", order: 1, text: "second", version: 1 }),
    ],
  });
}

let fixture: ComponentFixture<DcfHarnessPromptStudioWorkspaceComponent>;
let transport: FakePromptStudioTransport;
let observed: { name: string; id: string; changed: (data?: unknown) => void } | null;
let fakeRouter: { url: string; events: Subject<NavigationEnd> };

const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

interface IMountOptions {
  url?: string;
  projects?: ReturnType<typeof projectView>[];
  prompts?: Record<string, ReturnType<typeof promptStudioSummary>[]>;
  datasetViews?: Record<string, ReturnType<typeof promptStudioDatasetView>>;
  promptViews?: Record<string, PromptStudioPromptView>;
  completions?: Record<string, ReturnType<typeof promptStudioCompletion>[]>;
}

async function mount(
  options: IMountOptions | PromptStudioPromptView | null = {}
): Promise<void> {
  const opts: IMountOptions =
    options && "id" in options ? { promptViews: { p1: options } } : (options as IMountOptions) ?? {};
  TestBed.resetTestingModule();
  transport = fakePromptStudioTransport({
    projects: opts.projects ?? [projectView()],
    prompts: opts.prompts ?? {
      default: [promptStudioSummary({ id: "p1", name: "Alpha", revision: 1 })],
    },
    datasetViews: opts.datasetViews ?? { d1: datasetView() },
    promptViews: opts.promptViews ?? { p1: DATA_PROMPT },
    completions: opts.completions ?? { p1: [] },
  });
  fakeRouter = { url: opts.url ?? "/studio/prompts", events: new Subject<NavigationEnd>() };
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioWorkspaceComponent, DcfHarnessPromptStudioRowComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [] } },
      {
        provide: Router,
        useValue: {
          get url(): string {
            return fakeRouter.url;
          },
          events: fakeRouter.events,
          navigate: vi.fn(async (commands: unknown[]) => {
            const url = `/${commands
              .map((command) => String(command).replace(/^\/+/, ""))
              .join("/")}`;
            fakeRouter.url = url;
            fakeRouter.events.next(new NavigationEnd(1, url, url));
            return true;
          }),
        },
      },
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
      {
        provide: HARNESS_UPDATES,
        useValue: {
          observe: (name: string, id: string, changed: (data?: unknown) => void) => {
            observed = { name, id, changed };
            return () => undefined;
          },
        },
      },
    ],
  });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  translate();
  fixture = TestBed.createComponent(DcfHarnessPromptStudioWorkspaceComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const expected = fakeRouter.url.includes("/datasets/")
    ? transport["getDataset"]
    : fakeRouter.url !== "/studio/prompts"
      ? transport["getPrompt"]
      : transport["listPrompts"];
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(expected).toHaveBeenCalled();
  }, 4000);
}

async function openPrompt(): Promise<void> {
  const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
    (entry) => entry.textContent?.includes("Alpha")
  )!;
  row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="prompt-studio-block-dataset-data-block"]')).not.toBeNull();
  }, 4000);
}

const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  observed = null;
});

afterEach(() => {
  fixture?.destroy();
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("workspace datasets", () => {
  it("[C1] pressing + beside Datasets creates a dataset and opens its page", async () => {
    await mount();
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-new-dataset"] button')!.click();
    await until(() =>
      expect(transport["createDataset"]).toHaveBeenCalledWith("default")
    );
    const created = await (transport["createDataset"].mock.results[0].value as Promise<{ id: string; name: string }>);
    await until(() =>
      expect(host().querySelector('[data-testid="prompt-studio-dataset-title"]')?.textContent?.trim()).toBe(
        created.name
      )
    );
    expect(created.name).toMatch(/^Dataset \d+$/);
    expect(fakeRouter.url).toBe(`/studio/prompts/datasets/${created.id}`);
  });

  it("[C41] Execute for all starts a batch and the open list shows each completion state change without reload", async () => {
    await mount();
    await openPrompt();
    const block = host().querySelector('[data-testid="prompt-studio-block-data-block"]')!;
    block.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-actions"] button')!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-execute"]')!
      .click();
    await until(() =>
      expect(transport["createBatch"]).toHaveBeenCalledWith("p1", "data-block")
    );
    await until(() =>
      expect(host().querySelector('[data-testid="prompt-studio-completion-batch-1-c1"]')).not.toBeNull()
    );
    expect(observed).toMatchObject({ name: "PromptStudio", id: "p1" });
    expect(
      host().querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent
    ).toContain("Queued");
    expect(
      host().querySelector('[data-testid="prompt-studio-cancel-batch-batch-1"]')
    ).not.toBeNull();
    transport["listCompletions"].mockResolvedValueOnce({
      rows: [
        promptStudioCompletion({
          id: "batch-1-c1",
          promptId: "p1",
          batchId: "batch-1",
          status: "done",
          output: "Batch answer",
        }),
      ],
      total: 1,
      costs: [],
      unpricedCount: 0,
    });
    observed!.changed();
    await until(() =>
      expect(
        host().querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent
      ).toContain("Done")
    );
    expect(
      host().querySelector('[data-testid="prompt-studio-completion-output"]')?.textContent
    ).toContain("Batch answer");
  });

  it("[C43] renaming a dataset stores the new name and shows it in the menu and in data blocks", async () => {
    await mount();
    await openPrompt();
    const link = host().querySelector<HTMLElement>('[data-testid="prompt-studio-block-dataset-data-block"]')!;
    expect(link.textContent?.trim()).toBe("Tickets");
    link.querySelector<HTMLButtonElement>("button")!.click();
    await until(() =>
      expect(host().querySelector('[data-testid="prompt-studio-dataset-title"]')?.textContent?.trim()).toBe(
        "Tickets"
      )
    );
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-dataset-rename"] button')!.click();
    fixture.detectChanges();
    const input = document.body.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-dataset-rename-input"] input'
    )!;
    await until(() => expect(input.value).toBe("Tickets"));
    input.value = "Support";
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-dataset-rename-save"] button')!
      .click();
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith("d1", { name: "Support" })
    );
    await until(() => {
      const rows = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")];
      expect(rows.some((row) => row.textContent?.includes("Support"))).toBe(true);
    });
    const alphaRow = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    alphaRow.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await until(() =>
      expect(
        host().querySelector('[data-testid="prompt-studio-block-dataset-data-block"]')?.textContent?.trim()
      ).toBe("Support")
    );
  });

  it("[C43] renaming a dataset from the side menu updates the open prompt's data block", async () => {
    await mount();
    await openPrompt();
    const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Tickets")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="menu"] button')!.click();
    fixture.detectChanges();
    await until(() =>
      expect(host().querySelector('[data-testid="prompt-studio-prompt-menu-rename"]')).not.toBeNull()
    );
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-prompt-menu-rename"]')!.click();
    fixture.detectChanges();
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-rename-input"] input'
    )!;
    await until(() => expect(input.value).toBe("Tickets"));
    input.value = "Support";
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    host()
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-rename-save"] button')!
      .click();
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith("d1", { name: "Support" })
    );
    await until(() =>
      expect(
        host().querySelector('[data-testid="prompt-studio-block-dataset-data-block"]')?.textContent?.trim()
      ).toBe("Support")
    );
  });

  it("[fix1] opening a dataset URL loads the dataset's project", async () => {
    await mount({
      url: "/studio/prompts/datasets/d1",
      projects: [projectView(), projectView({ id: "p2", name: "Second", key: "SEC" })],
      prompts: {
        default: [],
        p2: [promptStudioSummary({ id: "p9", name: "Second prompt", projectId: "p2" })],
      },
      datasetViews: {
        d1: promptStudioDatasetView({
          id: "d1",
          projectId: "p2",
          name: "Second DS",
          items: [promptStudioItem({ id: "i1", datasetId: "d1", order: 0, text: "first", version: 1 })],
        }),
      },
      promptViews: {},
      completions: {},
    });
    await until(() =>
      expect(transport["listPrompts"]).toHaveBeenCalledWith("p2")
    );
    await until(() =>
      expect(host().querySelector('[data-testid="prompt-studio-dataset-title"]')?.textContent?.trim()).toBe(
        "Second DS"
      )
    );
    expect(
      [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].some((row) =>
        row.textContent?.includes("Second prompt")
      )
    ).toBe(true);
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-new"] button')!.click();
    await until(() => expect(transport["createPrompt"]).toHaveBeenCalledWith("p2"));
  });

  it("[fix1] opening a prompt URL loads the prompt's project", async () => {
    await mount({
      url: "/studio/prompts/p9",
      projects: [projectView(), projectView({ id: "p2", name: "Second", key: "SEC" })],
      prompts: {
        default: [],
        p2: [promptStudioSummary({ id: "p9", name: "Second prompt", projectId: "p2" })],
      },
      datasetViews: {},
      promptViews: {
        p9: promptStudioPrompt({
          id: "p9",
          projectId: "p2",
          name: "Second prompt",
          texts: { "sys-v1": "System text", "user-v1": "User text" },
        }),
      },
      completions: { p9: [] },
    });
    await until(() => expect(transport["listPrompts"]).toHaveBeenCalledWith("p2"));
    await until(() =>
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent?.trim()).toBe(
        "Second prompt"
      )
    );
  });
});
