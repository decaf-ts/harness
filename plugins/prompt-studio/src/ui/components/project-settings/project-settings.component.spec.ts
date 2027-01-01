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
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { promptStudioDate } from "../../helpers/format";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  fakePromptStudioTransport,
  projectView,
  type FakePromptStudioTransport,
} from "../../testing/fake-transport";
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

let fixture: ComponentFixture<DcfHarnessPromptStudioSideMenuComponent>;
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
});
