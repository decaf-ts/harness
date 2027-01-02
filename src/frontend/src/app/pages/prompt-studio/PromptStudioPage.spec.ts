/**
 * @module app/pages/prompt-studio/PromptStudioPage.spec
 * @summary Prompt Studio page: route, menu and model tree [C70]; default project [C73]; New Prompt
 * [C76]; stale revision reload keeping typed text [C80]; completion state from the update source
 * [C88].
 */
import "@angular/compiler";
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import {
  I18nParser,
  NgxRenderingEngine,
  toAngularRoutes,
} from "@decaf-ts/for-angular";
import { provideRouter } from "@angular/router";
import { EditorView } from "@codemirror/view";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn, pt as appPt } from "@harness/testing/catalogs";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import {
  DcfHarnessPromptStudioRowComponent,
  DcfHarnessPromptStudioWorkspaceComponent,
  PROMPT_STUDIO_TRANSPORT,
  PromptStudioRequestError,
} from "@decaf-ts/harness-prompt-studio/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../../AppRoutes";
import { promptStudioGuard } from "../../guards/prompt-studio.guard";
import pluginEn from "../../../../../../plugins/prompt-studio/src/ui/i18n/en.json";
import type { FakePromptStudioTransport } from "../../../../../../plugins/prompt-studio/src/ui/testing/fake-transport";
import {
  fakePromptStudioTransport,
  projectView,
  promptStudioCompletion,
  promptStudioPrompt,
  promptStudioSummary,
} from "../../../../../../plugins/prompt-studio/src/ui/testing/fake-transport";
import { PromptStudioPlugin } from "@decaf-ts/harness-prompt-studio/ui/shell";
import type { PromptStudioCompletionView } from "../../../../../../plugins/prompt-studio/src/shared/contracts";
import { PromptStudioPage } from "./PromptStudioPage";

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

interface INode {
  tag: string;
  props: Record<string, unknown>;
  children?: INode[];
}

