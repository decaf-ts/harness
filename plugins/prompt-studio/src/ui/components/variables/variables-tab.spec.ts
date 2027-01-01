/**
 * @module harness-prompt-studio/ui/components/variables/tab-spec
 * @summary Saving a text holding a new {{name}} lists the name among the prompt variables with
 * an empty value on the Variables tab.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { ActivatedRoute } from "@angular/router";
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
import {
  fakePromptStudioTransport,
  projectView,
  promptStudioPrompt,
  promptStudioSummary,
  type FakePromptStudioTransport,
} from "../../testing/fake-transport";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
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

let fixture: ComponentFixture<DcfHarnessPromptStudioWorkspaceComponent>;
let transport: FakePromptStudioTransport;

describe("Variables tab with a saved new variable", () => {
  beforeEach(async () => {
    document.body.replaceChildren();
    transport = fakePromptStudioTransport({
      projects: [projectView()],
      prompts: {
        default: [promptStudioSummary({ id: "p1", name: "Alpha", revision: 1 })],
      },
      datasets: {},
      promptViews: { p1: promptStudioPrompt({ id: "p1", name: "Alpha", revision: 1 }) },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioWorkspaceComponent, DcfHarnessPromptStudioRowComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [] } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
        {
          provide: HARNESS_UPDATES,
          useValue: { observe: () => () => undefined },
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
  });

  it("[C28] saving a text with a new {{name}} lists the name with an empty value on the Variables tab", async () => {
    const host = fixture.nativeElement as HTMLElement;
    const row = [...host.querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Alpha")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host.querySelector('[data-testid="prompt-studio-block-editor-user-block"] .cm-editor')
      ).not.toBeNull();
    }, 4000);
    const { EditorView } = await import("@codemirror/view");
    const view = EditorView.findFromDOM(
      host.querySelector(
        '[data-testid="prompt-studio-block-editor-user-block"] .cm-editor'
      ) as HTMLElement
    )!;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: "Hello {{city}}" },
    });
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-save"] button')!.click();
    await vi.waitFor(() => expect(transport["patchPrompt"]).toHaveBeenCalledTimes(1), 4000);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.componentInstance["prompt"]()?.variables).toEqual({ city: "" });
    }, 4000);
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    const variablesTab = tabs.find((tab) => (tab.textContent ?? "").includes("Variables"))!;
    variablesTab.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const input = host.querySelector<HTMLInputElement>(
        '[data-testid="prompt-studio-prompt-variable-input-city"] input'
      );
      expect(input).not.toBeNull();
      expect(input!.value).toBe("");
    }, 4000);
  });
});
