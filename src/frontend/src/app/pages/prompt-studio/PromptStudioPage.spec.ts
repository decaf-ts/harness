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
import { PromptStudioPage } from "./PromptStudioPage";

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
    expect(route.children?.map((child) => child.path)).toEqual(["", ":promptId"]);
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
      document.body.replaceChildren();
      vi.restoreAllMocks();
    });

    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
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
      expect(
        host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-system"] textarea')!
          .value
      ).toBe("");
      expect(
        host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-user"] textarea')!.value
      ).toBe("");
    });

    it("reloads on a 409 stale revision and keeps the typed text in the field [C80]", async () => {
      await openAlpha();
      const user = host().querySelector<HTMLTextAreaElement>(
        '[data-testid="prompt-studio-user"] textarea'
      )!;
      user.value = "Typed while stale";
      user.dispatchEvent(new Event("input"));
      fixture.detectChanges();
      transport["getPrompt"].mockResolvedValueOnce({
        ...VIEW,
        name: "Reloaded",
        revision: 2,
        texts: { "sys-v1": "Server system", "user-v1": "Server user" },
      });
      transport["patchPrompt"].mockRejectedValueOnce(new PromptStudioRequestError(409, "stale"));
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        "Reloaded"
      );
      expect(
        host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-user"] textarea')!.value
      ).toBe("Typed while stale");
      expect(
        host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-system"] textarea')!
          .value
      ).toBe("Server system");
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
    });

    it("keeps the typed system text of a prompt with no system block on a 409 stale revision [C80]", async () => {
      const noSystem = promptStudioPrompt({
        id: "p1",
        name: "Alpha",
        revision: 1,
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
      transport["getPrompt"].mockResolvedValueOnce(noSystem);
      await openAlpha();
      const system = host().querySelector<HTMLTextAreaElement>(
        '[data-testid="prompt-studio-system"] textarea'
      )!;
      system.value = "System typed";
      system.dispatchEvent(new Event("input"));
      fixture.detectChanges();
      transport["getPrompt"].mockResolvedValueOnce({
        ...noSystem,
        name: "Reloaded",
        revision: 2,
        texts: { "user-v1": "Server user" },
      });
      transport["patchPrompt"].mockRejectedValueOnce(new PromptStudioRequestError(409, "stale"));
      host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="prompt-studio-stale"]')).not.toBeNull();
      }, 4000);
      expect(host().querySelector('[data-testid="prompt-studio-title"]')?.textContent).toContain(
        "Reloaded"
      );
      expect(
        host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-system"] textarea')!
          .value
      ).toBe("System typed");
      expect(
        host().querySelector<HTMLTextAreaElement>('[data-testid="prompt-studio-user"] textarea')!
          .value
      ).toBe("Server user");
      expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1);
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
  });
});