function tree(): INode {
  return (
    NgxRenderingEngine.instance() as unknown as {
      toFieldDefinition(value: object, globals: object): INode;
    }
  ).toFieldDefinition(new PromptStudioPage(), {});
}

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const VIEW = promptStudioPrompt({
  id: "p1",
  name: "Alpha",
  revision: 1,
  texts: { "sys-v1": "System text", "user-v1": "User text" },
});

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("PromptStudioPage", () => {
  it("places the workspace of the plugin with @uislot and the route carries the guard and menu entry [C70]", async () => {
    const page = tree();
    expect(page.tag).toBe("ngx-decaf-section");
    const hostNode = page.children?.find(
      (child) => child.tag === "ngx-decaf-harness-plugin-host"
    );
    expect(hostNode?.props["name"]).toBe("main");
    expect(hostNode?.props["component"]).toBe(DcfHarnessPromptStudioWorkspaceComponent);
    expect(PromptStudioPage.ngxProviders).toContain(DcfHarnessPromptStudioWorkspaceComponent);
    const plugin = new PromptStudioPlugin();
    expect(plugin.components).toContain("ngx-decaf-harness-prompt-studio-workspace");
    expect(plugin.id).toBe("prompt-studio");

    const routes = toAngularRoutes(AppRoutes);
    const route = routes.find((entry) => entry.path === "studio/prompts")!;
    expect(route).toBeDefined();
    expect(route.canActivate ?? []).toContain(promptStudioGuard);
    expect(route.loadComponent).toBeDefined();
    expect(route.children?.map((child) => child.path)).toEqual(["", "datasets/:datasetId", ":promptId"]);
    expect(routes.find((entry) => entry.path === "studio/prompts/:promptId")).toBeUndefined();
    expect((route as unknown as { menu?: unknown }).menu).toMatchObject({
      label: "menu.promptStudio",
      icon: expect.any(String),
    });
    expect((appEn as unknown as { menu?: Record<string, string> }).menu?.["promptStudio"]).toBe(
      "Prompt Studio"
    );
    expect((appPt as unknown as { menu?: Record<string, string> }).menu?.["promptStudio"]).toBe(
      "Prompt Studio"
    );
  });

  describe("workspace of the page", () => {
    let fixture: ComponentFixture<DcfHarnessPromptStudioWorkspaceComponent>;
    let transport: FakePromptStudioTransport;
    let observed: { name: string; id: string; changed: (data?: unknown) => void } | null;

    beforeEach(async () => {
      observed = null;
      localStorage.clear();
      transport = fakePromptStudioTransport({
        projects: [
          projectView({ id: "other", name: "Other", key: "OTH" }),
          projectView({ id: "default", name: "Default", key: "DEF" }),
        ],
        prompts: {
          default: [
            promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
          ],
        },
        datasets: {
          default: [
            {
              id: "d1",
              projectId: "default",
              name: "Tickets",
              prefix: "",
              suffix: "",
              itemCount: 3,
              createdAt: 1_700_000_000_000,
              updatedAt: 1_700_000_000_000,
            },
          ],
        },
        promptViews: { p1: VIEW },
        completions: {
          p1: [promptStudioCompletion({ id: "c1", promptId: "p1", status: "running" })],
        },
      });
      TestBed.configureTestingModule({
        imports: [DcfHarnessPromptStudioWorkspaceComponent, DcfHarnessPromptStudioRowComponent],
        providers: [
          provideRouter([]),
          provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
          { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
          { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [] } },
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
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(transport["listPrompts"]).toHaveBeenCalledWith("default");
      }, 4000);
    });

    afterEach(() => {
      fixture?.destroy();
      localStorage.clear();
      document.body.replaceChildren();
      vi.restoreAllMocks();
    });

    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const blockEditor = async (blockId: string): Promise<EditorView> => {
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
    };
    const setBlockText = (view: EditorView, text: string): void => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
      fixture.detectChanges();
    };
    const openAlpha = async (): Promise<void> => {
      const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
        (entry) => entry.textContent?.includes("Alpha")
      )!;
      row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')).not.toBeNull();
      }, 4000);
    };

    it("[C9] opening Prompt Studio on a project with no prompt selected shows its dashboard", async () => {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-dashboard-totals"]')).not.toBeNull();
      }, 4000);
      expect(transport["dashboard"]).toHaveBeenCalledWith("default");
      expect(host().querySelector('[data-testid="prompt-studio-dashboard-new-prompt"]')).not.toBeNull();
      expect(host().textContent).not.toContain("Select a prompt");
      await openAlpha();
      expect(host().querySelector('[data-testid="prompt-studio-dashboard"]')).toBeNull();
      expect(host().querySelector('[data-testid="prompt-studio-title"]')).not.toBeNull();
    });

    it("[C17] the Evaluators tab draws the evaluator list, Add New opens the form and a saved evaluator appears without a reload", async () => {
      await openAlpha();
      const tabs = [...host().querySelectorAll<HTMLElement>('[role="tab"]')];
      const evaluatorsTab = tabs.find((tab) =>
        (tab.textContent ?? "").trim().startsWith("Evaluators")
      )!;
      evaluatorsTab.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector("ngx-decaf-harness-evaluator-list")).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-evaluators-empty"]')).not.toBeNull();
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-add"] button')!
        .click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          host().querySelector('[data-testid="prompt-studio-evaluator-form-body"]')
        ).not.toBeNull();
      }, 4000);
      const nameInput = host().querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-evaluator-field-name"] input'
      )!;
      nameInput.value = "Contains hello";
      nameInput.dispatchEvent(new Event("input"));
      fixture.detectChanges();
      host()
        .querySelector<HTMLElement>('[data-testid="prompt-studio-evaluator-field-kind"] [role="combobox"]')!
        .click();
      await vi.waitFor(() => {
        expect(document.querySelector('[role="option"]')).not.toBeNull();
      }, 4000);
      const textOption = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (entry) => entry.textContent?.trim() === "Text"
      )!;
      textOption.click();
      fixture.detectChanges();
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-save"] button')!
        .click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          [...host().querySelectorAll<HTMLElement>('[data-testid="prompt-studio-evaluator-row"]')].map(
            (row) =>
              row.querySelector('[data-testid="prompt-studio-evaluator-name"]')?.textContent?.trim()
          )
        ).toContain("Contains hello");
      }, 4000);
      expect(transport["createEvaluator"]).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({ name: "Contains hello", kind: "text" })
      );
    });

    it("opens the project default when no project is chosen and creates prompts in it [C73]", async () => {
      expect(transport["listPrompts"]).toHaveBeenCalledWith("default");
      expect(transport["listDatasets"]).toHaveBeenCalledWith("default");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelectorAll("[data-testid='prompt-studio-row']").length).toBe(2);
      }, 4000);
      const texts = [...host().querySelectorAll("[data-testid='prompt-studio-row']")].map(
        (row) => row.textContent?.replace(/\s+/g, " ")
      );
      expect(texts.join(" ")).toContain("Alpha");
      expect(texts.join(" ")).toContain("Tickets");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-new"] button')!.click();
      await vi.waitFor(() => expect(transport["createPrompt"]).toHaveBeenCalledWith("default"));
    });

    it("creates a prompt with a generated name and the default messages and opens it [C76]", async () => {
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-new"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toMatch(
          /Prompt \d+/
        );
      }, 4000);
      expect(transport["createPrompt"]).toHaveBeenCalledWith("default");
      const created = fixture.componentInstance["prompt"]()!;
      expect(created.id).toMatch(/^created-\d+$/);
      expect(created.name).toMatch(/^Prompt \d+$/);
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        created.name
      );
      const roles = created.messages.map((message: { role: string }) => message.role);
      expect(roles).toEqual(["system", "user"]);
      for (const message of created.messages) {
        expect(message.blocks).toHaveLength(1);
        expect(message.blocks[0].kind).toBe("text");
      }
      const system = await blockEditor("sys-block");
      const user = await blockEditor("user-block");
      expect(system.state.doc.toString()).toBe("");
      expect(user.state.doc.toString()).toBe("");
    });

    it("reloads on a 409 stale revision and keeps the typed text in the field [C80]", async () => {
      await openAlpha();
      const user = await blockEditor("user-block");
      const system = await blockEditor("sys-block");
      setBlockText(user, "Typed while stale");
      const reloaded = {
        ...VIEW,
        name: "Reloaded",
        revision: 2,
        texts: { "sys-v1": "Server system", "user-v1": "Server user" },
      };
      transport["getPrompt"].mockResolvedValue(reloaded);
      transport["patchPrompt"]
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale"))
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale"));
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2);
        expect(host().querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        "Reloaded"
      );
      expect(user.state.doc.toString()).toBe("Typed while stale");
      expect(system.state.doc.toString()).toBe("Server system");
    });

    it("keeps the typed system text of a prompt on a 409 stale revision [C80]", async () => {
      await openAlpha();
      const system = await blockEditor("sys-block");
      const user = await blockEditor("user-block");
      setBlockText(system, "System typed");
      const reloaded = {
        ...VIEW,
        name: "Reloaded",
        revision: 2,
        texts: { "sys-v1": "Server system", "user-v1": "Server user" },
      };
      transport["getPrompt"].mockResolvedValue(reloaded);
      transport["patchPrompt"]
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale"))
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale"));
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2);
        expect(host().querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        "Reloaded"
      );
      expect(system.state.doc.toString()).toBe("System typed");
      expect(user.state.doc.toString()).toBe("Server user");
    });

    it("shows the new completion state from the update source PromptStudio without reload [C88]", async () => {
      await openAlpha();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-completion-c1"]')).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent).toContain(
        "Running"
      );
      expect(observed).toMatchObject({ name: "PromptStudio", id: "p1" });
      transport["listCompletions"].mockResolvedValueOnce({
        rows: [
          promptStudioCompletion({
            id: "c1",
            promptId: "p1",
            status: "done",
            output: "Answer ready",
          }),
        ],
        total: 1,
        costs: [],
      });
      observed!.changed();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          host().querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent
        ).toContain("Done");
      }, 4000);
      expect(
        host().querySelector('[data-testid="prompt-studio-completion-output"]')?.textContent
      ).toContain("Answer ready");
    });

    it("[C58] an update on the prompt item re-reads the completion and shows its evaluator result", async () => {
      await openAlpha();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-completion-c1"]')).not.toBeNull();
      }, 4000);
      const evaluation = (status: "running" | "passed") => ({
        evaluatorId: "ev-c58",
        versionId: "version-ev-c58-1",
        status,
        evaluatorName: "Says hello",
        kind: "text",
        configVersion: 1,
        config: { negate: false, mode: "contains", caseSensitive: true, text: "hello" },
        rule: 'contains "hello"',
      });
      const running = promptStudioCompletion({
        id: "c1",
        promptId: "p1",
        status: "done",
        output: "hello answer",
        evaluations: [evaluation("running")],
      });
      transport["listCompletions"].mockResolvedValueOnce({
        rows: [running],
        total: 1,
        costs: [],
      });
      observed!.changed();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          host()
            .querySelector('[data-testid="prompt-studio-completion-evaluation"]')
            ?.getAttribute("data-status")
        ).toBe("running");
      }, 4000);
      const passed = promptStudioCompletion({
        id: "c1",
        promptId: "p1",
        status: "done",
        output: "hello answer",
        evaluations: [evaluation("passed")],
      });
      transport["listCompletions"].mockResolvedValueOnce({
        rows: [passed],
        total: 1,
        costs: [],
      });
      observed!.changed();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          host()
            .querySelector('[data-testid="prompt-studio-completion-evaluation"]')
            ?.getAttribute("data-status")
        ).toBe("passed");
      }, 4000);
      expect(transport["listCompletions"].mock.calls.length).toBeGreaterThan(1);
    });

    it("[C48] an open page re-reads completions and ratings on a PromptStudio update without reload", async () => {
      await openAlpha();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-completion-c1"]')).not.toBeNull();
      }, 4000);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-variant-ratings-sys-v1"]')).toBeNull();
      }, 4000);
      const ratingCalls = transport["getRatings"].mock.calls.length;
      const listCalls = transport["listCompletions"].mock.calls.length;
      transport["getRatings"].mockResolvedValue({
        "sys-v1": { great: 1, good: 0, neutral: 0, bad: 0 },
      });
      observed!.changed();
      await vi.waitFor(() => {
        expect(transport["getRatings"].mock.calls.length).toBeGreaterThan(ratingCalls);
        expect(transport["listCompletions"].mock.calls.length).toBeGreaterThan(listCalls);
      }, 4000);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          host().querySelector('[data-testid="prompt-studio-variant-ratings-sys-v1"]')
        ).not.toBeNull();
      }, 4000);
    });
  });
});

