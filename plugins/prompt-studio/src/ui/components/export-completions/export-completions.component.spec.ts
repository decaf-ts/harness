/**
 * @module harness-prompt-studio/ui/components/export-completions/spec
 * @summary Export completions dialog: the flags and formats, the no-filters note disabling the
 * filters switch, and the single-completion export from the card and its completion dialog.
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
  promptStudioCompletion,
  promptStudioPrompt,
  promptStudioSummary,
  type FakePromptStudioTransport,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioRowComponent } from "../row/row.component";
import { DcfHarnessPromptStudioWorkspaceComponent } from "../workspace/workspace.component";
import { DcfHarnessPromptStudioExportCompletionsComponent } from "./export-completions.component";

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

let fixture: ComponentFixture<any>;
let transport: FakePromptStudioTransport;

const byTestId = (id: string): HTMLElement | null =>
  document.body.querySelector(`[data-testid="${id}"]`);
const clickButton = (id: string): void => {
  const host = document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = host?.querySelector<HTMLButtonElement>("button");
  (button ?? (host as HTMLButtonElement | null))!.click();
};
const checkbox = (id: string): HTMLInputElement => {
  const host = document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  return (host?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? host) as HTMLInputElement;
};
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    (fixture as any)?.detectChanges?.();
    check();
  }, 4000);

function mountDialog(inputs: Record<string, unknown> = {}): void {
  document.body.replaceChildren();
  transport = fakePromptStudioTransport();
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioExportCompletionsComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
    ],
  });
  translate();
  fixture = TestBed.createComponent(DcfHarnessPromptStudioExportCompletionsComponent);
  fixture.componentRef.setInput("promptId", "p1");
  fixture.componentRef.setInput("open", true);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
}

async function mountWorkspace(): Promise<void> {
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
    completions: {
      p1: [promptStudioCompletion({ id: "c1", promptId: "p1", output: "Hi there" })],
    },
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
    expect(fixture.nativeElement.querySelector('[data-testid="prompt-studio-completion-c1"]')).not.toBeNull()
  );
}

describe("Export completions dialog", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("[C61] offers the filters switch, the include options and csv, xlsx and json and sends the chosen flags", async () => {
    mountDialog({ filters: { search: "hello" } });
    await until(() => expect(byTestId("prompt-studio-export-completions")).not.toBeNull());
    expect(flat(byTestId("prompt-studio-export-completions-apply"))).toContain(
      "Apply search and filters"
    );
    expect(flat(byTestId("prompt-studio-export-completions-info"))).toContain("Include info");
    expect(flat(byTestId("prompt-studio-export-completions-ratings"))).toContain("Include ratings");
    expect(flat(byTestId("prompt-studio-export-completions-settings"))).toContain(
      "Include model settings"
    );
    expect(flat(byTestId("prompt-studio-export-completions-prompts"))).toContain("Include prompts");
    for (const format of ["csv", "xlsx", "json"]) {
      expect(flat(byTestId(`prompt-studio-export-completions-format-${format}`))).toBe(format);
    }
    expect(checkbox("prompt-studio-export-completions-apply").disabled).toBe(false);
    checkbox("prompt-studio-export-completions-apply").click();
    checkbox("prompt-studio-export-completions-info").click();
    checkbox("prompt-studio-export-completions-ratings").click();
    checkbox("prompt-studio-export-completions-settings").click();
    checkbox("prompt-studio-export-completions-prompts").click();
    fixture.detectChanges();
    clickButton("prompt-studio-export-completions-format-json");
    fixture.detectChanges();
    clickButton("prompt-studio-export-completions-submit");
    await until(() =>
      expect(transport["exportCompletions"]).toHaveBeenCalledWith("p1", {
        format: "json",
        applyFilters: true,
        includeInfo: true,
        includeRatings: true,
        includeSettings: true,
        includePrompts: true,
        filters: { search: "hello" },
      })
    );
  });

  it("[C62] says no search or filters are active and disables Apply search and filters", async () => {
    mountDialog({ filters: undefined });
    await until(() => expect(byTestId("prompt-studio-export-completions")).not.toBeNull());
    expect(flat(byTestId("prompt-studio-export-completions-no-filters"))).toBe(
      "No search or filters active..."
    );
    expect(checkbox("prompt-studio-export-completions-apply").disabled).toBe(true);
    fixture.componentRef.setInput("filters", { rating: ["great"] });
    fixture.detectChanges();
    expect(byTestId("prompt-studio-export-completions-no-filters")).toBeNull();
    expect(checkbox("prompt-studio-export-completions-apply").disabled).toBe(false);
  });

  it("[C63] the completion card and its completion dialog open the export for that one completion and send completionId", async () => {
    await mountWorkspace();
    fixture.nativeElement
      .querySelector('[data-testid="prompt-studio-completion-export"] button')
      .click();
    fixture.detectChanges();
    await until(() => expect(byTestId("prompt-studio-export-completions")).not.toBeNull());
    expect(flat(byTestId("prompt-studio-export-completions-single"))).toContain(
      "selected completion"
    );
    clickButton("prompt-studio-export-completions-submit");
    await until(() =>
      expect(transport["exportCompletions"]).toHaveBeenCalledWith("p1", {
        format: "csv",
        applyFilters: false,
        includeInfo: false,
        includeRatings: false,
        includeSettings: false,
        includePrompts: false,
        completionId: "c1",
      })
    );
    await until(() => expect(byTestId("prompt-studio-export-completions")).toBeNull());
    transport["exportCompletions"].mockClear();

    fixture.nativeElement
      .querySelector('[data-testid="prompt-studio-completion-prompt"] button')
      .click();
    fixture.detectChanges();
    await until(() =>
      expect(byTestId("prompt-studio-prompt-dialog-export")).not.toBeNull()
    );
    clickButton("prompt-studio-prompt-dialog-export");
    fixture.detectChanges();
    await until(() => expect(byTestId("prompt-studio-export-completions")).not.toBeNull());
    expect(flat(byTestId("prompt-studio-export-completions-single"))).toContain(
      "selected completion"
    );
    clickButton("prompt-studio-export-completions-submit");
    await until(() =>
      expect(transport["exportCompletions"]).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({ completionId: "c1" })
      )
    );
  });
});
