/**
 * @module harness-prompt-studio/ui/components/side-menu/spec
 * @summary Side menu of Prompt Studio: prompts and datasets with counts, search ignoring case,
 * and rename, duplicate and delete (with confirmation; only the confirmed delete sends DELETE).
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
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import type { FakePromptStudioTransport } from "../../testing/fake-transport";
import {
  fakePromptStudioTransport,
  projectView,
  promptStudioDataset,
  promptStudioDatasetView,
  promptStudioPrompt,
  promptStudioSummary,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioRowComponent } from "../row/row.component";
import { DcfHarnessPromptStudioSideMenuComponent } from "./side-menu.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const PROMPTS = [
  promptStudioSummary({ id: "p1", name: "Alpha", revision: 3, completionCount: 5 }),
  promptStudioSummary({ id: "p2", name: "beta", revision: 1, completionCount: 2 }),
];
const DATASETS = [
  promptStudioDataset({ id: "d1", name: "Tickets", itemCount: 7 }),
  promptStudioDataset({ id: "d2", name: "betaSet", itemCount: 4 }),
];

let fixture: ComponentFixture<DcfHarnessPromptStudioSideMenuComponent>;
let transport: FakePromptStudioTransport;

const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
const byTestId = (id: string): HTMLElement | null => host().querySelector(`[data-testid="${id}"]`);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

async function openMenu(promptId: string): Promise<void> {
  const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
    (entry) => entry.textContent?.includes(promptId === "p1" ? "Alpha" : "beta")
  )!;
  row.querySelector<HTMLButtonElement>('[data-action="menu"] button')!.click();
  fixture.detectChanges();
  await until(() => expect(byTestId("prompt-studio-prompt-menu-rename")).not.toBeNull());
}

beforeEach(async () => {
  transport = fakePromptStudioTransport({
    projects: [projectView()],
    promptViews: { p1: { ...promptStudioSummary({ id: "p1", name: "Alpha", revision: 3 }), texts: {} } as never },
    datasetViews: {
      d1: promptStudioDatasetView({ id: "d1", name: "Tickets" }),
      d2: promptStudioDatasetView({ id: "d2", name: "betaSet" }),
    },
  });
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
  fixture.componentRef.setInput("projects", [projectView()]);
  fixture.componentRef.setInput("projectId", "default");
  fixture.componentRef.setInput("prompts", PROMPTS);
  fixture.componentRef.setInput("datasets", DATASETS);
  fixture.detectChanges();
  await until(() => expect(host().querySelectorAll("[data-testid='prompt-studio-row']").length).toBe(4));
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessPromptStudioSideMenuComponent", () => {
  it("lists the prompts and datasets of the chosen project with their counts, using the library list, searchbar and core menu [C74]", () => {
    expect(host().querySelector("ngx-decaf-list")).not.toBeNull();
    expect(host().querySelector("ngx-decaf-searchbar")).not.toBeNull();
    expect(host().querySelector("ngx-decaf-harness-menu")).not.toBeNull();
    const rows = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")];
    const texts = rows.map(
      (row) =>
        `${row.querySelector("[data-slot='row-name']")?.textContent?.trim()} ${row
          .querySelector("[data-slot='row-count']")
          ?.textContent?.replace(/\s+/g, " ")
          .trim()}`
    );
    expect(texts).toEqual([
      "Alpha 5 completions",
      "beta 2 completions",
      "Tickets 7 items",
      "betaSet 4 items",
    ]);
    expect(byTestId("prompt-studio-prompts-section")?.textContent).toContain("Prompts");
    expect(byTestId("prompt-studio-datasets-section")?.textContent).toContain("Datasets");
  });

  it("keeps only prompts and datasets whose name contains the searched text, ignoring case [C75]", async () => {
    const input = host().querySelector<HTMLInputElement>("ngx-decaf-searchbar input")!;
    input.value = "BETA";
    input.dispatchEvent(new Event("input"));
    await until(() => {
      const rows = [...host().querySelectorAll("[data-testid='prompt-studio-row']")];
      expect(rows.length).toBe(2);
    });
    const names = [...host().querySelectorAll("[data-slot='row-name']")].map((entry) =>
      entry.textContent?.trim()
    );
    expect(names).toEqual(["beta", "betaSet"]);
    input.value = "alp";
    input.dispatchEvent(new Event("input"));
    await until(() => {
      expect(host().querySelectorAll("[data-testid='prompt-studio-row']").length).toBe(1);
    });
    expect(host().querySelector("[data-slot='row-name']")?.textContent?.trim()).toBe("Alpha");
    expect(byTestId("prompt-studio-no-datasets")).not.toBeNull();
  });

  it("renames the open prompt with its current revision after an edit [C77]", async () => {
    transport["getPrompt"].mockResolvedValue(
      promptStudioPrompt({ id: "p1", name: "Alpha", revision: 5 }) as never
    );
    await openMenu("p1");
    byTestId("prompt-studio-prompt-menu-rename")!.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain("Rename prompt");
    const renameInput = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-rename-input"] input'
    )!;
    await until(() => expect(renameInput.value).toBe("Alpha"));
    renameInput.value = "Renamed";
    renameInput.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    byTestId("prompt-studio-rename-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() =>
      expect(transport["patchPrompt"]).toHaveBeenCalledWith("p1", { name: "Renamed", revision: 5 })
    );
  });

  it("renames, duplicates and deletes from the prompt menu, asking confirmation before DELETE [C77]", async () => {
    const changed: number[] = [];
    fixture.componentInstance.changedEvent.subscribe(() => changed.push(1));

    await openMenu("p1");
    byTestId("prompt-studio-prompt-menu-rename")!.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain("Rename prompt");
    const renameInput = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-rename-input"] input'
    )!;
    await until(() => expect(renameInput.value).toBe("Alpha"));
    renameInput.value = "Renamed";
    renameInput.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    byTestId("prompt-studio-rename-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() =>
      expect(transport["patchPrompt"]).toHaveBeenCalledWith("p1", { name: "Renamed", revision: 3 })
    );
    await until(() => expect(changed.length).toBe(1));

    const duplicated: string[] = [];
    fixture.componentInstance.duplicateEvent.subscribe((id) => duplicated.push(id));
    await openMenu("p1");
    byTestId("prompt-studio-prompt-menu-duplicate")!.click();
    await until(() => expect(duplicated).toEqual(["p1"]));
    expect(transport["duplicatePrompt"]).not.toHaveBeenCalled();
    expect(changed.length).toBe(1);

    const deleted: string[] = [];
    fixture.componentInstance.deletedEvent.subscribe((id) => deleted.push(id));
    await openMenu("p1");
    byTestId("prompt-studio-prompt-menu-delete")!.click();
    fixture.detectChanges();
    await until(() => expect(byTestId("prompt-studio-delete-modal")).not.toBeNull());
    expect(host().textContent).toContain("Delete Alpha");
    expect(transport["deletePrompt"]).not.toHaveBeenCalled();
    byTestId("prompt-studio-delete-cancel")!.querySelector<HTMLButtonElement>("button")!.click();
    fixture.detectChanges();
    expect(transport["deletePrompt"]).not.toHaveBeenCalled();
    expect(deleted).toEqual([]);

    await openMenu("p1");
    byTestId("prompt-studio-prompt-menu-delete")!.click();
    fixture.detectChanges();
    await until(() => expect(transport["deletePrompt"]).not.toHaveBeenCalled());
    byTestId("prompt-studio-delete-confirm")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => expect(transport["deletePrompt"]).toHaveBeenCalledWith("p1"));
    await until(() => expect(deleted).toEqual(["p1"]));
  });

  it("[C1] the + beside Datasets asks for a new dataset", () => {
    const created: number[] = [];
    fixture.componentInstance.newDatasetEvent.subscribe(() => created.push(1));
    byTestId("prompt-studio-new-dataset")!.querySelector<HTMLButtonElement>("button")!.click();
    expect(created).toEqual([1]);
    expect(transport["createDataset"]).not.toHaveBeenCalled();
  });

  it("[C43] choosing Rename on a dataset row stores the new name through the transport", async () => {
    const changed: number[] = [];
    fixture.componentInstance.changedEvent.subscribe(() => changed.push(1));
    const row = [...host().querySelectorAll<HTMLElement>("[data-testid='prompt-studio-row']")].find(
      (entry) => entry.textContent?.includes("Tickets")
    )!;
    row.querySelector<HTMLButtonElement>('[data-action="menu"] button')!.click();
    fixture.detectChanges();
    await until(() =>
      expect(byTestId("prompt-studio-prompt-menu-rename")).not.toBeNull()
    );
    byTestId("prompt-studio-prompt-menu-rename")!.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain("Rename dataset");
    expect(document.body.textContent).not.toContain("Rename prompt");
    const renameInput = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-rename-input"] input'
    )!;
    await until(() => expect(renameInput.value).toBe("Tickets"));
    renameInput.value = "Support";
    renameInput.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    byTestId("prompt-studio-rename-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() =>
      expect(transport["patchDataset"]).toHaveBeenCalledWith("d1", { name: "Support" })
    );
    await until(() => expect(changed.length).toBe(1));
  });
});
