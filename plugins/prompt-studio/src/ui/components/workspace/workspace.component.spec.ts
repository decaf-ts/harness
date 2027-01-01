/**
 * @module harness-prompt-studio/ui/components/workspace/spec
 * @summary Workspace of Prompt Studio: loads the project lists, starts a completion and keeps the
 * typed text when the server refuses a stale save.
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
import { PromptStudioRequestError } from "../../transport/client";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import type { FakePromptStudioTransport } from "../../testing/fake-transport";
import {
  fakePromptStudioTransport,
  projectView,
  promptStudioCompletion,
  promptStudioPrompt,
  promptStudioSummary,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioRowComponent } from "../row/row.component";
import {
  PROMPT_STUDIO_BACKUP_PREFIX,
  promptBackupKey,
  writePromptBackup,
} from "./backup";
import { DcfHarnessPromptStudioWorkspaceComponent } from "./workspace.component";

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

const VIEW = promptStudioPrompt({
  id: "p1",
  name: "Alpha",
  revision: 1,
  texts: { "sys-v1": "System text", "user-v1": "User text" },
});

let fixture: ComponentFixture<DcfHarnessPromptStudioWorkspaceComponent>;
let transport: FakePromptStudioTransport;
let observed: { name: string; id: string; changed: (data?: unknown) => void } | null;

interface IMountOptions {
  routePrompt?: string;
  prompts?: ReturnType<typeof promptStudioSummary>[];
  promptViews?: Record<string, ReturnType<typeof promptStudioPrompt>>;
  projectVariables?: Record<string, Record<string, string>>;
  fakeRouter?: { url: string; events: Subject<NavigationEnd> };
  /** Reuse an existing fake transport (simulates a reload over the same server store). */
  transport?: FakePromptStudioTransport;
}

let routerNavigate: ReturnType<typeof vi.spyOn>;

async function blockView(blockId = "user-block"): Promise<EditorView> {
  await vi.waitFor(() => {
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector(`[data-testid="prompt-studio-block-editor-${blockId}"] .cm-editor`)
    ).not.toBeNull();
  }, 4000);
  return blockViewSync(blockId);
}

function blockViewSync(blockId = "user-block"): EditorView {
  const host = fixture.nativeElement as HTMLElement;
  return EditorView.findFromDOM(
    host.querySelector(
      `[data-testid="prompt-studio-block-editor-${blockId}"] .cm-editor`
    ) as HTMLElement
  )!;
}

function setBlockText(view: EditorView, text: string): void {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  fixture.detectChanges();
}

function pressKey(view: EditorView, key: string, init: KeyboardEventInit = {}): void {
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })
  );
}

function blurEditor(view: EditorView): void {
  view.contentDOM.dispatchEvent(new FocusEvent("blur"));
}

interface IStoredBackup {
  key: string;
  promptId: string;
  writerId: string;
  baseRevision: number;
  base: {
    messages: unknown[];
    texts: Record<string, string>;
    variables: Record<string, string>;
  };
  local: {
    messages: unknown[];
    texts: Record<string, string>;
    variables: Record<string, string>;
  };
}

function storedBackups(promptId = "p1"): IStoredBackup[] {
  const rows: IStoredBackup[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index)!;
    if (!key.startsWith(PROMPT_STUDIO_BACKUP_PREFIX)) continue;
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as IStoredBackup;
      if (parsed.promptId === promptId) rows.push({ ...parsed, key });
    } catch {
      // An unreadable entry is ignored.
    }
  }
  return rows;
}

async function mount(options: IMountOptions = {}): Promise<void> {
  transport =
    options.transport ??
    fakePromptStudioTransport({
      projects: [projectView()],
      prompts: {
        default:
          options.prompts ?? [
            promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
          ],
      },
      datasets: {},
      promptViews: options.promptViews ?? { p1: VIEW },
      ...(options.projectVariables ? { projectVariables: options.projectVariables } : {}),
      completions: {
        p1: [promptStudioCompletion({ id: "c1", promptId: "p1", status: "running" })],
      },
    });
  const routePrompt = options.routePrompt ?? null;
  const fake = options.fakeRouter;
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioWorkspaceComponent, DcfHarnessPromptStudioRowComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [] } },
      ...(fake
        ? [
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
          ]
        : []),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: { get: (key: string) => (key === "promptId" ? routePrompt : null) },
          },
        },
      },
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
  routerNavigate = fake
    ? (TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.spyOn>)
    : vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
  translate();
  fixture = TestBed.createComponent(DcfHarnessPromptStudioWorkspaceComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(transport["listPrompts"]).toHaveBeenCalledWith("default");
  }, 4000);
}

beforeEach(async () => {
  observed = null;
  localStorage.clear();
  await mount();
});