describe("PromptStudioPage completion list controls", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioWorkspaceComponent>;
  let transport: FakePromptStudioTransport;

  const done = (
    id: string,
    overrides: Partial<PromptStudioCompletionView> = {}
  ): PromptStudioCompletionView =>
    promptStudioCompletion({
      id,
      promptId: "p1",
      status: "done",
      provider: "openai",
      model: "gpt-test",
      priceKnown: true,
      fragments: [
        {
          role: "user",
          blockId: "user-block",
          blockName: "User",
          refId: "user-v1",
          refName: "Variant 1",
          versionId: "ver-u",
          versionNumber: 1,
          text: "Hello",
        },
      ],
      refs: "user-v1",
      ...overrides,
    });

  const configure = (completions: PromptStudioCompletionView[], promptView = VIEW) => {
    transport = fakePromptStudioTransport({
      projects: [projectView({ id: "default", name: "Default", key: "DEF" })],
      prompts: {
        default: [
          promptStudioSummary({
            id: "p1",
            name: "Alpha",
            revision: 1,
            completionCount: completions.length,
          }),
        ],
      },
      promptViews: { p1: promptView },
      completions: { p1: completions },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioWorkspaceComponent, DcfHarnessPromptStudioRowComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [] } },
        { provide: HARNESS_UPDATES, useValue: { observe: () => () => undefined } },
      ],
    });
    NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
    translate();
  };

  const mount = (): void => {
    fixture = TestBed.createComponent(DcfHarnessPromptStudioWorkspaceComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  };

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const openAlpha = async (): Promise<void> => {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport["listPrompts"]).toHaveBeenCalledWith("default");
      expect(host().querySelectorAll("[data-testid='prompt-studio-row']").length).toBeGreaterThan(0);
    }, 4000);
    const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-title"]')).not.toBeNull();
    }, 4000);
  };

  const setup = async (
    completions: PromptStudioCompletionView[],
    promptView = VIEW
  ): Promise<void> => {
    localStorage.clear();
    configure(completions, promptView);
    mount();
    await openAlpha();
  };

  const press = (selector: string): void => {
    const element = document.querySelector<HTMLElement>(selector)!;
    (element.querySelector<HTMLButtonElement>("button") ?? element).click();
    fixture.detectChanges();
  };

  const cardIds = (): string[] =>
    [...host().querySelectorAll<HTMLElement>('[data-testid^="prompt-studio-completion-"][data-status]')]
      .map((card) => card.dataset["testid"] ?? "")
      .filter((id) => /^prompt-studio-completion-c/.test(id))
      .map((id) => id.replace("prompt-studio-completion-", ""));

  const waitCards = (expected: string[]): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      expect(cardIds().sort()).toEqual([...expected].sort());
    }, 4000);

  const SEED = () => [
    done("c1", {
      output: "Alpha needle here",
      rating: "great",
      refs: "user-v1|sys-v1",
      createdAt: 4,
    }),
    done("c2", {
      output: "Beta answer",
      rating: "good",
      refs: "sys-v1",
      createdAt: 3,
    }),
    done("c3", {
      output: "Another Needle",
      refs: "user-v1",
      createdAt: 2,
    }),
    done("c4", {
      output: "Archived needle",
      rating: "bad",
      refs: "user-v1",
      createdAt: 1,
      archivedAt: 1_700_000_500_000,
    }),
  ];

  afterEach(() => {
    fixture?.destroy();
    localStorage.clear();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("[C9] rating a completion on the open page re-reads the ratings and redraws the bars without a reload", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector('[data-testid="prompt-studio-variant-ratings-user-v1"]')
      ).not.toBeNull();
    }, 4000);
    const calls = transport["getRatings"].mock.calls.length;
    press('[data-testid="prompt-studio-completion-c1"] [data-testid="prompt-studio-rating-good"] button');
    await vi.waitFor(() => {
      expect(transport["patchCompletion"]).toHaveBeenCalledWith("c1", { rating: "good" });
      expect(transport["getRatings"].mock.calls.length).toBeGreaterThan(calls);
    }, 4000);
    await vi.waitFor(() => {
      fixture.detectChanges();
      const good = host().querySelector<HTMLElement>(
        '[data-testid="prompt-studio-variant-rating-user-v1-good"]'
      );
      expect(good?.style.width).toBe(`${(2 / 3) * 100}%`);
      expect(
        host().querySelector('[data-testid="prompt-studio-variant-rating-user-v1-great"]')
      ).toBeNull();
    }, 4000);
  });

  it("[C26] typing in the completions search field lists only completions whose output contains the text, ignoring case", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-completions-search"] input'
    )!;
    input.value = "needle";
    input.dispatchEvent(new Event("input"));
    await vi.waitFor(() =>
      expect(transport["listCompletions"]).toHaveBeenCalledWith("p1", 1, 20, { search: "needle" })
    );
    await waitCards(["c1", "c3"]);
  });

  it("[C27] the grade filter chooses one or more grades and lists only completions with one of the chosen grades", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    press('[data-testid="prompt-studio-grade-filter-great"]');
    await vi.waitFor(() =>
      expect(transport["listCompletions"]).toHaveBeenCalledWith("p1", 1, 20, { rating: ["great"] })
    );
    await waitCards(["c1"]);
    press('[data-testid="prompt-studio-grade-filter-good"]');
    await vi.waitFor(() =>
      expect(transport["listCompletions"]).toHaveBeenCalledWith("p1", 1, 20, {
        rating: ["great", "good"],
      })
    );
    await waitCards(["c1", "c2"]);
  });

  it("[C28] pressing the highlight control of a block filters by its active ref and pressing it again lists all", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector('[data-testid="prompt-studio-block-highlight-user-block"]')
      ).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-block-highlight-user-block"]');
    await vi.waitFor(() =>
      expect(transport["listCompletions"]).toHaveBeenCalledWith("p1", 1, 20, { ref: "user-v1" })
    );
    await waitCards(["c1", "c3"]);
    press('[data-testid="prompt-studio-block-highlight-user-block"]');
    await waitCards(["c1", "c2", "c3"]);
  });

  it("[C29] applies search, grade filter, highlight and archive view together, pages by 20 and shows the total", async () => {
    const archived = Array.from({ length: 25 }, (_, index) =>
      done(`c${String(index + 1).padStart(2, "0")}`, {
        output: `Archived needle ${index + 1}`,
        rating: "great",
        refs: "user-v1",
        createdAt: 100 - index,
        archivedAt: 1_700_000_500_000 + index,
      })
    );
    archived.push(done("c90", { output: "Archived needle other", rating: "good", archivedAt: 1_700_000_600_000 }));
    archived.push(done("c91", { output: "Active needle", rating: "great" }));
    await setup(archived);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-archive-view"]')).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-archive-view"]');
    press('[data-testid="prompt-studio-grade-filter-great"]');
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-completions-search"] input'
    )!;
    input.value = "needle";
    input.dispatchEvent(new Event("input"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector('[data-testid="prompt-studio-block-highlight-user-block"]')
      ).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-block-highlight-user-block"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelectorAll('[data-testid^="prompt-studio-completion-c"][data-status]').length).toBe(20);
    }, 4000);
    expect(transport["listCompletions"]).toHaveBeenLastCalledWith("p1", 1, 20, {
      rating: ["great"],
      search: "needle",
      ref: "user-v1",
      archived: true,
    });
    expect(
      host().querySelector('[data-testid="prompt-studio-completions-total"]')?.textContent?.trim()
    ).toBe("25 completions");
    expect(host().querySelector('[data-testid="prompt-studio-pager-page"]')?.textContent).toContain(
      "Page 1 of 2"
    );
    press('[data-testid="prompt-studio-pager-older"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelectorAll('[data-testid^="prompt-studio-completion-c"][data-status]').length).toBe(5);
    }, 4000);
    expect(transport["listCompletions"]).toHaveBeenLastCalledWith("p1", 2, 20, {
      rating: ["great"],
      search: "needle",
      ref: "user-v1",
      archived: true,
    });
    expect(host().querySelector('[data-testid="prompt-studio-pager-page"]')?.textContent).toContain(
      "Page 2 of 2"
    );
  });

  it("[C30] shows No completions yet with none, and a no-match message with a clear-filters control that resets everything", async () => {
    localStorage.clear();
    configure([]);
    mount();
    await openAlpha();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-no-completions"]')?.textContent).toContain(
        "No completions yet"
      );
    }, 4000);
    fixture.destroy();
    document.body.replaceChildren();
    TestBed.resetTestingModule();

    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-completions-search"] input'
    )!;
    input.value = "does-not-exist";
    input.dispatchEvent(new Event("input"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-no-match"]')).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-grade-filter-great"]');
    press('[data-testid="prompt-studio-archive-view"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector('[data-testid="prompt-studio-block-highlight-user-block"]')
      ).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-block-highlight-user-block"]');
    press('[data-testid="prompt-studio-clear-filters"]');
    await waitCards(["c1", "c2", "c3"]);
    expect(
      host().querySelector<HTMLInputElement>('[data-testid="prompt-studio-completions-search"] input')?.value
    ).toBe("");
    const pressed = (testid: string): string | null => {
      const element = host().querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
      const control = element.querySelector<HTMLElement>("button, [aria-pressed]") ?? element;
      return control.getAttribute("aria-pressed");
    };
    expect(pressed("prompt-studio-grade-filter-great")).toBe("false");
    expect(pressed("prompt-studio-archive-view")).toBe("false");
    expect(pressed("prompt-studio-block-highlight-user-block")).toBe("false");
  });

  it("[finding 1] drops a late list answer of an earlier search", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    const first = deferred<any>();
    const second = deferred<any>();
    transport["listCompletions"]
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-completions-search"] input'
    )!;
    input.value = "about";
    input.dispatchEvent(new Event("input"));
    await vi.waitFor(() =>
      expect(transport["listCompletions"]).toHaveBeenCalledWith("p1", 1, 20, { search: "about" })
    );
    input.value = "about bananas";
    input.dispatchEvent(new Event("input"));
    await vi.waitFor(() =>
      expect(transport["listCompletions"]).toHaveBeenCalledWith("p1", 1, 20, {
        search: "about bananas",
      })
    );
    second.resolve({
      rows: [done("c1", { output: "About bananas", createdAt: 4 })],
      total: 1,
      allTotal: 4,
      costs: [],
      unpricedCount: 0,
    });
    await waitCards(["c1"]);
    first.resolve({
      rows: [done("c2", { createdAt: 3 }), done("c3", { createdAt: 2 })],
      total: 2,
      allTotal: 4,
      costs: [],
      unpricedCount: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    fixture.detectChanges();
    expect(cardIds()).toEqual(["c1"]);
    expect(
      host().querySelector('[data-testid="prompt-studio-completions-total"]')?.textContent?.trim()
    ).toBe("1 completions");
  });

  it("[finding 2] emptying the last page reloads the last page that still has completions", async () => {
    const rows = Array.from({ length: 21 }, (_, index) =>
      done(`c${String(index + 1).padStart(2, "0")}`, {
        output: `Answer ${index + 1}`,
        createdAt: 100 - index,
      })
    );
    await setup(rows);
    await waitCards(rows.slice(0, 20).map((row) => row.id));
    press('[data-testid="prompt-studio-pager-older"]');
    await waitCards(["c21"]);
    press('[data-testid="prompt-studio-completion-c21"] [data-testid="prompt-studio-completion-archive"]');
    await vi.waitFor(() =>
      expect(transport["patchCompletion"]).toHaveBeenCalledWith("c21", { archived: true })
    );
    await waitCards(rows.slice(0, 20).map((row) => row.id));
    expect(host().querySelector('[data-testid="prompt-studio-no-match"]')).toBeNull();
    expect(host().querySelector('[data-testid="prompt-studio-pager"]')).toBeNull();
    expect(
      host().querySelector('[data-testid="prompt-studio-completions-total"]')?.textContent?.trim()
    ).toBe("20 completions");
  });

  it("[finding 5] clears the highlight when the block's active variant changes", async () => {
    const view = promptStudioPrompt({
      id: "p1",
      name: "Alpha",
      revision: 1,
      texts: {
        "sys-v1": "System text",
        "user-v1": "User text",
        "user-v2": "Other text",
      },
      versions: { "sys-v1": 1, "user-v1": 1, "user-v2": 1 },
      messages: [
        {
          role: "system",
          blocks: [
            {
              id: "sys-block",
              kind: "text",
              muted: false,
              activeId: "sys-v1",
              variants: [{ id: "sys-v1" }],
            },
          ],
        },
        {
          role: "user",
          blocks: [
            {
              id: "user-block",
              kind: "text",
              muted: false,
              activeId: "user-v1",
              variants: [{ id: "user-v1" }, { id: "user-v2" }],
            },
          ],
        },
      ],
    });
    await setup(SEED(), view);
    await waitCards(["c1", "c2", "c3"]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector('[data-testid="prompt-studio-variant-user-v2"]')
      ).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-block-highlight-user-block"]');
    await vi.waitFor(() =>
      expect(transport["listCompletions"]).toHaveBeenCalledWith("p1", 1, 20, { ref: "user-v1" })
    );
    await waitCards(["c1", "c3"]);
    press('[data-testid="prompt-studio-variant-user-v2"]');
    await vi.waitFor(() => {
      const list = transport["listCompletions"].mock.calls;
      const last = list[list.length - 1];
      expect(last).toEqual(["p1", 1, 20]);
    }, 4000);
    await waitCards(["c1", "c2", "c3"]);
    fixture.detectChanges();
    const highlight = host().querySelector<HTMLElement>(
      '[data-testid="prompt-studio-block-highlight-user-block"]'
    )!;
    const control = highlight.querySelector<HTMLElement>("button, [aria-pressed]") ?? highlight;
    expect(control.getAttribute("aria-pressed")).toBe("false");
  });

  it("[finding 7] says every completion is archived and points to the archive view", async () => {
    await setup([
      done("c4", {
        output: "Archived needle",
        rating: "bad",
        refs: "user-v1",
        createdAt: 1,
        archivedAt: 1_700_000_500_000,
      }),
    ]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-all-archived"]')?.textContent).toContain(
        "Every completion is archived."
      );
    }, 4000);
    expect(host().querySelector('[data-testid="prompt-studio-no-match"]')).toBeNull();
    press('[data-testid="prompt-studio-show-archived"]');
    await waitCards(["c4"]);
  });

  it("[C31] list mode control offers Minimal, Details and Details + Fragments and draws each", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    const card = () => host().querySelector<HTMLElement>('[data-testid="prompt-studio-completion-c1"]')!;
    expect(card().dataset["mode"]).toBe("details");
    expect(card().querySelector('[data-testid="prompt-studio-completion-body"]')).not.toBeNull();
    expect(card().querySelector('[data-testid="prompt-studio-fragments"]')).toBeNull();

    press('[data-testid="prompt-studio-mode-minimal"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(card().dataset["mode"]).toBe("minimal");
      expect(card().querySelector('[data-testid="prompt-studio-completion-minimal"]')).not.toBeNull();
      expect(card().querySelector('[data-testid="prompt-studio-completion-footer"]')).toBeNull();
    }, 4000);

    press('[data-testid="prompt-studio-mode-details-fragments"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(card().dataset["mode"]).toBe("details-fragments");
      expect(card().querySelector('[data-testid="prompt-studio-completion-minimal"]')).toBeNull();
      expect(card().querySelector('[data-testid="prompt-studio-fragments"]')).not.toBeNull();
    }, 4000);

    press('[data-testid="prompt-studio-mode-details"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(card().dataset["mode"]).toBe("details");
      expect(card().querySelector('[data-testid="prompt-studio-completion-body"]')).not.toBeNull();
      expect(card().querySelector('[data-testid="prompt-studio-fragments"]')).toBeNull();
    }, 4000);
  });

  it("[C33] the chosen list mode and format survive a reload in this browser", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    press('[data-testid="prompt-studio-mode-minimal"]');
    press('[data-testid="prompt-studio-format-markdown"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(localStorage.getItem("dcf-harness.prompt-studio.completion-mode")).toBe("minimal");
      expect(localStorage.getItem("dcf-harness.prompt-studio.completion-format")).toBe("markdown");
    });
    fixture.destroy();
    document.body.replaceChildren();
    mount();
    await openAlpha();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const card = host().querySelector<HTMLElement>('[data-testid="prompt-studio-completion-c1"]');
      expect(card?.dataset["mode"]).toBe("minimal");
      expect(card?.dataset["format"]).toBe("markdown");
    }, 4000);
  });

  it("[C42] archiving removes the card from the active list and shows it in the archive view, restoring returns it", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    press('[data-testid="prompt-studio-completion-c1"] [data-testid="prompt-studio-completion-archive"]');
    await vi.waitFor(() =>
      expect(transport["patchCompletion"]).toHaveBeenCalledWith("c1", { archived: true })
    );
    await waitCards(["c2", "c3"]);
    press('[data-testid="prompt-studio-archive-view"]');
    await waitCards(["c1", "c4"]);
    expect(
      host().querySelector('[data-testid="prompt-studio-completion-c1"] [data-testid="prompt-studio-completion-restore"]')
    ).not.toBeNull();
    press('[data-testid="prompt-studio-completion-c1"] [data-testid="prompt-studio-completion-restore"]');
    await vi.waitFor(() =>
      expect(transport["patchCompletion"]).toHaveBeenCalledWith("c1", { archived: false })
    );
    await waitCards(["c4"]);
    press('[data-testid="prompt-studio-archive-view"]');
    await waitCards(["c1", "c2", "c3"]);
  });

  it("[C44] deleting one completion asks confirmation, cancels without DELETE, confirms and removes it", async () => {
    await setup(SEED());
    await waitCards(["c1", "c2", "c3"]);
    press('[data-testid="prompt-studio-completion-c2"] [data-testid="prompt-studio-completion-delete"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        document.body.querySelector('[data-testid="prompt-studio-delete-completion-modal"]')
      ).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-delete-completion-cancel"]');
    expect(transport["deleteCompletion"]).not.toHaveBeenCalled();
    await waitCards(["c1", "c2", "c3"]);
    press('[data-testid="prompt-studio-completion-c2"] [data-testid="prompt-studio-completion-delete"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        document.body.querySelector('[data-testid="prompt-studio-delete-completion-confirm"]')
      ).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-delete-completion-confirm"]');
    await vi.waitFor(() => expect(transport["deleteCompletion"]).toHaveBeenCalledWith("c2"));
    await waitCards(["c1", "c3"]);
  });

  it("[C44] a 409 on deleting one completion keeps the card and shows the error", async () => {
    await setup([done("c1", { output: "A" }), done("cRun", { status: "running", output: "" })]);
    await waitCards(["c1", "cRun"]);
    press('[data-testid="prompt-studio-completion-cRun"] [data-testid="prompt-studio-completion-delete"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        document.body.querySelector('[data-testid="prompt-studio-delete-completion-confirm"]')
      ).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-delete-completion-confirm"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-action-error"]')?.textContent).toContain(
        "running"
      );
    }, 4000);
    await waitCards(["c1", "cRun"]);
  });

  it("[C44] deleting all completions asks confirmation, cancels and confirms; a 409 keeps them and shows the error", async () => {
    await setup([done("c1", { output: "A" }), done("cRun", { status: "running", output: "" })]);
    await waitCards(["c1", "cRun"]);
    press('[data-testid="prompt-studio-delete-all"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.body.querySelector('[data-testid="prompt-studio-delete-all-confirm"]')).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-delete-all-cancel"]');
    expect(transport["deletePromptCompletions"]).not.toHaveBeenCalled();
    await waitCards(["c1", "cRun"]);
    press('[data-testid="prompt-studio-delete-all"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.body.querySelector('[data-testid="prompt-studio-delete-all-confirm"]')).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-delete-all-confirm"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-action-error"]')?.textContent).toContain(
        "queued or running"
      );
    }, 4000);
    await waitCards(["c1", "cRun"]);
    fixture.destroy();
    document.body.replaceChildren();
    TestBed.resetTestingModule();

    await setup([done("c1", { output: "A" }), done("c2", { output: "B" })]);
    await waitCards(["c1", "c2"]);
    press('[data-testid="prompt-studio-delete-all"]');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.body.querySelector('[data-testid="prompt-studio-delete-all-confirm"]')).not.toBeNull();
    }, 4000);
    press('[data-testid="prompt-studio-delete-all-confirm"]');
    await vi.waitFor(() =>
      expect(transport["deletePromptCompletions"]).toHaveBeenCalledWith("p1")
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-no-completions"]')).not.toBeNull();
    }, 4000);
    await waitCards([]);
  });
});
