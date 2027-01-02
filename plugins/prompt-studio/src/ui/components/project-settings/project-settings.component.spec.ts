/**
 * @module harness-prompt-studio/ui/components/project-settings/spec
 * @summary Project panel opened from the side menu: project name and id, creation date and its
 * variables with add, edit and delete; saving the name sends PATCH /projects/:id.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn, pt as appPt } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import pluginPt from "../../i18n/pt.json";
import { promptStudioDate } from "../../helpers/format";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  fakePromptStudioTransport,
  projectView,
  type FakePromptStudioTransport,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioDashboardComponent } from "../dashboard/dashboard.component";
import { DcfHarnessPromptStudioRowComponent } from "../row/row.component";
import { DcfHarnessPromptStudioSideMenuComponent } from "../side-menu/side-menu.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

let fixture: ComponentFixture<any>;
let transport: FakePromptStudioTransport;
const PROJECT = projectView({ id: "default", name: "Alpha", createdAt: 1_700_000_000_000 });

const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

describe("Project panel from the side menu", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    transport = fakePromptStudioTransport({ projects: [PROJECT] });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioSideMenuComponent, DcfHarnessPromptStudioRowComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioSideMenuComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("projects", [PROJECT]);
    fixture.componentRef.setInput("projectId", "default");
    fixture.componentRef.setInput("prompts", []);
    fixture.componentRef.setInput("datasets", []);
    fixture.componentRef.setInput("projectVariables", { api: "old" });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("[C33] shows the project name, id, creation date and variables; saves the name and the variables", async () => {
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-settings-open"] button')!.click();
    await until(() => expect(document.body.querySelector('[data-testid="prompt-studio-project-settings"]')).not.toBeNull());

    const panel = document.body;
    expect(
      panel.querySelector<HTMLInputElement>('[data-testid="prompt-studio-project-name-input"] input')!.value
    ).toBe("Alpha");
    expect(panel.querySelector('[data-testid="prompt-studio-project-id"]')?.textContent?.trim()).toBe(
      "default"
    );
    expect(panel.querySelector('[data-testid="prompt-studio-project-created"]')?.textContent?.trim()).toBe(
      promptStudioDate(PROJECT.createdAt, "en")
    );
    expect(panel.querySelector('[data-testid="prompt-studio-project-var-value-api"]')?.textContent?.trim()).toBe(
      "old"
    );

    // Saving the name sends PATCH /projects/:id.
    const nameInput = panel.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-project-name-input"] input'
    )!;
    nameInput.value = "Renamed";
    nameInput.dispatchEvent(new Event("input"));
    panel.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-name-save"] button')!.click();
    await until(() => expect(transport["updateProject"]).toHaveBeenCalledWith("default", { name: "Renamed" }));

    // Edit an existing variable, add one, delete it, save the variables.
    const edit = panel.querySelector<HTMLElement>('[data-testid="prompt-studio-project-var-edit-api"]');
    (edit!.querySelector("button") ?? edit!).click();
    await until(() =>
      expect(
        panel.querySelector('[data-testid="prompt-studio-project-var-input-api"] input')
      ).not.toBeNull()
    );
    const valueInput = panel.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-project-var-input-api"] input'
    )!;
    valueInput.value = "new";
    valueInput.dispatchEvent(new Event("input"));
    const addName = panel.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-project-var-add-name"] input'
    )!;
    addName.value = "env";
    addName.dispatchEvent(new Event("input"));
    const addValue = panel.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-project-var-add-value"] input'
    )!;
    addValue.value = "prod";
    addValue.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    panel.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-var-add"] button')!.click();
    await until(() =>
      expect(panel.querySelector('[data-testid="prompt-studio-project-var-row-env"]')).not.toBeNull()
    );
    const remove = panel.querySelector<HTMLElement>('[data-testid="prompt-studio-project-var-delete-env"]');
    (remove!.querySelector("button") ?? remove!).click();
    fixture.detectChanges();
    expect(panel.querySelector('[data-testid="prompt-studio-project-var-row-env"]')).toBeNull();
    panel.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-vars-save"] button')!.click();
    await until(() =>
      expect(transport["putProjectVariables"]).toHaveBeenCalledWith("default", [
        { name: "api", value: "new" },
      ])
    );
  });

  it("[finding 4] saves only the intended change on top of the current server variables", async () => {
    transport["getProjectVariables"].mockResolvedValueOnce([
      { name: "api", value: "old" },
      { name: "addedElsewhere", value: "kept" },
    ]);
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-settings-open"] button')!.click();
    await until(() => expect(document.body.querySelector('[data-testid="prompt-studio-project-settings"]')).not.toBeNull());
    const panel = document.body;
    const edit = panel.querySelector<HTMLElement>('[data-testid="prompt-studio-project-var-edit-api"]');
    (edit!.querySelector("button") ?? edit!).click();
    await until(() =>
      expect(
        panel.querySelector('[data-testid="prompt-studio-project-var-input-api"] input')
      ).not.toBeNull()
    );
    const valueInput = panel.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-project-var-input-api"] input'
    )!;
    valueInput.value = "new";
    valueInput.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    panel.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-vars-save"] button')!.click();
    await until(() =>
      expect(transport["putProjectVariables"]).toHaveBeenCalledWith("default", [
        { name: "api", value: "new" },
        { name: "addedElsewhere", value: "kept" },
      ])
    );
  });

  async function chooseFile(
    buttonTestId: string,
    file: File
  ): Promise<void> {
    const pickedBox: { input: HTMLInputElement | null } = { input: null };
    vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
      this: HTMLInputElement
    ) {
      if (this.type === "file") pickedBox.input = this;
    });
    const button = document.body.querySelector<HTMLElement>(`[data-testid="${buttonTestId}"]`);
    (button!.querySelector("button") ?? button!).click();
    await until(() => expect(pickedBox.input).not.toBeNull());
    const input = pickedBox.input!;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(new Event("change"));
  }

  const projectFile = (): File =>
    new File(
      [JSON.stringify({ format: "prompt-studio", version: 1, variables: {}, datasets: [], prompts: [] })],
      "project.json",
      { type: "application/json" }
    );

  const forgeFileBody = {
    info: { createdAt: "2027-01-02T14:38:10.709Z", appVersion: "0.18.0", exportVersion: 4 },
    data: {
      prompts: { promptList: [] },
      variables: { variableList: [] },
      datasets: { datasetList: [] },
      outputs: { outputList: [] },
    },
  };

  const forgeFile = (): File =>
    new File([JSON.stringify(forgeFileBody)], "PROMPTMETHEUS_2027-01-02.json", {
      type: "application/json",
    });

  it("[C64] Export project asks whether completions go in and sends completions=1 only when confirmed", async () => {
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-settings-open"] button')!.click();
    await until(() => expect(document.body.querySelector('[data-testid="prompt-studio-project-settings"]')).not.toBeNull());
    const panel = document.body;
    panel.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-export"] button')!.click();
    fixture.detectChanges();
    await until(() =>
      expect(panel.querySelector('[data-testid="prompt-studio-project-export-question"]')).not.toBeNull()
    );
    expect(
      (panel.querySelector('[data-testid="prompt-studio-project-export-question"]')?.textContent ?? "").trim()
    ).toBe("Include completions in the project file?");
    expect(
      panel.querySelector('[data-testid="prompt-studio-project-export-modal"] [data-testid="dialog-dialog"]')
        ?.className
    ).toContain("max-w-lg");
    expect(transport["exportProject"]).not.toHaveBeenCalled();
    panel
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-export-confirm"] button')!
      .click();
    await until(() =>
      expect(transport["exportProject"]).toHaveBeenCalledWith("default", { completions: true })
    );
    await until(() =>
      expect(panel.querySelector('[data-testid="prompt-studio-project-export-question"]')).toBeNull()
    );
    transport["exportProject"].mockClear();
    panel.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-export"] button')!.click();
    fixture.detectChanges();
    await until(() =>
      expect(panel.querySelector('[data-testid="prompt-studio-project-export-without-completions"]')).not.toBeNull()
    );
    expect(transport["exportProject"]).not.toHaveBeenCalled();
    panel
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-export-without-completions"] button')!
      .click();
    await until(() =>
      expect(transport["exportProject"]).toHaveBeenCalledWith("default", { completions: false })
    );
  });

  it("[C65] the project panel imports a picked project file and shows the imported counts", async () => {
    transport["importProject"].mockResolvedValue({
      prompts: 2,
      datasets: 1,
      items: 3,
      variables: 1,
      evaluators: 2,
      completions: 4,
      codeEvaluatorsOff: [],
      keptVariables: [],
    });
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-settings-open"] button')!.click();
    await until(() => expect(document.body.querySelector('[data-testid="prompt-studio-project-settings"]')).not.toBeNull());
    const panel = document.body;
    await chooseFile("prompt-studio-project-import", projectFile());
    await until(() =>
      expect(transport["importProject"]).toHaveBeenCalledWith("default", {
        format: "prompt-studio",
        version: 1,
        variables: {},
        datasets: [],
        prompts: [],
      })
    );
    await until(() =>
      expect(panel.querySelector('[data-testid="prompt-studio-import-result"]')).not.toBeNull()
    );
    const counts = (panel.querySelector('[data-testid="prompt-studio-import-counts"]')?.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
    expect(counts).toContain("2 prompts");
    expect(counts).toContain("1 datasets");
    expect(counts).toContain("3 items");
    expect(counts).toContain("1 variables");
    expect(counts).toContain("2 evaluators");
    expect(counts).toContain("4 completions");
  });

  it("[C66] after an import the panel lists the kept variable names with their stored values", async () => {
    transport["importProject"].mockResolvedValue({
      prompts: 1,
      datasets: 0,
      items: 0,
      variables: 0,
      evaluators: 0,
      completions: 0,
      codeEvaluatorsOff: [],
      keptVariables: ["shared"],
    });
    transport["getProjectVariables"].mockResolvedValue([{ name: "shared", value: "stored" }]);
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-settings-open"] button')!.click();
    await until(() => expect(document.body.querySelector('[data-testid="prompt-studio-project-settings"]')).not.toBeNull());
    const panel = document.body;
    await chooseFile("prompt-studio-project-import", projectFile());
    await until(() =>
      expect(panel.querySelector('[data-testid="prompt-studio-import-kept-shared"]')).not.toBeNull()
    );
    const keptRow = (panel.querySelector('[data-testid="prompt-studio-import-kept-shared"]')?.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
    expect(keptRow).toContain("shared");
    expect(keptRow).toContain("stored");
  });

  it("[C69] the project panel offers Import Forge Project beside Import Project and submits a Forge export file", async () => {
    transport["importProject"].mockResolvedValue({
      prompts: 2,
      datasets: 1,
      items: 2,
      variables: 0,
      evaluators: 0,
      completions: 0,
      codeEvaluatorsOff: [],
      keptVariables: ["company_name"],
      notices: [{ code: "outputsSkipped", count: 2 }],
    });
    transport["getProjectVariables"].mockResolvedValue([
      { name: "company_name", value: "Stored Co" },
    ]);
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-settings-open"] button')!.click();
    await until(() => expect(document.body.querySelector('[data-testid="prompt-studio-project-settings"]')).not.toBeNull());
    const panel = document.body;
    expect(panel.querySelector('[data-testid="prompt-studio-project-import"]')).not.toBeNull();
    const forgeButton = panel.querySelector('[data-testid="prompt-studio-project-import-forge"]');
    expect(forgeButton).not.toBeNull();
    expect(forgeButton!.textContent ?? "").toContain("Import Forge Project");
    await chooseFile("prompt-studio-project-import-forge", forgeFile());
    await until(() =>
      expect(transport["importProject"]).toHaveBeenCalledWith("default", forgeFileBody)
    );
    await until(() =>
      expect(panel.querySelector('[data-testid="prompt-studio-import-notice"]')).not.toBeNull()
    );
    expect(
      (panel.querySelector('[data-testid="prompt-studio-import-notice"]')?.textContent ?? "").trim()
    ).toBe("2 outputs from the Forge export were not imported.");
    const keptRow = (
      panel.querySelector('[data-testid="prompt-studio-import-kept-company_name"]')?.textContent ?? ""
    )
      .replace(/\s+/g, " ")
      .trim();
    expect(keptRow).toContain("company_name");
    expect(keptRow).toContain("Stored Co");
  });

  it("[finding 7] the Portuguese Forge import label does not read as capitalized 'do Forge'", async () => {
    const service = TestBed.inject(TranslateService);
    const base = appPt as unknown as { harness?: Record<string, unknown> };
    service.setTranslation("pt", {
      ...(appPt as object),
      harness: { ...(base.harness ?? {}), ...pluginPt.harness },
    });
    service.use("pt");
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-project-settings-open"] button')!.click();
    await until(() => expect(document.body.querySelector('[data-testid="prompt-studio-project-settings"]')).not.toBeNull());
    const label = (
      document.body.querySelector('[data-testid="prompt-studio-project-import-forge"]')?.textContent ?? ""
    ).replace(/\s+/g, " ").trim();
    expect(label).toBe("Importar projeto Forge");
    expect(label.toLowerCase()).not.toContain("do forge");
  });

  it("[C65] the empty project view imports a project file and shows the imported counts", async () => {
    fixture.destroy();
    document.body.replaceChildren();
    transport = fakePromptStudioTransport({
      projects: [PROJECT],
      importResult: {
        prompts: 2,
        datasets: 1,
        items: 3,
        variables: 1,
        evaluators: 2,
        completions: 4,
        codeEvaluatorsOff: [],
      keptVariables: ["shared"],
      },
      projectVariables: { default: { shared: "stored" } },
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioDashboardComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    const dashboard = TestBed.createComponent(DcfHarnessPromptStudioDashboardComponent);
    fixture = dashboard;
    dashboard.componentRef.setInput("projectId", "default");
    dashboard.componentRef.setInput("hasPrompts", false);
    document.body.appendChild(dashboard.nativeElement);
    dashboard.detectChanges();
    await until(() =>
      expect(document.body.querySelector('[data-testid="prompt-studio-dashboard-import"]')).not.toBeNull()
    );
    expect(
      document.body.querySelector('[data-testid="prompt-studio-dashboard-import-forge"]')
    ).not.toBeNull();
    await chooseFile("prompt-studio-dashboard-import", projectFile());
    await until(() =>
      expect(transport["importProject"]).toHaveBeenCalledWith("default", {
        format: "prompt-studio",
        version: 1,
        variables: {},
        datasets: [],
        prompts: [],
      })
    );
    await until(() =>
      expect(document.body.querySelector('[data-testid="prompt-studio-import-result"]')).not.toBeNull()
    );
    const counts = (
      document.body.querySelector('[data-testid="prompt-studio-import-counts"]')?.textContent ?? ""
    )
      .replace(/\s+/g, " ")
      .trim();
    expect(counts).toContain("2 prompts");
    expect(counts).toContain("4 completions");
    const kept = (
      document.body.querySelector('[data-testid="prompt-studio-import-kept-shared"]')?.textContent ?? ""
    )
      .replace(/\s+/g, " ")
      .trim();
    expect(kept).toContain("shared");
    expect(kept).toContain("stored");
  });
});
