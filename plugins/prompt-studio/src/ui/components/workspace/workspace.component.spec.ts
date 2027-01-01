/**
 * @module harness-prompt-studio/ui/components/workspace/spec
 * @summary Workspace of Prompt Studio: loads the project lists, starts a completion and keeps the
 * typed text when the server refuses a stale save.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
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

beforeEach(async () => {
  observed = null;
  transport = fakePromptStudioTransport({
    projects: [projectView()],
    prompts: {
      default: [promptStudioSummary({ id: "p1", name: "Alpha", revision: 1, completionCount: 1 })],
    },
    datasets: {},
    promptViews: { p1: VIEW },
    completions: {
      p1: [promptStudioCompletion({ id: "c1", promptId: "p1", status: "running" })],
    },
  });
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioWorkspaceComponent, DcfHarnessPromptStudioRowComponent],
    providers: [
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
        ? { rows: rows(1, 20), total: 45, costs: [{ currency: "USD", cost: 1.5 }] }
        : { rows: rows(21, 20), total: 45, costs: [{ currency: "USD", cost: 1.5 }] }
    );
    observed!.changed();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-pager-older"]')).not.toBeNull();
    }, 4000);
    expect(transport["listCompletions"]).toHaveBeenLastCalledWith("p1", 1, 20);
    expect(fixture.componentInstance["costs"]()).toEqual([{ currency: "USD", amount: 1.5 }]);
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
});