afterEach(() => {
  fixture?.destroy();
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessPromptStudioWorkspaceComponent", () => {
  it("opens a prompt, follows the update source and shows the new completion state", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-completion-c1"]')).not.toBeNull();
    }, 4000);
    expect(host.querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent).toContain(
      "Running"
    );
    expect(observed).toMatchObject({ name: "PromptStudio", id: "p1" });
    transport["listCompletions"].mockResolvedValueOnce({
      rows: [
        promptStudioCompletion({
          id: "c1",
          promptId: "p1",
          status: "done",
          output: "Finished output",
        }),
      ],
      total: 1,
      costs: [],
    });
    observed!.changed();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host.querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent
      ).toContain("Done");
    }, 4000);
    expect(host.querySelector('[data-testid="prompt-studio-completion-output"]')?.textContent).toContain(
      "Finished output"
    );
  });

  it("saves the typed text before generating", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    const view = await blockView();
    setBlockText(view, "Typed before generating");
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-generate"] button')!.click();
    await vi.waitFor(() => expect(transport["generate"]).toHaveBeenCalledWith("p1"), 4000);
    expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
    const patch = transport["patchPrompt"].mock.calls[0][1] as {
      texts: Record<string, string>;
    };
    expect(patch.texts["user-v1"]).toBe("Typed before generating");
    expect(transport["patchPrompt"].mock.invocationCallOrder[0]).toBeLessThan(
      transport["generate"].mock.invocationCallOrder[0]
    );
  });

  it("does not generate when the save before generating hits a stale revision", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    const view = await blockView();
    setBlockText(view, "Typed before generating");
    transport["getPrompt"].mockResolvedValue({ ...VIEW, revision: 2 });
    transport["patchPrompt"]
      .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"))
      .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"));
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-generate"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
    }, 4000);
    expect(transport["generate"]).not.toHaveBeenCalled();
  });

  it("keeps the typed text when the prompt menu reloads the open prompt", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    const view = await blockView();
    setBlockText(view, "Typed before rename");
    transport["getPrompt"].mockResolvedValueOnce({
      ...VIEW,
      name: "Renamed",
      revision: 2,
      texts: { "sys-v1": "Server system", "user-v1": "Server user" },
    });
    fixture.componentInstance["handleChanged"]();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        "Renamed"
      );
    }, 4000);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(blockViewSync("user-block").state.doc.toString()).toBe("Typed before rename");
      expect(blockViewSync("sys-block").state.doc.toString()).toBe("Server system");
    }, 4000);
  });

  it("pages completions 20 at a time and shows the server cost total", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-completion-c1"]')).not.toBeNull();
    }, 4000);
    const rows = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) =>
        promptStudioCompletion({
          id: `c-${from + index}`,
          promptId: "p1",
          status: "done",
          cost: 0.01,
          currency: "USD",
        })
      );
    transport["listCompletions"].mockImplementation(async (_id: string, page = 1) =>
      page === 1
        ? { rows: rows(1, 20), total: 45, costs: [{ currency: "USD", cost: 1.5 }], unpricedCount: 7 }
        : { rows: rows(21, 20), total: 45, costs: [{ currency: "USD", cost: 1.5 }], unpricedCount: 7 }
    );
    observed!.changed();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-pager-older"]')).not.toBeNull();
    }, 4000);
    expect(transport["listCompletions"]).toHaveBeenLastCalledWith("p1", 1, 20);
    expect(fixture.componentInstance["costs"]()).toEqual([{ currency: "USD", amount: 1.5 }]);
    expect(fixture.componentInstance["unpricedCount"]()).toBe(7);
    expect(host.querySelector('[data-testid="prompt-studio-pager-page"]')?.textContent).toContain("1");
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-pager-older"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport["listCompletions"]).toHaveBeenLastCalledWith("p1", 2, 20);
      expect(host.querySelector('[data-testid="prompt-studio-completion-c-21"]')).not.toBeNull();
    }, 4000);
    expect(host.querySelector('[data-testid="prompt-studio-pager-page"]')?.textContent).toContain("2");
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-pager-newer"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport["listCompletions"]).toHaveBeenLastCalledWith("p1", 1, 20);
    }, 4000);
  });

  it("cancels a running completion from its card and reloads the list", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-completion-c1"]')).not.toBeNull();
    }, 4000);
    const before = transport["listCompletions"].mock.calls.length;
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-completion-c1"] [data-testid="prompt-studio-completion-cancel"] button'
      )!
      .click();
    await vi.waitFor(() => {
      expect(transport["cancelCompletion"]).toHaveBeenCalledWith("c1");
      expect(transport["listCompletions"].mock.calls.length).toBeGreaterThan(before);
    }, 4000);
  });

  it("starts a completion and reloads the list", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-generate"]')).not.toBeNull();
    }, 4000);
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-generate"] button')!.click();
    await vi.waitFor(() =>
      expect(transport["generate"]).toHaveBeenCalledWith("p1")
    );
  });

  it("reloads on a 409 stale revision, keeps the typed text and retries the save once", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    const view = await blockView();
    setBlockText(view, "My typed text");
    const reloaded = {
      ...VIEW,
      name: "Reloaded name",
      revision: 2,
      texts: { "sys-v1": "Server changed system", "user-v1": "Server user" },
    };
    transport["getPrompt"].mockResolvedValueOnce(reloaded);
    let releaseRetry!: () => void;
    const retryGate = new Promise<void>((resolve) => (releaseRetry = resolve));
    transport["patchPrompt"]
      .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"))
      .mockImplementation(async (_id: string, patch: Record<string, unknown>) => {
        await retryGate;
        return {
          ...reloaded,
          revision: 3,
          messages: (patch["messages"] as never) ?? reloaded.messages,
          texts: (patch["texts"] as never) ?? reloaded.texts,
        };
      });
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
    }, 4000);
    expect(host.querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
      "Reloaded name"
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(blockViewSync("user-block").state.doc.toString()).toBe("My typed text");
      expect(blockViewSync("sys-block").state.doc.toString()).toBe("Server changed system");
    }, 4000);
    await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2), 4000);
    const retried = transport["patchPrompt"].mock.calls[1][1] as {
      texts: Record<string, string>;
      revision: number;
    };
    expect(retried.revision).toBe(2);
    expect(retried.texts["user-v1"]).toBe("My typed text");
    expect(retried.texts["sys-v1"]).toBe("Server changed system");
    releaseRetry();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.componentInstance["saving"]()).toBe(false);
      expect(host.querySelector('[data-testid="prompt-studio-stale"]')).toBeNull();
    }, 4000);
  });

  it("adds a system block, types its text and stores the messages and texts", async () => {
    transport["getPrompt"].mockResolvedValueOnce({
      ...VIEW,
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "user-block",
              kind: "text",
              muted: false,
              activeId: "user-v1",
              variants: [{ id: "user-v1" }],
            },
          ],
        },
      ],
      texts: { "user-v1": "User text" },
    });
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-message-blocks-system"]')).not.toBeNull();
    }, 4000);
    const systemMessage = host.querySelector('[data-testid="prompt-studio-message-system"]')!;
    systemMessage.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-add-block"] button')!.click();
    fixture.detectChanges();
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-text"]')!.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host.querySelector(
          '[data-testid="prompt-studio-message-blocks-system"] [data-testid^="prompt-studio-block-editor-"] .cm-editor'
        )
      ).not.toBeNull();
    }, 4000);
    const editorHost = host.querySelector(
      '[data-testid="prompt-studio-message-blocks-system"] [data-testid^="prompt-studio-block-editor-"] .cm-editor'
    ) as HTMLElement;
    const view = EditorView.findFromDOM(editorHost)!;
    // The structural change saves by itself, before any text is typed (finding F2).
    await vi.waitFor(() => {
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
    });
    const structural = transport["patchPrompt"].mock.calls[0][1] as {
      messages: { role: string; blocks: { activeId: string }[] }[];
      texts: Record<string, string>;
    };
    expect(structural.messages[0].role).toBe("system");
    expect(structural.messages[0].blocks).toHaveLength(1);
    const variantId = structural.messages[0].blocks[0].activeId;
    expect(structural.texts[variantId]).toBe("");
    setBlockText(view, "System typed");
    await vi.waitFor(() => {
      fixture.detectChanges();
      const save = host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!;
      expect(save.disabled).toBe(false);
    }, 4000);
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
    await vi.waitFor(() => {
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2);
    });
    const patch = transport["patchPrompt"].mock.calls[1][1] as {
      messages: { role: string; blocks: { activeId: string }[] }[];
      texts: Record<string, string>;
    };
    expect(patch.messages[0].role).toBe("system");
    expect(patch.messages[0].blocks).toHaveLength(1);
    expect(patch.texts[variantId]).toBe("System typed");
  });

  describe("acceptance fixes", () => {
    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const openRow = async (name: string): Promise<void> => {
      const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
        (entry) => entry.textContent?.includes(name)
      )!;
      row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(name);
      }, 4000);
    };
    const userField = (): EditorView => blockViewSync("user-block");
    const userText = (): string => userField().state.doc.toString();
    const typeUser = async (value: string): Promise<void> => {
      const view = await blockView("user-block");
      setBlockText(view, value);
    };

    it("serializes rapid parameter saves with the latest revision and stores the final value [finding 1]", async () => {
      await openRow("Alpha");
      const promptReads = transport["getPrompt"].mock.calls.length;
      let serverRevision = 1;
      let storedParams: Record<string, unknown> = {};
      transport["patchPrompt"].mockImplementation(async (_id: string, patch: Record<string, unknown>) => {
        const revision = patch["revision"] as number;
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (revision !== serverRevision) {
          throw new PromptStudioRequestError(409, "stale revision");
        }
        serverRevision += 1;
        storedParams = { ...((patch["params"] as Record<string, unknown>) ?? {}) };
        return { ...VIEW, revision: serverRevision, params: storedParams as never };
      });
      const instance = fixture.componentInstance as unknown as {
        handleParamsChange(change: { key: string; value: unknown }): Promise<void>;
      };
      // Typing 4096 fast: one PATCH per keystroke with the same revision before the fix.
      await Promise.all(
        ["4", "40", "409", "4096"].map((digits) =>
          instance.handleParamsChange({ key: "maxTokens", value: Number(digits) })
        )
      );
      fixture.detectChanges();
      expect(storedParams).toEqual({ maxTokens: 4096 });
      expect(host().querySelector('[data-testid="prompt-studio-stale"]')).toBeNull();
      expect(fixture.componentInstance["prompt"]()?.params).toEqual({ maxTokens: 4096 });
      expect(transport["getPrompt"].mock.calls.length).toBe(promptReads);
    });

    it("keeps text typed while a save is in flight and stores the final text [finding 2a]", async () => {
      await openRow("Alpha");
      await typeUser("First");
      let resolvePatch: ((view: unknown) => void) | null = null;
      transport["patchPrompt"].mockImplementationOnce(
        (_id: string, patch: Record<string, unknown>) =>
          new Promise((resolve) => {
            resolvePatch = () => resolve({ ...VIEW, revision: 2, texts: patch["texts"] });
          })
      );
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1), 4000);
      await typeUser("First and more");
      resolvePatch!({});
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.disabled).toBe(false);
      }, 4000);
      expect(userText()).toBe("First and more");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2), 4000);
      const second = transport["patchPrompt"].mock.calls[1][1] as {
        texts: Record<string, string>;
        revision: number;
      };
      expect(second.texts["user-v1"]).toBe("First and more");
      expect(second.revision).toBe(2);
    });

    it("keeps a text reverted while its save is in flight and stores the final text [fix2]", async () => {
      await openRow("Alpha");
      await typeUser("First");
      let resolvePatch: ((view: unknown) => void) | null = null;
      transport["patchPrompt"].mockImplementationOnce(
        (_id: string, patch: Record<string, unknown>) =>
          new Promise((resolve) => {
            resolvePatch = () => resolve({ ...VIEW, revision: 2, texts: patch["texts"] });
          })
      );
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1), 4000);
      // Typed back to the stored text while "First" is still being sent: it stays dirty.
      await typeUser("User text");
      resolvePatch!({});
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.disabled).toBe(false);
      }, 4000);
      expect(userText()).toBe("User text");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2), 4000);
      const second = transport["patchPrompt"].mock.calls[1][1] as {
        texts: Record<string, string>;
        revision: number;
      };
      expect(second.texts["user-v1"]).toBe("User text");
      expect(second.revision).toBe(2);
    });

    it("saves typed text before opening another prompt and shows it again on return [finding 2b]", async () => {
      const beta = promptStudioPrompt({
        id: "p2",
        name: "Beta",
        revision: 1,
        texts: { "sys-v1": "Beta system", "user-v1": "Beta user" },
      });
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({
        prompts: [
          promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
          promptStudioSummary({ id: "p2", name: "Beta", revision: 1, completionCount: 0 }),
        ],
        promptViews: { p1: VIEW, p2: beta },
      });
      await openRow("Alpha");
      await typeUser("Typed before switch");
      await openRow("Beta");
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
      const patch = transport["patchPrompt"].mock.calls[0][1] as { texts: Record<string, string> };
      expect(patch.texts["user-v1"]).toBe("Typed before switch");
      await openRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userText()).toBe("Typed before switch");
      }, 4000);
    });

    it("puts the open prompt in the address and keeps it when the route carries it [finding 2c]", async () => {
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount();
      await openRow("Alpha");
      expect(routerNavigate).toHaveBeenCalledWith(["/studio/prompts", "p1"]);

      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({ routePrompt: "p1" });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Alpha");
      }, 4000);
      expect(routerNavigate).not.toHaveBeenCalled();
    });

    it("shows a not-found state for an unknown prompt with the default project loaded [finding 6]", async () => {
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({ routePrompt: "missing" });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-not-found"]')).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-not-found"]')?.textContent).toContain(
        "Prompt not found"
      );
      expect(host().querySelector('[data-testid="prompt-studio-title"]')).toBeNull();
      expect(transport["listPrompts"]).toHaveBeenCalledWith("default");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(transport["listDatasets"]).toHaveBeenCalledWith("default");
      }, 4000);
      expect(host().textContent).toContain("Alpha");
    });

    it("refreshes the side-menu completion count after Generate [finding 8]", async () => {
      await openRow("Alpha");
      const alphaCount = (): string =>
        [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")]
          .find((entry) => entry.textContent?.includes("Alpha"))
          ?.querySelector("[data-slot='row-count']")?.textContent?.trim() ?? "";
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(alphaCount()).toContain("1 completions");
      }, 4000);
      transport["listCompletions"].mockResolvedValueOnce({
        rows: [
          promptStudioCompletion({ id: "c-new", promptId: "p1", status: "queued" }),
          promptStudioCompletion({ id: "c1", promptId: "p1", status: "running" }),
        ],
        total: 2,
        costs: [],
      });
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-generate"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(alphaCount()).toContain("2 completions");
      }, 4000);
    });

    it("shows a refusal without internal prefixes [low]", async () => {
      await openRow("Alpha");
      await typeUser("Text");
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(
          422,
          "[PromptStudioUnprocessableError][422] Parameter seed is not taken by the chosen model"
        )
      );
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-action-error"]')).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-action-error"]')?.textContent?.trim()).toBe(
        "Parameter seed is not taken by the chosen model"
      );

      transport["patchPrompt"].mockRejectedValueOnce(
        new Error("[PromptStudioConflictError] 409 | The prompt was changed elsewhere")
      );
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-action-error"]')?.textContent).toContain(
          "The prompt was changed elsewhere"
        );
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-action-error"]')?.textContent).not.toContain(
        "[PromptStudioConflictError]"
      );
    });

    const BETA = promptStudioPrompt({
      id: "p2",
      name: "Beta",
      revision: 1,
      texts: { "sys-v1": "Beta system", "user-v1": "Beta user" },
    });

    const remountWithBeta = async (fakeRouter?: { url: string; events: Subject<NavigationEnd> }): Promise<void> => {
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({
        ...(fakeRouter ? { fakeRouter } : {}),
        prompts: [
          promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
          promptStudioSummary({ id: "p2", name: "Beta", revision: 1, completionCount: 0 }),
        ],
        promptViews: { p1: VIEW, p2: BETA },
      });
    };

    const delayedPatches = (
      initial: PromptStudioPromptView
    ): { stored: () => { params: Record<string, unknown>; texts: Record<string, string> } } => {
      let revision = initial.revision;
      let storedParams: Record<string, unknown> = {
        ...((initial.params ?? {}) as Record<string, unknown>),
      };
      let storedTexts: Record<string, string> = { ...(initial.texts ?? {}) };
      transport["patchPrompt"].mockImplementation(
        async (id: string, patch: Record<string, unknown>) => {
          const sentRevision = patch["revision"] as number;
          await new Promise((resolve) => setTimeout(resolve, 35));
          if (sentRevision !== revision) {
            throw new PromptStudioRequestError(409, "stale revision");
          }
          revision += 1;
          if (patch["params"] !== undefined) {
            storedParams = { ...(patch["params"] as Record<string, unknown>) };
          }
          if (patch["texts"] !== undefined) {
            storedTexts = { ...(patch["texts"] as Record<string, string>) };
          }
          return {
            ...initial,
            id,
            revision,
            params: storedParams as never,
            texts: storedTexts,
          };
        }
      );
      return { stored: () => ({ params: storedParams, texts: storedTexts }) };
    };

    it("keeps one workspace whose title and fields match the address [N1]", async () => {
      const events = new Subject<NavigationEnd>();
      const router = { url: "/studio/prompts", events };
      await remountWithBeta(router);
      await openRow("Alpha");
      expect(router.url).toBe("/studio/prompts/p1");
      await openRow("Beta");
      expect(router.url).toBe("/studio/prompts/p2");
      await openRow("Alpha");
      expect(router.url).toBe("/studio/prompts/p1");
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Alpha");
      expect(userText()).toBe("User text");
      expect(document.querySelectorAll('[data-testid="prompt-studio-workspace"]').length).toBe(1);
      expect(document.querySelectorAll('[data-testid="prompt-studio-title"]').length).toBe(1);

      // The address drives the screen: a navigation to Beta shows Beta even without a click.
      router.url = "/studio/prompts/p2";
      events.next(new NavigationEnd(2, router.url, router.url));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Beta");
      }, 4000);
      expect(userText()).toBe("Beta user");
      router.url = "/studio/prompts/p1";
      events.next(new NavigationEnd(3, router.url, router.url));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Alpha");
      }, 4000);
      expect(userText()).toBe("User text");

      router.url = "/studio/prompts";
      events.next(new NavigationEnd(4, router.url, router.url));
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-title"]')).toBeNull();
    });

    it("keeps a parameter save addressed to its own prompt when another prompt opens at once [N2]", async () => {
      await remountWithBeta();
      await openRow("Alpha");
      const patches: { id: string; patch: Record<string, unknown> }[] = [];
      transport["patchPrompt"].mockImplementation(
        async (id: string, patch: Record<string, unknown>) => {
          await new Promise((resolve) => setTimeout(resolve, 60));
          patches.push({ id, patch });
          return id === "p1"
            ? { ...VIEW, revision: 2, params: (patch["params"] as never) ?? VIEW.params }
            : { ...BETA, revision: 2 };
        }
      );
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-chip-maxTokens"] button')!.click();
      fixture.detectChanges();
      const field = host().querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-param-input-maxTokens"] input'
      )!;
      field.value = "888";
      field.dispatchEvent(new Event("input"));
      fixture.detectChanges();
      await openRow("Beta");
      await vi.waitFor(() => expect(patches.length).toBeGreaterThan(0), 4000);
      expect(patches.every((entry) => entry.id === "p1")).toBe(true);
      expect(
        patches.some(
          (entry) => (entry.patch["params"] as Record<string, unknown> | undefined)?.["maxTokens"] === 888
        )
      ).toBe(true);
      expect(fixture.componentInstance["prompt"]()?.id).toBe("p2");
      expect(fixture.componentInstance["prompt"]()?.params).toEqual({});
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Beta");
    });

    it("disables editor, model bar, Save and Generate while another prompt loads [delayed load]", async () => {
      await remountWithBeta();
      await openRow("Alpha");
      const selectorButton = (): HTMLButtonElement =>
        host().querySelector<HTMLButtonElement>(
          'ngx-decaf-harness-prompt-studio-model-bar [data-action="trigger"] button'
        )!;
      const saveButton = (): HTMLButtonElement =>
        host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!;
      const generateButton = (): HTMLButtonElement =>
        host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-generate"] button')!;
      expect((await blockView()).state.readOnly).toBe(false);
      expect(saveButton().disabled).toBe(false);
      expect(generateButton().disabled).toBe(false);
      expect(selectorButton().disabled).toBe(false);

      let release: ((view: PromptStudioPromptView) => void) | null = null;
      transport["getPrompt"].mockImplementationOnce(
        () =>
          new Promise<PromptStudioPromptView>((resolve) => {
            release = resolve;
          })
      );
      const openBetaRow = (): void => {
        const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
          (entry) => entry.textContent?.includes("Beta")
        )!;
        row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
      };
      openBetaRow();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(transport["getPrompt"]).toHaveBeenCalledWith("p2");
      }, 4000);

      // The address names Beta but Alpha is still the loaded prompt: nothing is editable.
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Alpha");
      expect((await blockView()).state.readOnly).toBe(true);
      expect((await blockView("sys-block")).state.readOnly).toBe(true);
      expect(selectorButton().disabled).toBe(true);
      expect(saveButton().disabled).toBe(true);
      expect(generateButton().disabled).toBe(true);
      await typeUser("Dropped while loading");
      await (fixture.componentInstance as unknown as { generate(): Promise<void> }).generate();
      fixture.detectChanges();
      expect(transport["patchPrompt"]).not.toHaveBeenCalled();
      expect(transport["generate"]).not.toHaveBeenCalled();

      release!(BETA);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
          "Beta"
        );
      }, 4000);
      expect(userText()).toBe("Beta user");
      expect((await blockView()).state.readOnly).toBe(false);
      expect(selectorButton().disabled).toBe(false);
      expect(saveButton().disabled).toBe(false);
      expect(generateButton().disabled).toBe(false);

      // A prompt already opened once is disabled the same way while it reloads.
      await openRow("Alpha");
      expect(userText()).toBe("User text");
      let releaseAgain: ((view: PromptStudioPromptView) => void) | null = null;
      transport["getPrompt"].mockImplementationOnce(
        () =>
          new Promise<PromptStudioPromptView>((resolve) => {
            releaseAgain = resolve;
          })
      );
      openBetaRow();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(blockViewSync("user-block").state.readOnly).toBe(true);
      }, 4000);
      await typeUser("Dropped again");
      releaseAgain!(BETA);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
          "Beta"
        );
      }, 4000);
      expect(userText()).toBe("Beta user");
      await typeUser("Beta typed");
      saveButton().click();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1), 4000);
      const patch = transport["patchPrompt"].mock.calls[0] as [string, { texts: Record<string, string> }];
      expect(patch[0]).toBe("p2");
      expect(patch[1].texts["user-v1"]).toBe("Beta typed");
    });

    it("stores digits typed into a parameter in order with delayed saves [finding 1]", async () => {
      await openRow("Alpha");
      const saves = delayedPatches(VIEW);
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-chip-maxTokens"] button')!.click();
      fixture.detectChanges();
      const field = host().querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-param-input-maxTokens"] input'
      )!;
      for (const value of ["1", "12", "123", "1234", "12345"]) {
        field.value = value;
        field.dispatchEvent(new Event("input"));
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(saves.stored().params).toEqual({ maxTokens: 12345 });
        expect(fixture.componentInstance["saving"]()).toBe(false);
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-stale"]')).toBeNull();
      expect(fixture.componentInstance["prompt"]()?.params).toEqual({ maxTokens: 12345 });
      expect(field.value).toBe("12345");
    });

    it("stores stop sequences typed with delayed saves [finding 1]", async () => {
      await openRow("Alpha");
      const saves = delayedPatches(VIEW);
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-chip-stop"] button')!.click();
      fixture.detectChanges();
      const area = host().querySelector<HTMLTextAreaElement>(
        '[data-testid="prompt-studio-param-input-stop"] textarea'
      )!;
      const text = "ENDING\nSTOPPING";
      let typed = "";
      for (const character of text) {
        typed += character;
        area.value = typed;
        area.dispatchEvent(new Event("input"));
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(saves.stored().params).toEqual({ stop: ["ENDING", "STOPPING"] });
        expect(fixture.componentInstance["saving"]()).toBe(false);
      }, 4000);
      expect(area.value).toBe("ENDING\nSTOPPING");
    });

    it("keeps both Top P and Temperature when set within one round trip [finding 1]", async () => {
      await openRow("Alpha");
      const saves = delayedPatches(VIEW);
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-chip-topP"] button')!.click();
      fixture.detectChanges();
      const topP = host().querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-param-input-topP"] input'
      )!;
      topP.value = "0.5";
      topP.dispatchEvent(new Event("input"));
      fixture.detectChanges();
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-chip-temperature"] button')!.click();
      fixture.detectChanges();
      const temperature = host().querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-param-input-temperature"] input'
      )!;
      temperature.value = "0.7";
      temperature.dispatchEvent(new Event("input"));
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(saves.stored().params).toEqual({ topP: 0.5, temperature: 0.7 });
        expect(fixture.componentInstance["saving"]()).toBe(false);
      }, 4000);
      expect(fixture.componentInstance["prompt"]()?.params).toEqual({ topP: 0.5, temperature: 0.7 });
    });
  });

  describe("verifier findings", () => {
    type PatchBody = Record<string, unknown> & {
      messages?: { role: string; blocks: any[] }[];
      texts?: Record<string, string>;
      variables?: Record<string, string>;
      revision?: number;
    };
    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const openRow = async (name: string): Promise<void> => {
      const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
        (entry) => entry.textContent?.includes(name)
      )!;
      row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(name);
      }, 4000);
    };
    const patchCalls = (): PatchBody[] =>
      transport["patchPrompt"].mock.calls.map((call) => call[1] as PatchBody);
    const userMessageOf = (patch: PatchBody) =>
      (patch.messages ?? []).find((message) => message.role === "user")!;
    const waitIdle = async (): Promise<void> => {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.componentInstance["saving"]()).toBe(false);
      }, 4000);
    };
    const waitPatchCount = async (count: number): Promise<void> => {
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(count), 4000);
    };
    const holdNextPatch = (): { release: () => void; sent: () => PatchBody | null } => {
      const original = transport["patchPrompt"].getMockImplementation() as (
        id: string,
        patch: Record<string, unknown>
      ) => Promise<unknown>;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let sent: PatchBody | null = null;
      transport["patchPrompt"].mockImplementationOnce(
        async (id: string, patch: Record<string, unknown>) => {
          sent = patch as PatchBody;
          await gate;
          return original(id, patch);
        }
      );
      return { release: () => release(), sent: () => sent };
    };
    const userBlockEditors = (): HTMLElement[] => [
      ...host().querySelectorAll<HTMLElement>(
        '[data-testid="prompt-studio-message-blocks-user"] [data-testid^="prompt-studio-block-editor-"] .cm-editor'
      ),
    ];
    const userAddBlock = async (): Promise<void> => {
      host()
        .querySelector<HTMLButtonElement>(
          '[data-testid="prompt-studio-message-user"] [data-testid="prompt-studio-add-block"] button'
        )!
        .click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-text"]')!
        .click();
      fixture.detectChanges();
    };
    const openBlockMenu = (blockId: string, action: string): void => {
      host()
        .querySelector<HTMLButtonElement>(
          `[data-testid="prompt-studio-block-${blockId}"] [data-testid="prompt-studio-block-actions"] button`
        )!
        .click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-block-menu-${action}"]`)!
        .click();
      fixture.detectChanges();
    };

    it("[C22] Ctrl/Cmd+Enter saves without a newline and leaving the editor with changes saves the variant", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "Saved by shortcut");
      pressKey(view, "Enter", { ctrlKey: true });
      await waitPatchCount(1);
      expect(view.state.doc.toString()).toBe("Saved by shortcut");
      expect(patchCalls()[0].texts?.["user-v1"]).toBe("Saved by shortcut");
      await waitIdle();

      const held = holdNextPatch();
      setBlockText(view, "Saved on leave");
      blurEditor(view);
      await waitPatchCount(2);
      expect(held.sent()?.texts?.["user-v1"]).toBe("Saved on leave");
      held.release();
      await waitIdle();
      expect(view.state.doc.toString()).toBe("Saved on leave");
      expect(patchCalls()[1].texts?.["user-v1"]).toBe("Saved on leave");
    });

    it("[C23] Ctrl/Cmd+Shift+Enter saves the typed text and adds a new text block after it", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "Parent text");
      const held = holdNextPatch();
      pressKey(view, "Enter", { ctrlKey: true, shiftKey: true });
      await waitPatchCount(1);
      expect(view.state.doc.toString()).toBe("Parent text");
      expect(held.sent()?.texts?.["user-v1"]).toBe("Parent text");
      held.release();
      await waitPatchCount(2);
      await waitIdle();
      const second = patchCalls()[1];
      const blocks = userMessageOf(second).blocks;
      expect(blocks).toHaveLength(2);
      expect(blocks[1].kind).toBe("text");
      const newId = blocks[1].activeId;
      expect(second.texts?.["user-v1"]).toBe("Parent text");
      expect(second.texts?.[newId]).toBe("");
      expect(second.revision).toBe(2);
      fixture.detectChanges();
      expect(userBlockEditors()).toHaveLength(2);
    });

    it("[F1] text typed in a new block during a delayed save survives the answer and is saved", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "First");
      const held = holdNextPatch();
      pressKey(view, "Enter", { ctrlKey: true, shiftKey: true });
      await waitPatchCount(1);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
      }, 4000);
      const secondView = EditorView.findFromDOM(userBlockEditors()[1])!;
      setBlockText(secondView, "Typed during save");
      held.release();
      await waitPatchCount(2);
      await waitIdle();
      expect(secondView.state.doc.toString()).toBe("Typed during save");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(3);
      const finalPatch = patchCalls()[2];
      const newId = userMessageOf(finalPatch).blocks[1].activeId;
      expect(finalPatch.texts?.[newId]).toBe("Typed during save");
      await waitIdle();
    });

    it("[F1] text typed in a block added during a delayed save survives the answer and is saved", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "Base");
      const held = holdNextPatch();
      pressKey(view, "Enter", { ctrlKey: true });
      await waitPatchCount(1);
      await userAddBlock();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
      }, 4000);
      const secondView = EditorView.findFromDOM(userBlockEditors()[1])!;
      setBlockText(secondView, "New block text");
      held.release();
      await waitPatchCount(2);
      await waitIdle();
      expect(secondView.state.doc.toString()).toBe("New block text");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(3);
      const finalPatch = patchCalls()[2];
      const newId = userMessageOf(finalPatch).blocks[1].activeId;
      expect(finalPatch.texts?.[newId]).toBe("New block text");
      await waitIdle();
    });

    it("[F1] a 409 reload keeps a new block and the text typed in it", async () => {
      await openRow("Alpha");
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({ ...VIEW, revision: 2 });
      await userAddBlock();
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      expect(userBlockEditors()).toHaveLength(2);
      // The structural edit is retried once with the merged document at the reloaded revision.
      const retried = patchCalls()[1];
      expect(retried.revision).toBe(2);
      expect(userMessageOf(retried).blocks).toHaveLength(2);
      const newId = userMessageOf(retried).blocks[1].activeId;
      expect(retried.texts?.[newId]).toBe("");
      const secondView = EditorView.findFromDOM(userBlockEditors()[1])!;
      setBlockText(secondView, "Kept across 409");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(3);
      await waitIdle();
      const saved = patchCalls()[2];
      expect(userMessageOf(saved).blocks).toHaveLength(2);
      expect(saved.texts?.[newId]).toBe("Kept across 409");
      expect(secondView.state.doc.toString()).toBe("Kept across 409");
    });

    it("[N1] a stale structural edit merges with a block another tab added and keeps both", async () => {
      await openRow("Alpha");
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const serverView = {
        ...VIEW,
        revision: 2,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "From tab A" },
      };
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce(serverView);
      openBlockMenu("user-block", "mute");
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      expect(userBlockEditors()).toHaveLength(2);
      expect(
        host().querySelector('[data-testid="prompt-studio-block-editor-user-extra"]')
      ).not.toBeNull();
      const retried = patchCalls()[1];
      expect(retried.revision).toBe(2);
      const blocks = userMessageOf(retried).blocks;
      expect(blocks.map((block) => block.id)).toEqual(["user-block", "user-extra"]);
      expect(blocks[0].muted).toBe(true);
      expect(blocks[1].muted).toBe(false);
      expect(retried.texts?.["extra-v1"]).toBe("From tab A");
      expect(retried.texts?.["user-v1"]).toBe("User text");
    });

    it("[N1] a stale tab deleting its own block keeps a block another tab added", async () => {
      await openRow("Alpha");
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const serverView = {
        ...VIEW,
        revision: 2,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "From tab A" },
      };
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce(serverView);
      openBlockMenu("user-block", "delete");
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-delete-confirm"] button')!
        .click();
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      const retried = patchCalls()[1];
      expect(retried.revision).toBe(2);
      const blocks = userMessageOf(retried).blocks;
      expect(blocks.map((block) => block.id)).toEqual(["user-extra"]);
      expect(retried.texts?.["extra-v1"]).toBe("From tab A");
      expect(userBlockEditors()).toHaveLength(1);
      expect(
        host().querySelector('[data-testid="prompt-studio-block-editor-user-extra"]')
      ).not.toBeNull();
    });

    it("[N1] both changed the same item: local wins and the other server changes are kept", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "Local typed");
      const serverView = {
        ...VIEW,
        revision: 2,
        messages: [
          VIEW.messages[0],
          {
            role: "user" as const,
            blocks: [{ ...VIEW.messages[1].blocks[0], name: "Server name" }],
          },
        ],
        texts: { "sys-v1": "Server system", "user-v1": "Server user" },
      };
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce(serverView);
      openBlockMenu("user-block", "mute");
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      const retried = patchCalls()[1];
      const block = userMessageOf(retried).blocks[0];
      expect(block.muted).toBe(true);
      expect(block.name).toBe("Server name");
      expect(retried.texts?.["user-v1"]).toBe("Local typed");
      expect(retried.texts?.["sys-v1"]).toBe("Server system");
      expect(blockViewSync("user-block").state.doc.toString()).toBe("Local typed");
      expect(blockViewSync("sys-block").state.doc.toString()).toBe("Server system");
    });

    it("[N1] a block another tab deleted stays deleted while the local edit is kept", async () => {
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const twoBlocks = {
        ...VIEW,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "Second block" },
      };
      transport["getPrompt"].mockResolvedValueOnce(twoBlocks);
      await openRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
      }, 4000);
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        revision: 2,
        texts: { ...VIEW.texts },
      });
      openBlockMenu("user-block", "mute");
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      const retried = patchCalls()[1];
      const blocks = userMessageOf(retried).blocks;
      expect(blocks.map((block) => block.id)).toEqual(["user-block"]);
      expect(blocks[0].muted).toBe(true);
      expect(retried.texts?.["extra-v1"]).toBeUndefined();
      expect(userBlockEditors()).toHaveLength(1);
    });

    it("[N3] a structural edit refused with 409 is retried only once", async () => {
      await openRow("Alpha");
      transport["patchPrompt"]
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"))
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"));
      transport["getPrompt"]
        .mockResolvedValueOnce({ ...VIEW, revision: 2 })
        .mockResolvedValueOnce({ ...VIEW, revision: 3 });
      openBlockMenu("user-block", "mute");
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2);
      expect(patchCalls()[1].revision).toBe(2);
      // The edit stays on screen and is saved on the next Save with the newest revision.
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(3);
      await waitIdle();
      expect(patchCalls()[2].revision).toBe(3);
      expect(userMessageOf(patchCalls()[2]).blocks[0].muted).toBe(true);
    });

    it("[N7] two structural edits queued behind a 409 both send the merged document", async () => {
      await openRow("Alpha");
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const serverView = {
        ...VIEW,
        revision: 2,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "From tab A" },
      };
      const sent: PatchBody[] = [];
      let releaseFirst!: () => void;
      const gate = new Promise<void>((resolve) => (releaseFirst = resolve));
      transport["patchPrompt"].mockImplementation(
        async (id: string, patch: Record<string, unknown>) => {
          const body = patch as PatchBody;
          sent.push(body);
          if (sent.length === 1) {
            await gate;
            throw new PromptStudioRequestError(409, "stale revision");
          }
          return {
            ...serverView,
            id,
            revision: (body.revision ?? 1) + 1,
            messages: body.messages as never,
            texts: body.texts ?? {},
          };
        }
      );
      transport["getPrompt"].mockResolvedValueOnce(serverView);
      openBlockMenu("user-block", "mute");
      await waitPatchCount(1);
      // A second structural edit is queued while the first save is still in flight.
      await userAddBlock();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
      }, 4000);
      releaseFirst();
      await waitPatchCount(3);
      await waitIdle();
      fixture.detectChanges();
      const retried = sent[1];
      expect(retried.revision).toBe(2);
      expect(userMessageOf(retried).blocks.map((block: any) => block.id)).toContain("user-extra");
      expect(userMessageOf(retried).blocks[0].muted).toBe(true);
      const queued = sent[2];
      expect(queued.revision).toBe(3);
      const queuedBlocks = userMessageOf(queued).blocks;
      expect(queuedBlocks.map((block: any) => block.id)).toEqual(
        expect.arrayContaining(["user-block", "user-extra"])
      );
      expect(queuedBlocks).toHaveLength(3);
      expect(queuedBlocks.find((block: any) => block.id === "user-block").muted).toBe(true);
      expect(queued.texts?.["extra-v1"]).toBe("From tab A");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(3);
      }, 4000);
    });

    it("[N8] text typed in a block another tab deleted is kept and saved by the 409 retry", async () => {
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const twoBlocks = {
        ...VIEW,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "Second block" },
      };
      transport["getPrompt"].mockResolvedValueOnce(twoBlocks);
      await openRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
      }, 4000);
      setBlockText(blockViewSync("user-extra"), "Typed in deleted block");
      fixture.detectChanges();
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        revision: 2,
        texts: { ...VIEW.texts },
      });
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(2);
      await waitIdle();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
        expect(blockViewSync("user-extra").state.doc.toString()).toBe("Typed in deleted block");
      }, 4000);
      const saved = patchCalls()[1];
      expect(saved.revision).toBe(2);
      expect(userMessageOf(saved).blocks.map((block: any) => block.id)).toEqual([
        "user-block",
        "user-extra",
      ]);
      expect(saved.texts?.["extra-v1"]).toBe("Typed in deleted block");
    });

    it("[N8] a block the local tab deleted is kept with the text another tab edited", async () => {
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const twoBlocks = {
        ...VIEW,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "Second block" },
      };
      transport["getPrompt"].mockResolvedValueOnce(twoBlocks);
      await openRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
      }, 4000);
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...twoBlocks,
        revision: 2,
        texts: { ...twoBlocks.texts, "extra-v1": "Edited by tab A" },
      });
      openBlockMenu("user-extra", "delete");
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-delete-confirm"] button')!
        .click();
      await waitPatchCount(2);
      await waitIdle();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userBlockEditors()).toHaveLength(2);
        expect(blockViewSync("user-extra").state.doc.toString()).toBe("Edited by tab A");
      }, 4000);
      const retried = patchCalls()[1];
      expect(retried.revision).toBe(2);
      expect(userMessageOf(retried).blocks.map((block: any) => block.id)).toEqual([
        "user-block",
        "user-extra",
      ]);
      expect(retried.texts?.["extra-v1"]).toBe("Edited by tab A");
    });

    it("[N1] variants added on both sides merge by id with local text kept", async () => {
      await openRow("Alpha");
      const serverVariant = { id: "server-v2" };
      const serverView = {
        ...VIEW,
        revision: 2,
        messages: [
          VIEW.messages[0],
          {
            role: "user" as const,
            blocks: [
              {
                ...VIEW.messages[1].blocks[0],
                activeId: "server-v2",
                variants: [...VIEW.messages[1].blocks[0].variants, serverVariant],
              },
            ],
          },
        ],
        texts: { ...VIEW.texts, "server-v2": "Server variant" },
      };
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce(serverView);
      host()
        .querySelector<HTMLButtonElement>(
          '[data-testid="prompt-studio-block-user-block"] [data-testid="prompt-studio-variant-add"] button'
        )!
        .click();
      await waitPatchCount(1);
      await waitIdle();
      fixture.detectChanges();
      const localVariantId = userMessageOf(patchCalls()[0]).blocks[0].variants[1].id;
      // The first PATCH was refused: the retry carries both variants.
      await waitPatchCount(2);
      await waitIdle();
      const retried = patchCalls()[1];
      expect(retried.revision).toBe(2);
      const block = userMessageOf(retried).blocks[0];
      expect(block.variants.map((variant: any) => variant.id)).toEqual([
        "user-v1",
        localVariantId,
        "server-v2",
      ]);
      expect(block.activeId).toBe(localVariantId);
      expect(retried.texts?.["server-v2"]).toBe("Server variant");
    });

    it("[F2] adding, muting, renaming, moving and deleting a block each save by themselves", async () => {
      await openRow("Alpha");
      await userAddBlock();
      await waitPatchCount(1);
      await waitIdle();
      expect(userMessageOf(patchCalls()[0]).blocks).toHaveLength(2);
      const added = userMessageOf(patchCalls()[0]).blocks[1];
      expect(patchCalls()[0].texts?.[added.activeId]).toBe("");

      openBlockMenu("user-block", "mute");
      await waitPatchCount(2);
      await waitIdle();
      expect(userMessageOf(patchCalls()[1]).blocks[0].muted).toBe(true);

      openBlockMenu("user-block", "rename");
      const input = host().querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-block-rename-input"] input'
      )!;
      input.value = "Greeting";
      input.dispatchEvent(new Event("input"));
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-rename-save"] button')!.click();
      await waitPatchCount(3);
      await waitIdle();
      expect(userMessageOf(patchCalls()[2]).blocks[0].name).toBe("Greeting");

      openBlockMenu("user-block", "down");
      await waitPatchCount(4);
      await waitIdle();
      expect(userMessageOf(patchCalls()[3]).blocks.map((block: any) => block.id)).toEqual([
        added.id,
        "user-block",
      ]);

      openBlockMenu(added.id, "delete");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-delete-confirm"] button')!.click();
      await waitPatchCount(5);
      await waitIdle();
      expect(userMessageOf(patchCalls()[4]).blocks.map((block: any) => block.id)).toEqual([
        "user-block",
      ]);
    });

    it("[F2] adding and duplicating a variant save by themselves with the variant text", async () => {
      await openRow("Alpha");
      host()
        .querySelector<HTMLButtonElement>(
          '[data-testid="prompt-studio-block-user-block"] [data-testid="prompt-studio-variant-add"] button'
        )!
        .click();
      await waitPatchCount(1);
      await waitIdle();
      const afterAdd = patchCalls()[0];
      const variants = userMessageOf(afterAdd).blocks[0].variants;
      expect(variants).toHaveLength(2);
      const addedId = variants[1].id;
      expect(userMessageOf(afterAdd).blocks[0].activeId).toBe(addedId);
      expect(afterAdd.texts?.[addedId]).toBe("");

      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-user-v1"] button')!.click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-duplicate"]')!
        .click();
      await waitPatchCount(2);
      await waitIdle();
      const afterDuplicate = patchCalls()[1];
      const duplicated = userMessageOf(afterDuplicate).blocks[0];
      expect(duplicated.variants).toHaveLength(3);
      const copyId = duplicated.activeId;
      expect(afterDuplicate.texts?.[copyId]).toBe("User text");

      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-user-v1"] button')!.click();
      await waitPatchCount(3);
      await waitIdle();
      expect(userMessageOf(patchCalls()[2]).blocks[0].activeId).toBe("user-v1");
    });

    it("[F8] clearing a variant added while its save is in flight sends the messages with the texts", async () => {
      await openRow("Alpha");
      const held = holdNextPatch();
      host()
        .querySelector<HTMLButtonElement>(
          '[data-testid="prompt-studio-block-user-block"] [data-testid="prompt-studio-variant-add"] button'
        )!
        .click();
      await waitPatchCount(1);
      fixture.detectChanges();
      const addedId = userMessageOf(held.sent()!).blocks[0].variants[1].id;
      host()
        .querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-variant-menu-${addedId}"] button`)!
        .click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-clear"]')!
        .click();
      fixture.detectChanges();
      held.release();
      await waitPatchCount(2);
      await waitIdle();
      const clearPatch = patchCalls()[1];
      const block = userMessageOf(clearPatch).blocks[0];
      expect(block.variants.map((variant: any) => variant.id)).toContain(addedId);
      expect(clearPatch.texts?.[addedId]).toBe("");
      expect(clearPatch.messages).toBeDefined();
    });

    const openRowMenu = (name: string, item: string): void => {
      const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
        (entry) => entry.textContent?.includes(name)
      )!;
      row.querySelector<HTMLButtonElement>('[data-action="menu"] button')!.click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-prompt-menu-${item}"]`)!
        .click();
      fixture.detectChanges();
    };

    it("[N4] duplicate waits for the pending save so the copy carries the typed text", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "Typed before duplicate");
      const held = holdNextPatch();
      pressKey(view, "Enter", { ctrlKey: true });
      await waitPatchCount(1);
      let copied: PromptStudioPromptView | null = null;
      const readPrompt = transport["getPrompt"] as unknown as (
        id: string
      ) => Promise<PromptStudioPromptView>;
      transport["duplicatePrompt"].mockImplementationOnce(async (id: string) => {
        copied = structuredClone(await readPrompt(id));
        return { ...copied!, id: `${id}-copy`, name: `${copied!.name} (copy)` };
      });
      openRowMenu("Alpha", "duplicate");
      await new Promise((resolve) => setTimeout(resolve, 40));
      fixture.detectChanges();
      expect(transport["duplicatePrompt"]).not.toHaveBeenCalled();
      held.release();
      await vi.waitFor(() => expect(transport["duplicatePrompt"]).toHaveBeenCalledWith("p1"), 4000);
      await waitIdle();
      const snapshot = copied as PromptStudioPromptView | null;
      expect(snapshot).not.toBeNull();
      expect(snapshot?.texts["user-v1"]).toBe("Typed before duplicate");
    });

    it("[N5] the last clicked prompt wins while the previous open waits for a delayed save", async () => {
      const events = new Subject<NavigationEnd>();
      const router = { url: "/studio/prompts", events };
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({
        fakeRouter: router,
        prompts: [
          promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
          promptStudioSummary({ id: "p2", name: "Beta", revision: 1, completionCount: 0 }),
        ],
        promptViews: {
          p1: VIEW,
          p2: promptStudioPrompt({
            id: "p2",
            name: "Beta",
            revision: 1,
            texts: { "sys-v1": "Beta system", "user-v1": "Beta user" },
          }),
        },
      });
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "Kept across quick clicks");
      const held = holdNextPatch();
      pressKey(view, "Enter", { ctrlKey: true });
      await waitPatchCount(1);
      const clickRow = (name: string): void => {
        const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
          (entry) => entry.textContent?.includes(name)
        )!;
        row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
        fixture.detectChanges();
      };
      clickRow("Beta");
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1), 4000);
      clickRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
          "Alpha"
        );
      }, 4000);
      held.release();
      await waitIdle();
      await new Promise((resolve) => setTimeout(resolve, 40));
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        "Alpha"
      );
      expect(router.url).toBe("/studio/prompts/p1");
      expect(transport["getPrompt"]).not.toHaveBeenCalledWith("p2");
      expect(blockViewSync("user-block").state.doc.toString()).toBe("Kept across quick clicks");
      expect(transport["duplicatePrompt"]).not.toHaveBeenCalled();
    });

    it("[N9] a text-only save refused with 409 is retried after the merge at the reloaded revision", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      setBlockText(view, "Typed on a stale tab");
      const sent: PatchBody[] = [];
      transport["patchPrompt"].mockImplementation(
        async (id: string, patch: Record<string, unknown>) => {
          const body = patch as PatchBody;
          sent.push(body);
          await new Promise((resolve) => setTimeout(resolve, 35));
          if (sent.length === 1) {
            throw new PromptStudioRequestError(409, "stale revision");
          }
          return {
            ...VIEW,
            id,
            revision: (body.revision ?? 1) + 1,
            messages: (body.messages as never) ?? VIEW.messages,
            texts: body.texts ?? VIEW.texts,
            variables: body.variables ?? VIEW.variables,
          };
        }
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        revision: 2,
        texts: { ...VIEW.texts, "sys-v1": "Other tab system" },
      });
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(2);
      await waitIdle();
      expect(sent[0].messages).toBeDefined();
      expect(sent[1].revision).toBe(2);
      expect(sent[1].texts?.["sys-v1"]).toBe("Other tab system");
      expect(sent[1].texts?.["user-v1"]).toBe("Typed on a stale tab");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(blockViewSync("sys-block").state.doc.toString()).toBe("Other tab system");
        expect(blockViewSync("user-block").state.doc.toString()).toBe("Typed on a stale tab");
      }, 4000);
    });

    it("[N6] overriding a project variable stores a prompt value that wins, with a delayed save", async () => {
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({
        promptViews: {
          p1: promptStudioPrompt({
            id: "p1",
            name: "Alpha",
            revision: 1,
            texts: { "sys-v1": "System text", "user-v1": "Hello {{place}}" },
          }),
        },
        projectVariables: { default: { place: "Project place" } },
      });
      await openRow("Alpha");
      const view = await blockView("user-block");
      await vi.waitFor(() => expect(view.state.doc.toString()).toBe("Hello {{place}}"), 4000);
      (view as unknown as { posAtCoords(coords: { x: number; y: number }): number }).posAtCoords =
        () => 8;
      view.contentDOM.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 })
      );
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          host().querySelector('[data-testid="prompt-studio-variable-value-input"] input')
        ).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
        "Project"
      );
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-override"] button')!
        .click();
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
        "Prompt"
      );
      const input = host().querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-variable-value-input"] input'
      )!;
      input.value = "Prompt place";
      input.dispatchEvent(new Event("input"));
      fixture.detectChanges();
      const held = holdNextPatch();
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-save"] button')!.click();
      await waitPatchCount(1);
      expect(held.sent()?.variables?.["place"]).toBe("Prompt place");
      held.release();
      await waitIdle();
      expect(fixture.componentInstance["prompt"]()?.variables["place"]).toBe("Prompt place");
    });
  });

  describe("acceptance review fixes", () => {
    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const openRow = async (name: string): Promise<void> => {
      const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
        (entry) => entry.textContent?.includes(name)
      )!;
      row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(name);
      }, 4000);
    };
    const patchCalls = (): Record<string, unknown>[] =>
      transport["patchPrompt"].mock.calls.map((call) => call[1] as Record<string, unknown>);
    const waitIdle = async (): Promise<void> => {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.componentInstance["saving"]()).toBe(false);
      }, 4000);
    };
    const waitPatchCount = async (count: number): Promise<void> => {
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(count), 4000);
    };
    const holdNextPatch = (): { release: () => void; sent: () => Record<string, unknown> | null } => {
      const original = transport["patchPrompt"].getMockImplementation() as (
        id: string,
        patch: Record<string, unknown>
      ) => Promise<unknown>;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let sent: Record<string, unknown> | null = null;
      transport["patchPrompt"].mockImplementationOnce(
        async (id: string, patch: Record<string, unknown>) => {
          sent = patch;
          await gate;
          return original(id, patch);
        }
      );
      return { release: () => release(), sent: () => sent };
    };
    const typeUser = async (value: string): Promise<void> => {
      const view = await blockView("user-block");
      setBlockText(view, value);
    };
    const userText = (): string => blockViewSync("user-block").state.doc.toString();
    const openRowMenu = (name: string, item: string): void => {
      const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
        (entry) => entry.textContent?.includes(name)
      )!;
      row.querySelector<HTMLButtonElement>('[data-action="menu"] button')!.click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-prompt-menu-${item}"]`)!
        .click();
      fixture.detectChanges();
    };
    const openBlockMenu = (blockId: string, action: string): void => {
      host()
        .querySelector<HTMLButtonElement>(
          `[data-testid="prompt-studio-block-${blockId}"] [data-testid="prompt-studio-block-actions"] button`
        )!
        .click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-block-menu-${action}"]`)!
        .click();
      fixture.detectChanges();
    };

    it("[finding 1] saves typed text when the workspace is destroyed", async () => {
      await openRow("Alpha");
      await typeUser("Typed before leaving");
      fixture.destroy();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalled(), 4000);
      const patch = patchCalls()[0] as { texts?: Record<string, string> };
      expect(patch.texts?.["user-v1"]).toBe("Typed before leaving");
    });

    it("[finding 1] saves typed text when going back to the prompt list", async () => {
      const events = new Subject<NavigationEnd>();
      const router = { url: "/studio/prompts", events };
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({ fakeRouter: router });
      await openRow("Alpha");
      await typeUser("Typed before back");
      router.url = "/studio/prompts";
      events.next(new NavigationEnd(2, router.url, router.url));
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalled(), 4000);
      const patch = patchCalls()[0] as { texts?: Record<string, string> };
      expect(patch.texts?.["user-v1"]).toBe("Typed before back");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')).toBeNull();
      }, 4000);
    });

    it("[finding 1] sends a keepalive save on unload and blocks while a save is in flight", async () => {
      await openRow("Alpha");
      await typeUser("Reload text");
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
      const keepalive = transport["patchPrompt"].mock.calls[0] as [
        string,
        { texts?: Record<string, string> },
        { keepalive?: boolean },
      ];
      expect(keepalive[0]).toBe("p1");
      expect(keepalive[1].texts?.["user-v1"]).toBe("Reload text");
      expect(keepalive[2]).toEqual({ keepalive: true });

      const held = holdNextPatch();
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(2);
      const blocked = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(blocked);
      expect(blocked.defaultPrevented).toBe(true);
      held.release();
      await waitIdle();
    });

    it("[finding 2] keeps both texts when two tabs edit the same variant and shows a notice until dismissed", async () => {
      await openRow("Alpha");
      await typeUser("Local text");
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        revision: 2,
        texts: { "sys-v1": "System text", "user-v1": "Server text" },
      });
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      const retried = patchCalls()[1] as {
        messages: { role: string; blocks: { activeId: string; variants: { id: string }[] }[] }[];
        texts: Record<string, string>;
      };
      const user = retried.messages.find((message) => message.role === "user")!;
      const block = user.blocks[0];
      expect(block.activeId).toBe("user-v1");
      expect(block.variants).toHaveLength(2);
      expect(block.variants[0].id).toBe("user-v1");
      const extra = block.variants[1].id;
      expect(retried.texts["user-v1"]).toBe("Local text");
      expect(retried.texts[extra]).toBe("Server text");
      expect(userText()).toBe("Local text");
      const notice = host().querySelector('[data-testid="prompt-studio-merge-notice"]');
      expect(notice).not.toBeNull();
      expect(notice?.textContent).toContain("Another tab changed the same variant");

      // The notice stays through a later save until dismissed.
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(3);
      await waitIdle();
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-merge-notice"]')).not.toBeNull();
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-merge-notice-dismiss"] button')!
        .click();
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-merge-notice"]')).toBeNull();
    });

    it("[finding 3] a local move against a server edit keeps one block in the moved message", async () => {
      await openRow("Alpha");
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        revision: 2,
        texts: { ...VIEW.texts, "user-v1": "Server edited" },
      });
      const instance = fixture.componentInstance as unknown as {
        handleMessagesChange(messages: unknown[]): void;
      };
      instance.handleMessagesChange([
        { role: "system", blocks: [...VIEW.messages[0].blocks, ...VIEW.messages[1].blocks] },
        { role: "user", blocks: [] },
      ]);
      await waitPatchCount(2);
      await waitIdle();
      const retried = patchCalls()[1] as {
        messages: { role: string; blocks: { id: string }[] }[];
        texts: Record<string, string>;
      };
      const allIds = retried.messages.flatMap((message) => message.blocks.map((block) => block.id));
      expect(allIds).toEqual(["sys-block", "user-block"]);
      const system = retried.messages.find((message) => message.role === "system")!;
      const user = retried.messages.find((message) => message.role === "user")!;
      expect(system.blocks.map((block) => block.id)).toEqual(["sys-block", "user-block"]);
      expect(user.blocks).toEqual([]);
      expect(retried.texts["user-v1"]).toBe("Server edited");
    });

    it("[finding 4] a project variable change keeps variables another tab added", async () => {
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      await mount({ projectVariables: { default: { place: "old" } } });
      await openRow("Alpha");
      transport["getProjectVariables"].mockResolvedValueOnce([
        { name: "place", value: "old" },
        { name: "addedElsewhere", value: "kept" },
      ]);
      const instance = fixture.componentInstance as unknown as {
        handleVariableChange(change: {
          name: string;
          scope: "prompt" | "project";
          value: string;
        }): Promise<void>;
      };
      await instance.handleVariableChange({ name: "place", scope: "project", value: "new" });
      expect(transport["putProjectVariables"]).toHaveBeenCalledWith("default", [
        { name: "place", value: "new" },
        { name: "addedElsewhere", value: "kept" },
      ]);
      expect(fixture.componentInstance["projectVariables"]()["addedElsewhere"]).toBe("kept");
    });

    it("[finding 6] duplicate waits for pending notes, model and params so the copy carries them", async () => {
      await openRow("Alpha");
      const readPrompt = transport["getPrompt"] as unknown as (
        id: string
      ) => Promise<PromptStudioPromptView>;
      let copied: PromptStudioPromptView | null = null;
      transport["duplicatePrompt"].mockImplementationOnce(async (id: string) => {
        copied = structuredClone(await readPrompt(id));
        return { ...copied!, id: `${id}-copy`, name: `${copied!.name} (copy)` };
      });
      const held = holdNextPatch();
      const instance = fixture.componentInstance as unknown as {
        handleNotes(change: { notes: string }): Promise<void>;
        handleModelChange(change: { provider: string; model: string }): Promise<void>;
        handleParamsChange(change: { key: string; value: unknown }): Promise<void>;
      };
      void instance.handleNotes({ notes: "Pending notes" });
      await waitPatchCount(1);
      void instance.handleModelChange({ provider: "openai", model: "gpt-test" });
      void instance.handleParamsChange({ key: "maxTokens", value: 42 });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-row"]')).not.toBeNull();
      }, 4000);
      openRowMenu("Alpha", "duplicate");
      await new Promise((resolve) => setTimeout(resolve, 40));
      fixture.detectChanges();
      expect(transport["duplicatePrompt"]).not.toHaveBeenCalled();
      held.release();
      await vi.waitFor(() => expect(transport["duplicatePrompt"]).toHaveBeenCalledWith("p1"), 4000);
      await waitIdle();
      const snapshot = copied as PromptStudioPromptView | null;
      expect(snapshot).not.toBeNull();
      expect(snapshot!.notes).toBe("Pending notes");
      expect(snapshot!.provider).toBe("openai");
      expect(snapshot!.model).toBe("gpt-test");
      expect(snapshot!.params).toEqual({ maxTokens: 42 });
    });

    it("[finding 7] ignores a late server view with an older revision", async () => {
      await openRow("Alpha");
      await typeUser("Newer text");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(1);
      await waitIdle();
      expect(userText()).toBe("Newer text");
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        name: "Stale Title",
        revision: 1,
        texts: { "sys-v1": "Stale system", "user-v1": "Stale text" },
      });
      const readsBefore = transport["getPrompt"].mock.calls.length;
      fixture.componentInstance["handleChanged"]();
      await vi.waitFor(
        () => expect(transport["getPrompt"].mock.calls.length).toBeGreaterThan(readsBefore),
        4000
      );
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.detectChanges();
      expect(userText()).toBe("Newer text");
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        "Alpha"
      );
    });

    it("[finding 9] a second 409 says the retry did not store the changes", async () => {
      await openRow("Alpha");
      await typeUser("Retry twice");
      transport["patchPrompt"]
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"))
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"));
      transport["getPrompt"]
        .mockResolvedValueOnce({ ...VIEW, revision: 2 })
        .mockResolvedValueOnce({ ...VIEW, revision: 3 });
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
      expect(
        host().querySelector('[data-testid="prompt-studio-action-error"]')?.textContent
      ).toContain("The prompt changed again while saving");
      expect(userText()).toBe("Retry twice");
    });

    it("[finding 9] the conflict notice clears when the reload leaves nothing unsaved", async () => {
      await openRow("Alpha");
      transport["patchPrompt"]
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"))
        .mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"));
      transport["getPrompt"]
        .mockResolvedValueOnce({ ...VIEW, revision: 2 })
        .mockResolvedValueOnce({
          ...VIEW,
          revision: 3,
          messages: [
            VIEW.messages[0],
            { role: "user", blocks: [{ ...VIEW.messages[1].blocks[0], muted: true }] },
          ],
        });
      openBlockMenu("user-block", "mute");
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-stale"]')).toBeNull();
    });

    it("[finding 10] says when a local edit beats a delete and when a local delete is reverted", async () => {
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const twoBlocks = {
        ...VIEW,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "Second block" },
      };
      transport["getPrompt"].mockResolvedValueOnce(twoBlocks);
      await openRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(blockViewSync("user-extra").state.doc.toString()).toBe("Second block");
      }, 4000);
      setBlockText(blockViewSync("user-extra"), "Typed in deleted block");
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        revision: 2,
        texts: { ...VIEW.texts },
      });
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      const kept = host().querySelector(
        '[data-testid="prompt-studio-merge-notice"][data-kind="edit-kept"]'
      );
      expect(kept).not.toBeNull();
      expect(kept?.textContent).toContain("was kept because you edited it");
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-merge-notice-dismiss"] button')!
        .click();
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-merge-notice"]')).toBeNull();
    });

    it("[finding 10] says when a local delete is reverted by an edit elsewhere", async () => {
      const extra = {
        id: "user-extra",
        kind: "text" as const,
        muted: false,
        activeId: "extra-v1",
        variants: [{ id: "extra-v1" }],
      };
      const twoBlocks = {
        ...VIEW,
        messages: [
          VIEW.messages[0],
          { role: "user" as const, blocks: [...VIEW.messages[1].blocks, extra] },
        ],
        texts: { ...VIEW.texts, "extra-v1": "Second block" },
      };
      transport["getPrompt"].mockResolvedValueOnce(twoBlocks);
      await openRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(blockViewSync("user-extra").state.doc.toString()).toBe("Second block");
      }, 4000);
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      transport["getPrompt"].mockResolvedValueOnce({
        ...twoBlocks,
        revision: 2,
        texts: { ...twoBlocks.texts, "extra-v1": "Edited by tab A" },
      });
      openBlockMenu("user-extra", "delete");
      host()
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-delete-confirm"] button')!
        .click();
      await waitPatchCount(2);
      await waitIdle();
      fixture.detectChanges();
      const reverted = host().querySelector(
        '[data-testid="prompt-studio-merge-notice"][data-kind="delete-reverted"]'
      );
      expect(reverted).not.toBeNull();
      expect(reverted?.textContent).toContain("was kept because another tab edited it");
    });
  });

  describe("acceptance review fixes round 2", () => {
    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const findRow = (name: string): HTMLElement | undefined =>
      [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find((entry) =>
        entry.textContent?.includes(name)
      );
    const openRow = async (name: string): Promise<void> => {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(findRow(name)).toBeTruthy();
      }, 4000);
      findRow(name)!.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(name);
      }, 4000);
    };
    const patchCalls = (): Record<string, unknown>[] =>
      transport["patchPrompt"].mock.calls.map((call) => call[1] as Record<string, unknown>);
    const waitPatchCount = async (count: number): Promise<void> => {
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(count), 4000);
    };
    const waitIdle = async (): Promise<void> => {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.componentInstance["saving"]()).toBe(false);
      }, 4000);
    };
    const typeUser = async (value: string): Promise<void> => {
      const view = await blockView("user-block");
      setBlockText(view, value);
    };
    const userText = (): string => blockViewSync("user-block").state.doc.toString();
    const unload = (): Event => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event;
    };
    const dropComponent = (keepFlush = false): void => {
      if (!fixture) return;
      if (!keepFlush) {
        // A real reload kills pending requests before they answer.
        vi.spyOn(
          fixture.componentInstance as unknown as { flushPending(): Promise<boolean> },
          "flushPending"
        ).mockResolvedValue(false);
      }
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    };
    const saveOnServer = async (text: string): Promise<void> => {
      const original = transport["patchPrompt"].getMockImplementation() as (
        id: string,
        patch: Record<string, unknown>
      ) => Promise<unknown>;
      await original("p1", {
        messages: VIEW.messages,
        texts: { "sys-v1": "System text", "user-v1": text },
      });
      transport["patchPrompt"].mockClear();
    };
    const backupTexts = (): { texts: Record<string, string>; messages: unknown[] } | null => {
      const entry = storedBackups("p1")[0];
      return entry ? entry.local : null;
    };
    const openRowMenu = (name: string, item: string): void => {
      const row = findRow(name)!;
      row.querySelector<HTMLButtonElement>('[data-action="menu"] button')!.click();
      fixture.detectChanges();
      document.body
        .querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-prompt-menu-${item}"]`)!
        .click();
      fixture.detectChanges();
    };

    it("[blocker 1] keeps a large typed block in a local backup and restores it on the next open", async () => {
      await openRow("Alpha");
      const big = "x".repeat(70_000);
      await typeUser(big);
      // A keepalive body over the browser limit is refused: the backup keeps the text.
      transport["patchPrompt"].mockImplementationOnce(async () => {
        throw new TypeError("Request body too large for keepalive");
      });
      const event = unload();
      expect(event.defaultPrevented).toBe(false);
      expect(backupTexts()?.texts["user-v1"]).toBe(big);
      transport["patchPrompt"].mockClear();
      dropComponent();
      await mount({ transport });
      await openRow("Alpha");
      await waitPatchCount(1);
      await waitIdle();
      const patch = patchCalls()[0] as { texts?: Record<string, string> };
      expect(patch.texts?.["user-v1"]).toBe(big);
      expect(blockViewSync("user-block").state.doc.toString()).toBe(big);
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("[blocker 1] blocks the unload when the local backup cannot be stored", async () => {
      await openRow("Alpha");
      await typeUser("Typed with full storage");
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      });
      const event = unload();
      expect(event.defaultPrevented).toBe(true);
      expect(transport["patchPrompt"]).not.toHaveBeenCalled();
    });

    it("[blocker 2] keeps the changed server text active and recovers a stale tab draft as a variant", async () => {
      await openRow("Alpha");
      await typeUser("Local typed");
      await saveOnServer("Server text");
      transport["patchPrompt"].mockImplementationOnce(async () => {
        throw new PromptStudioRequestError(409, "stale revision");
      });
      unload();
      expect(backupTexts()?.texts["user-v1"]).toBe("Local typed");
      transport["patchPrompt"].mockClear();
      dropComponent();
      await mount({ transport });
      await openRow("Alpha");
      await waitPatchCount(1);
      await waitIdle();
      fixture.detectChanges();
      const patch = patchCalls()[0] as {
        revision: number;
        messages: { role: string; blocks: { activeId: string; variants: { id: string }[] }[] }[];
        texts: Record<string, string>;
      };
      expect(patch.revision).toBe(2);
      const user = patch.messages.find((message) => message.role === "user")!;
      const block = user.blocks[0];
      expect(block.activeId).toBe("user-v1");
      expect(block.variants).toHaveLength(2);
      const extra = block.variants[1].id;
      expect(patch.texts["user-v1"]).toBe("Server text");
      expect(patch.texts[extra]).toBe("Local typed");
      expect(userText()).toBe("Server text");
      const notice = host().querySelector(
        '[data-testid="prompt-studio-merge-notice"][data-kind="recovered-variant"]'
      );
      expect(notice?.textContent).toContain("kept as a new variant");
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("[blocker 2] history back to Home merges and retries a stale save", async () => {
      const events = new Subject<NavigationEnd>();
      const router = { url: "/studio/prompts", events };
      dropComponent(true);
      await mount({ fakeRouter: router });
      await openRow("Alpha");
      await typeUser("Local typed");
      await saveOnServer("Server text");
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      router.url = "/";
      events.next(new NavigationEnd(2, router.url, router.url));
      await waitPatchCount(2);
      await waitIdle();
      const retried = patchCalls()[1] as {
        revision: number;
        messages: { role: string; blocks: { variants: { id: string }[] }[] }[];
        texts: Record<string, string>;
      };
      expect(retried.revision).toBe(2);
      const user = retried.messages.find((message) => message.role === "user")!;
      expect(user.blocks[0].variants).toHaveLength(2);
      expect(retried.texts["user-v1"]).toBe("Local typed");
      expect(retried.texts[user.blocks[0].variants[1].id]).toBe("Server text");
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("[blocker 2] destroying the workspace merges and retries a stale save", async () => {
      await openRow("Alpha");
      await typeUser("Local typed");
      await saveOnServer("Server text");
      transport["patchPrompt"].mockRejectedValueOnce(
        new PromptStudioRequestError(409, "stale revision")
      );
      fixture.destroy();
      await waitPatchCount(2);
      await vi.waitFor(
        () => expect(storedBackups("p1")).toHaveLength(0),
        4000
      );
      const retried = patchCalls()[1] as {
        revision: number;
        messages: { role: string; blocks: { variants: { id: string }[] }[] }[];
        texts: Record<string, string>;
      };
      expect(retried.revision).toBe(2);
      const user = retried.messages.find((message) => message.role === "user")!;
      expect(user.blocks[0].variants).toHaveLength(2);
      expect(retried.texts["user-v1"]).toBe("Local typed");
      expect(retried.texts[user.blocks[0].variants[1].id]).toBe("Server text");
    });

    it("[blocker 2] treats a backup identical to the fresh server view as a no-op", async () => {
      const baseMessages = structuredClone(VIEW.messages);
      const localMessages = structuredClone(VIEW.messages);
      expect(
        writePromptBackup(localStorage, {
          promptId: "p1",
          writerId: "other-tab",
          baseRevision: 1,
          base: {
            messages: baseMessages,
            texts: { "sys-v1": "System text", "user-v1": "User text" },
            variables: {},
          },
          local: {
            messages: localMessages,
            texts: { "sys-v1": "System text", "user-v1": "Updated before reload" },
            variables: {},
          },
        })
      ).toBe(true);
      transport["getPrompt"].mockImplementation(async (id: string) =>
        id === "p1"
          ? {
              ...VIEW,
              revision: 2,
              texts: { "sys-v1": "System text", "user-v1": "Updated before reload" },
            }
          : VIEW
      );
      await openRow("Alpha");
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.detectChanges();
      expect(transport["patchPrompt"]).not.toHaveBeenCalled();
      expect(userText()).toBe("Updated before reload");
      const instance = fixture.componentInstance as unknown as {
        prompt(): { messages: { role: string; blocks: { variants: unknown[] }[] }[] };
      };
      const userMessage = instance.prompt().messages.find((message) => message.role === "user")!;
      expect(userMessage.blocks[0].variants).toHaveLength(1);
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("[blocker 2] applies a backup only to the prompt id it names", async () => {
      const p2View = promptStudioPrompt({
        id: "p2",
        name: "Beta",
        texts: { "sys-v1": "System text", "user-v1": "Beta text" },
      });
      expect(
        writePromptBackup(localStorage, {
          promptId: "p1",
          writerId: "stale-writer",
          baseRevision: 1,
          base: {
            messages: structuredClone(VIEW.messages),
            texts: { "sys-v1": "System text", "user-v1": "User text" },
            variables: {},
          },
          local: {
            messages: structuredClone(VIEW.messages),
            texts: { "sys-v1": "System text", "user-v1": "Alpha backup text" },
            variables: {},
          },
        })
      ).toBe(true);
      dropComponent(true);
      await mount({
        prompts: [
          promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
          promptStudioSummary({ id: "p2", name: "Beta", revision: 1, completionCount: 0 }),
        ],
        promptViews: { p1: VIEW, p2: p2View },
      });
      await openRow("Beta");
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.detectChanges();
      expect(transport["patchPrompt"]).not.toHaveBeenCalled();
      expect(userText()).toBe("Beta text");
      expect(storedBackups("p1")).toHaveLength(1);
      await openRow("Alpha");
      await waitPatchCount(1);
      await waitIdle();
      const patch = patchCalls()[0] as { texts?: Record<string, string> };
      expect(patch.texts?.["user-v1"]).toBe("Alpha backup text");
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("[blocker 2] ignores a backup whose stored prompt id differs from the key", async () => {
      localStorage.setItem(
        promptBackupKey("p1", "foreign-writer"),
        JSON.stringify({
          promptId: "p2",
          writerId: "foreign-writer",
          baseRevision: 1,
          base: { messages: VIEW.messages, texts: VIEW.texts, variables: {} },
          local: {
            messages: VIEW.messages,
            texts: { "sys-v1": "System text", "user-v1": "Foreign text" },
            variables: {},
          },
        })
      );
      await openRow("Alpha");
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.detectChanges();
      expect(transport["patchPrompt"]).not.toHaveBeenCalled();
      expect(userText()).toBe("User text");
      expect(localStorage.getItem(promptBackupKey("p1", "foreign-writer"))).not.toBeNull();
    });

    it("[blocker 2] removes the backup of a deleted prompt", async () => {
      await openRow("Alpha");
      expect(
        writePromptBackup(localStorage, {
          promptId: "p1",
          writerId: "another-tab",
          baseRevision: 1,
          base: {
            messages: structuredClone(VIEW.messages),
            texts: { "sys-v1": "System text", "user-v1": "User text" },
            variables: {},
          },
          local: {
            messages: structuredClone(VIEW.messages),
            texts: { "sys-v1": "System text", "user-v1": "Unsaved" },
            variables: {},
          },
        })
      ).toBe(true);
      openRowMenu("Alpha", "delete");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(document.body.querySelector('[data-testid="prompt-studio-delete-confirm"]')).not.toBeNull();
      }, 4000);
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-delete-confirm"] button')!
        .click();
      await vi.waitFor(
        () => expect(transport["deletePrompt"]).toHaveBeenCalledWith("p1"),
        4000
      );
      await vi.waitFor(
        () => expect(storedBackups("p1")).toHaveLength(0),
        4000
      );
    });
  });

  describe("acceptance review fixes round 3", () => {
    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const findRow = (name: string): HTMLElement | undefined =>
      [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find((entry) =>
        entry.textContent?.includes(name)
      );
    const openRow = async (name: string): Promise<void> => {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(findRow(name)).toBeTruthy();
      }, 4000);
      findRow(name)!.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(name);
      }, 4000);
    };
    const patchCalls = (): Record<string, unknown>[] =>
      transport["patchPrompt"].mock.calls.map((call) => call[1] as Record<string, unknown>);
    const waitPatchCount = async (count: number): Promise<void> => {
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(count), 4000);
    };
    const waitIdle = async (): Promise<void> => {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.componentInstance["saving"]()).toBe(false);
      }, 4000);
    };
    const typeUser = async (value: string): Promise<void> => {
      const view = await blockView("user-block");
      setBlockText(view, value);
    };
    const userText = (): string => blockViewSync("user-block").state.doc.toString();
    const unload = (): Event => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event;
    };
    const dropComponent = (keepFlush = false): void => {
      if (!fixture) return;
      if (!keepFlush) {
        vi.spyOn(
          fixture.componentInstance as unknown as { flushPending(): Promise<boolean> },
          "flushPending"
        ).mockResolvedValue(false);
      }
      fixture.destroy();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    };
    const originalPatch = (): ((
      id: string,
      patch: Record<string, unknown>
    ) => Promise<unknown>) =>
      transport["patchPrompt"].getMockImplementation() as (
        id: string,
        patch: Record<string, unknown>
      ) => Promise<unknown>;
    const holdNextPatch = (): { release: () => void; sent: () => Record<string, unknown> | null } => {
      const original = originalPatch();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let sent: Record<string, unknown> | null = null;
      transport["patchPrompt"].mockImplementationOnce(
        async (id: string, patch: Record<string, unknown>) => {
          sent = patch;
          await gate;
          return original(id, patch);
        }
      );
      return { release: () => release(), sent: () => sent };
    };

    it("(a) a held save stays consistent after Stay, rewrite and reload", async () => {
      await openRow("Alpha");
      const view = await blockView("user-block");
      const held = holdNextPatch();
      setBlockText(view, "Saved text");
      blurEditor(view);
      await waitPatchCount(1);
      expect(held.sent()?.["texts"]).toEqual({
        "sys-v1": "System text",
        "user-v1": "Saved text",
      });
      setBlockText(view, "Typed while held");
      const stay = unload();
      expect(stay.defaultPrevented).toBe(true);
      expect(storedBackups("p1")[0].local.texts["user-v1"]).toBe("Typed while held");
      held.release();
      await waitIdle();
      // The accepted save rewrote this tab's entry from the new base.
      const rewritten = storedBackups("p1");
      expect(rewritten).toHaveLength(1);
      expect(rewritten[0].baseRevision).toBe(2);
      expect(rewritten[0].base.texts["user-v1"]).toBe("Saved text");
      expect(rewritten[0].local.texts["user-v1"]).toBe("Typed while held");
      setBlockText(view, "Rewrite");
      blurEditor(view);
      await waitPatchCount(2);
      await waitIdle();
      expect(storedBackups("p1")).toHaveLength(0);
      expect(userText()).toBe("Rewrite");
      dropComponent();
      await mount({ transport });
      transport["patchPrompt"].mockClear();
      await openRow("Alpha");
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.detectChanges();
      expect(transport["patchPrompt"]).not.toHaveBeenCalled();
      expect(userText()).toBe("Rewrite");
      const instance = fixture.componentInstance as unknown as {
        prompt(): { messages: { role: string; blocks: { variants: unknown[] }[] }[] };
      };
      const userMessage = instance.prompt().messages.find((message) => message.role === "user")!;
      expect(userMessage.blocks[0].variants).toHaveLength(1);
    });

    it("(b) keeps the changed server text active and recovers a closed-tab draft as a variant", async () => {
      await openRow("Alpha");
      await typeUser("Typed before close");
      const event = unload();
      expect(event.defaultPrevented).toBe(false);
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
      expect(storedBackups("p1")).toHaveLength(1);
      dropComponent();
      // The prompt is changed elsewhere after the keepalive save.
      await originalPatch()("p1", {
        messages: VIEW.messages,
        texts: { "sys-v1": "System text", "user-v1": "Server changed" },
        revision: 2,
      });
      transport["patchPrompt"].mockClear();
      await mount({ transport });
      await openRow("Alpha");
      await waitPatchCount(1);
      await waitIdle();
      fixture.detectChanges();
      const patch = patchCalls()[0] as {
        revision: number;
        messages: { role: string; blocks: { activeId: string; variants: { id: string }[] }[] }[];
        texts: Record<string, string>;
      };
      expect(patch.revision).toBe(3);
      const user = patch.messages.find((message) => message.role === "user")!;
      const block = user.blocks[0];
      expect(block.activeId).toBe("user-v1");
      expect(block.variants).toHaveLength(2);
      const extra = block.variants[1].id;
      expect(patch.texts["user-v1"]).toBe("Server changed");
      expect(patch.texts[extra]).toBe("Typed before close");
      expect(userText()).toBe("Server changed");
      expect(
        host().querySelector(
          '[data-testid="prompt-studio-merge-notice"][data-kind="recovered-variant"]'
        )
      ).not.toBeNull();
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("(b) re-adds a block deleted on the server with the draft text as a non-active variant", async () => {
      await openRow("Alpha");
      await typeUser("Typed before delete");
      unload();
      dropComponent();
      transport["patchPrompt"].mockClear();
      await mount({ transport });
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        revision: 3,
        messages: [VIEW.messages[0]],
        texts: { "sys-v1": "System text" },
      });
      await openRow("Alpha");
      await waitPatchCount(1);
      await waitIdle();
      fixture.detectChanges();
      const patch = patchCalls()[0] as {
        revision: number;
        messages: { role: string; blocks: { id: string; activeId: string; variants: { id: string }[] }[] }[];
        texts: Record<string, string>;
      };
      expect(patch.revision).toBe(3);
      const user = patch.messages.find((message) => message.role === "user")!;
      expect(user.blocks).toHaveLength(1);
      const block = user.blocks[0];
      expect(block.id).toBe("user-block");
      expect(block.activeId).toBe("user-v1");
      expect(block.variants).toHaveLength(2);
      const extra = block.variants[1].id;
      expect(patch.texts["user-v1"]).toBe("User text");
      expect(patch.texts[extra]).toBe("Typed before delete");
      expect(userText()).toBe("User text");
      expect(
        host().querySelector(
          '[data-testid="prompt-studio-merge-notice"][data-kind="recovered-variant"]'
        )
      ).not.toBeNull();
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("(c) recovers another tab's entry after opening another prompt and coming back", async () => {
      const beta = promptStudioPrompt({
        id: "p2",
        name: "Beta",
        revision: 1,
        texts: { "sys-v1": "Beta system", "user-v1": "Beta user" },
      });
      dropComponent(true);
      await mount({
        prompts: [
          promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
          promptStudioSummary({ id: "p2", name: "Beta", revision: 1, completionCount: 0 }),
        ],
        promptViews: { p1: VIEW, p2: beta },
      });
      await openRow("Alpha");
      // Tab B typed and closed with its save refused: only its own entry stays.
      expect(
        writePromptBackup(localStorage, {
          promptId: "p1",
          writerId: "tab-b",
          baseRevision: 1,
          base: {
            messages: structuredClone(VIEW.messages),
            texts: { "sys-v1": "System text", "user-v1": "User text" },
            variables: {},
          },
          local: {
            messages: structuredClone(VIEW.messages),
            texts: { "sys-v1": "System text", "user-v1": "B typed" },
            variables: {},
          },
        })
      ).toBe(true);
      await originalPatch()("p1", {
        messages: VIEW.messages,
        texts: { "sys-v1": "System text", "user-v1": "Changed by API" },
        revision: 1,
      });
      transport["patchPrompt"].mockClear();
      await openRow("Beta");
      // Leaving Alpha removed only this tab's own entry; B's entry is still there.
      expect(storedBackups("p1")).toHaveLength(1);
      expect(transport["patchPrompt"]).not.toHaveBeenCalled();
      await openRow("Alpha");
      await waitPatchCount(1);
      await waitIdle();
      fixture.detectChanges();
      const patch = patchCalls()[0] as {
        revision: number;
        messages: { role: string; blocks: { activeId: string; variants: { id: string }[] }[] }[];
        texts: Record<string, string>;
      };
      expect(patch.revision).toBe(2);
      const user = patch.messages.find((message) => message.role === "user")!;
      const block = user.blocks[0];
      expect(block.activeId).toBe("user-v1");
      expect(block.variants).toHaveLength(2);
      const extra = block.variants[1].id;
      expect(patch.texts["user-v1"]).toBe("Changed by API");
      expect(patch.texts[extra]).toBe("B typed");
      expect(userText()).toBe("Changed by API");
      expect(
        host().querySelector(
          '[data-testid="prompt-studio-merge-notice"][data-kind="recovered-variant"]'
        )
      ).not.toBeNull();
      expect(storedBackups("p1")).toHaveLength(0);
    });

    it("(d) keeps both drafts when two entries share the server revision", async () => {
      await openRow("Alpha");
      dropComponent(true);
      await mount({ transport });
      const parts = (user: string) => ({
        messages: structuredClone(VIEW.messages),
        texts: { "sys-v1": "System text", "user-v1": user },
        variables: {},
      });
      for (const [writerId, typed] of [["tab-a", "From A"], ["tab-b", "From B"]]) {
        writePromptBackup(localStorage, {
          promptId: "p1",
          writerId,
          baseRevision: 1,
          base: parts("User text"),
          local: parts(typed),
        });
      }
      transport["patchPrompt"].mockClear();
      await openRow("Alpha");
      await waitPatchCount(1);
      await waitIdle();
      const texts = (patchCalls()[0] as { texts: Record<string, string> }).texts;
      expect(Object.values(texts)).toEqual(expect.arrayContaining(["From A", "From B"]));
      expect(storedBackups("p1")).toHaveLength(0);
    });
  });
});
