/**
 * @module harness-prompt-studio/ui/components/workspace/spec
 * @summary Workspace of Prompt Studio: loads the project lists, starts a completion and keeps the
 * typed text when the server refuses a stale save.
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
import { PROMPT_STUDIO_SYSTEM_DRAFT_ID } from "../editor/editor.component";
import { DcfHarnessPromptStudioRowComponent } from "../row/row.component";
import { DcfHarnessPromptStudioWorkspaceComponent } from "./workspace.component";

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
  fakeRouter?: { url: string; events: Subject<NavigationEnd> };
}

let routerNavigate: ReturnType<typeof vi.spyOn>;

async function mount(options: IMountOptions = {}): Promise<void> {
  transport = fakePromptStudioTransport({
    projects: [projectView()],
    prompts: {
      default:
        options.prompts ?? [
          promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 }),
        ],
    },
    datasets: {},
    promptViews: options.promptViews ?? { p1: VIEW },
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
  await mount();
});

afterEach(() => {
  fixture?.destroy();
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
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-user"] textarea')).not.toBeNull();
    }, 4000);
    const user = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-user"] textarea'
    )!;
    user.value = "Typed before generating";
    user.dispatchEvent(new Event("input"));
    fixture.detectChanges();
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
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-user"] textarea')).not.toBeNull();
    }, 4000);
    const user = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-user"] textarea'
    )!;
    user.value = "Typed before generating";
    user.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    transport["getPrompt"].mockResolvedValueOnce({ ...VIEW, revision: 2 });
    transport["patchPrompt"].mockRejectedValueOnce(
      new PromptStudioRequestError(409, "stale revision")
    );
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
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-user"] textarea')).not.toBeNull();
    }, 4000);
    const user = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-user"] textarea'
    )!;
    user.value = "Typed before rename";
    user.dispatchEvent(new Event("input"));
    fixture.detectChanges();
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
    expect(
      host.querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-user"] textarea')!.value
    ).toBe("Typed before rename");
    expect(
      host.querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-system"] textarea')!.value
    ).toBe("Server system");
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

  it("reloads on a 409 stale revision and keeps the typed text", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-user"] textarea')).not.toBeNull();
    }, 4000);
    const user = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-user"] textarea'
    )!;
    user.value = "My typed text";
    user.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    transport["getPrompt"].mockResolvedValueOnce({
      ...VIEW,
      name: "Reloaded name",
      revision: 2,
      texts: { "sys-v1": "Server changed system", "user-v1": "Server user" },
    });
    transport["patchPrompt"].mockRejectedValueOnce(new PromptStudioRequestError(409, "stale revision"));
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
    }, 4000);
    expect(host.querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
      "Reloaded name"
    );
    expect(
      host.querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-user"] textarea')!.value
    ).toBe("My typed text");
    expect(
      host.querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-system"] textarea')!.value
    ).toBe("Server changed system");
    expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
  });

  it("saves a system message typed on a prompt with no system block", async () => {
    transport["getPrompt"].mockResolvedValueOnce({
      ...VIEW,
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "ub",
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
      expect(host.querySelector('[data-testid="prompt-studio-system"] textarea')).not.toBeNull();
    }, 4000);
    const system = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-system"] textarea'
    )!;
    system.value = "System typed";
    system.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
    await vi.waitFor(() => {
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
    });
    const patch = transport["patchPrompt"].mock.calls[0][1] as {
      messages: { role: string; blocks: { activeId: string }[] }[];
      texts: Record<string, string>;
    };
    expect(patch.messages[0].role).toBe("system");
    expect(patch.messages[0].blocks).toHaveLength(1);
    const variantId = patch.messages[0].blocks[0].activeId;
    expect(patch.texts[variantId]).toBe("System typed");
    expect(patch.texts[PROMPT_STUDIO_SYSTEM_DRAFT_ID]).toBeUndefined();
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
    const userField = (): HTMLTextAreaElement =>
      host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-user"] textarea')!;
    const typeUser = (value: string): void => {
      const field = userField();
      field.value = value;
      field.dispatchEvent(new Event("input"));
      fixture.detectChanges();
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
      typeUser("First");
      let resolvePatch: ((view: unknown) => void) | null = null;
      transport["patchPrompt"].mockImplementationOnce(
        (_id: string, patch: Record<string, unknown>) =>
          new Promise((resolve) => {
            resolvePatch = () => resolve({ ...VIEW, revision: 2, texts: patch["texts"] });
          })
      );
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1), 4000);
      typeUser("First and more");
      resolvePatch!({});
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.disabled).toBe(false);
      }, 4000);
      expect(userField().value).toBe("First and more");
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(2), 4000);
      const second = transport["patchPrompt"].mock.calls[1][1] as {
        texts: Record<string, string>;
        revision: number;
      };
      expect(second.texts["user-v1"]).toBe("First and more");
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
      typeUser("Typed before switch");
      await openRow("Beta");
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
      const patch = transport["patchPrompt"].mock.calls[0][1] as { texts: Record<string, string> };
      expect(patch.texts["user-v1"]).toBe("Typed before switch");
      await openRow("Alpha");
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(userField().value).toBe("Typed before switch");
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
      typeUser("Text");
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
      expect(userField().value).toBe("User text");
      expect(document.querySelectorAll('[data-testid="prompt-studio-workspace"]').length).toBe(1);
      expect(document.querySelectorAll('[data-testid="prompt-studio-title"]').length).toBe(1);

      // The address drives the screen: a navigation to Beta shows Beta even without a click.
      router.url = "/studio/prompts/p2";
      events.next(new NavigationEnd(2, router.url, router.url));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Beta");
      }, 4000);
      expect(userField().value).toBe("Beta user");
      router.url = "/studio/prompts/p1";
      events.next(new NavigationEnd(3, router.url, router.url));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain("Alpha");
      }, 4000);
      expect(userField().value).toBe("User text");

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
      expect(userField().disabled).toBe(false);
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
      expect(userField().disabled).toBe(true);
      expect(
        host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-system"] textarea')!
          .disabled
      ).toBe(true);
      expect(selectorButton().disabled).toBe(true);
      expect(saveButton().disabled).toBe(true);
      expect(generateButton().disabled).toBe(true);
      typeUser("Dropped while loading");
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
      expect(userField().value).toBe("Beta user");
      expect(userField().disabled).toBe(false);
      expect(selectorButton().disabled).toBe(false);
      expect(saveButton().disabled).toBe(false);
      expect(generateButton().disabled).toBe(false);

      // A prompt already opened once is disabled the same way while it reloads.
      await openRow("Alpha");
      expect(userField().value).toBe("User text");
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
        expect(userField().disabled).toBe(true);
      }, 4000);
      typeUser("Dropped again");
      releaseAgain!(BETA);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
          "Beta"
        );
      }, 4000);
      expect(userField().value).toBe("Beta user");
      typeUser("Beta typed");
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
});
