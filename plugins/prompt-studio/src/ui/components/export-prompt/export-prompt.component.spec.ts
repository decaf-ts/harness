/**
 * @module harness-prompt-studio/ui/components/export-prompt/spec
 * @summary Export prompt dialog: variables question and formats, the Preview action and the
 * completions actions of the workspace opening the dialog and sending the chosen options.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  fakePromptStudioTransport,
  projectView,
  promptStudioPrompt,
  promptStudioSummary,
  type FakePromptStudioTransport,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioRowComponent } from "../row/row.component";
import { DcfHarnessPromptStudioPreviewComponent } from "../preview/preview.component";
import { DcfHarnessPromptStudioWorkspaceComponent } from "../workspace/workspace.component";
import { DcfHarnessPromptStudioExportPromptComponent } from "./export-prompt.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const flat = (node: Element | null | undefined): string =>
  (node?.textContent ?? "").replace(/\s+/g, " ").trim();
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    (fixture as any)?.detectChanges?.();
    check();
  }, 4000);

let fixture: ComponentFixture<any>;
let transport: FakePromptStudioTransport;

const byTestId = (id: string): HTMLElement | null =>
  document.body.querySelector(`[data-testid="${id}"]`);
const clickButton = (id: string): void => {
  const host = document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = host?.querySelector<HTMLButtonElement>("button");
  (button ?? (host as HTMLButtonElement | null))!.click();
};
const pressed = (id: string): string | null => {
  const host = byTestId(id);
  const button = host?.querySelector("button");
  return (button ?? host)?.getAttribute("aria-pressed") ?? null;
};

describe("Export prompt dialog", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    transport = fakePromptStudioTransport();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioExportPromptComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("[C60] asks how to display variables, offers txt, csv, xlsx and json and sends the choice", async () => {
    fixture = TestBed.createComponent(DcfHarnessPromptStudioExportPromptComponent);
    fixture.componentRef.setInput("promptId", "p1");
    fixture.componentRef.setInput("open", true);
    fixture.detectChanges();
    await until(() => expect(byTestId("prompt-studio-export-prompt")).not.toBeNull());
    const body = byTestId("prompt-studio-export-prompt")!;
    expect(flat(byTestId("prompt-studio-export-prompt-variables-question"))).toBe(
      "How to display variables?"
    );
    expect(flat(byTestId("prompt-studio-export-prompt-variables-value"))).toBe("Value");
    expect(flat(byTestId("prompt-studio-export-prompt-variables-name"))).toBe("Name");
    for (const format of ["txt", "csv", "xlsx", "json"]) {
      expect(flat(byTestId(`prompt-studio-export-prompt-format-${format}`))).toBe(format);
    }
    expect(body).not.toBeNull();
    clickButton("prompt-studio-export-prompt-variables-name");
    fixture.detectChanges();
    expect(
      pressed("prompt-studio-export-prompt-variables-name")
    ).toBe("true");
    clickButton("prompt-studio-export-prompt-format-json");
    fixture.detectChanges();
    expect(pressed("prompt-studio-export-prompt-format-json")).toBe("true");
    clickButton("prompt-studio-export-prompt-submit");
    await until(() =>
      expect(transport["exportPrompt"]).toHaveBeenCalledWith("p1", {
        format: "json",
        variables: "name",
      })
    );
    await until(() => expect(byTestId("prompt-studio-export-prompt")).toBeNull());
  });

  it("[C60] Preview offers Export prompt and opens the dialog for its prompt", async () => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioPreviewComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    const view = promptStudioPrompt({ id: "p1", name: "Alpha" });
    fixture = TestBed.createComponent(DcfHarnessPromptStudioPreviewComponent);
    fixture.componentRef.setInput("prompt", view);
    fixture.componentRef.setInput("texts", view.texts);
    fixture.componentRef.setInput("open", true);
    fixture.detectChanges();
    await until(() => expect(byTestId("prompt-studio-preview-export")).not.toBeNull());
    clickButton("prompt-studio-preview-export");
    fixture.detectChanges();
    await until(() => expect(byTestId("prompt-studio-export-prompt")).not.toBeNull());
    expect(flat(byTestId("prompt-studio-export-prompt-variables-question"))).toBe(
      "How to display variables?"
    );
    clickButton("prompt-studio-export-prompt-format-csv");
    fixture.detectChanges();
    clickButton("prompt-studio-export-prompt-submit");
    await until(() =>
      expect(transport["exportPrompt"]).toHaveBeenCalledWith("p1", {
        format: "csv",
        variables: "value",
      })
    );
  });

  it("[C60] the completions actions of the workspace offer Export prompt and open the dialog", async () => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    localStorage.clear();
    const view = promptStudioPrompt({
      id: "p1",
      name: "Alpha",
      revision: 1,
      texts: { "sys-v1": "System text", "user-v1": "User text" },
    });
    transport = fakePromptStudioTransport({
      projects: [projectView({ id: "default", name: "Default", key: "DEF" })],
      prompts: { default: [promptStudioSummary({ id: "p1", name: "Alpha", revision: 1 })] },
      promptViews: { p1: view },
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
    fixture = TestBed.createComponent(DcfHarnessPromptStudioWorkspaceComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await until(() =>
      expect(fixture.nativeElement.querySelector('[data-testid="prompt-studio-row"]')).not.toBeNull()
    );
    fixture.nativeElement
      .querySelector('[data-testid="prompt-studio-row"] [data-action="open"] button')
      .click();
    await until(() =>
      expect(fixture.nativeElement.querySelector('[data-testid="prompt-studio-completions"]')).not.toBeNull()
    );
    fixture.nativeElement
      .querySelector('[data-testid="prompt-studio-export-prompt-open"] button')
      .click();
    fixture.detectChanges();
    await until(() => expect(byTestId("prompt-studio-export-prompt")).not.toBeNull());
    clickButton("prompt-studio-export-prompt-format-txt");
    fixture.detectChanges();
    clickButton("prompt-studio-export-prompt-submit");
    await until(() =>
      expect(transport["exportPrompt"]).toHaveBeenCalledWith("p1", {
        format: "txt",
        variables: "value",
      })
    );
  });
});
