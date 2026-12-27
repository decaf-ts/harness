import { Component, EnvironmentInjector, InjectionToken, inject, input, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { createEnvironmentInjector } from "@angular/core";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { provideTranslateParser, provideTranslateService, TranslatePipe, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessPreferencesService } from "../../preferences/harness-preferences.service";
import { DcfHarnessNoticesService } from "../../services/notices.service";
import { ThemeModeService } from "../../theme/theme-mode.service";
import { registerOnboardingStep } from "../../onboarding/registry";
import { ONBOARDING_STEP_SLOT } from "../../onboarding/slot";
import type { OnboardingStepHooks } from "../../onboarding/types";
import { DcfHarnessOnboardingPluginsService } from "../../onboarding/onboarding-plugins.service";
import { DcfHarnessOnboardingComponent } from "./onboarding.component";

const EN = {
  test: {
    titles: { one: "Step one title", two: "Step two title", three: "Step three title" },
    description: { one: "First text" },
    body: "Body text",
  },
  onboarding: {
    skip: "Skip for now",
    language: { label: "Language" },
    wizard: { previous: "Back", next: "Next", submit: "Create and start", saving: "Saving…" },
  },
  harness: {
    theme: { system: "Theme: system", light: "Theme: light", dark: "Theme: dark", toggle: "Toggle theme" },
  },
  shell: { menuActions: { brand: "Decaf Harness" } },
  component: { crud_wizard: { steps: "Steps" } },
};

const PT = {
  test: {
    titles: { one: "Título um", two: "Título dois", three: "Título três" },
    description: { one: "Primeiro texto" },
    body: "Texto do corpo",
  },
  onboarding: {
    skip: "Pular por enquanto",
    language: { label: "Idioma" },
    wizard: { previous: "Voltar", next: "Próximo", submit: "Criar e começar", saving: "Salvando…" },
  },
  harness: {
    theme: { system: "Tema: sistema", light: "Tema: claro", dark: "Tema: escuro", toggle: "Alternar esquema de cores" },
  },
  shell: { menuActions: { brand: "Decaf Harness" } },
};

/** Plugin token whose value `complete()` reads inside the injector of the plugin. */
const PLUGIN_TOKEN = new InjectionToken<string>("plugin-token");

@Component({
  standalone: true,
  selector: "test-onboarding-step",
  imports: [TranslatePipe],
  template: `<input data-testid="typed" /><p data-testid="step-body">{{ "test.body" | translate }}</p>`,
})
class TestStepComponent {
  readonly label = input("body");
}

const disposers: Array<() => void> = [];
/** Steps declared before the TestBed is configured: their plugin injector needs it. */
const pending: Array<() => void> = [];

function addStep(
  id: string,
  order: number,
  title: string,
  options: {
    description?: string;
    props?: { skippable?: true; required?: true };
    hooks?: OnboardingStepHooks;
    injector?: EnvironmentInjector | null;
  } = {}
): void {
  pending.push(() => {
    const injector =
      options.injector !== undefined
        ? options.injector
        : createEnvironmentInjector(
            [{ provide: PLUGIN_TOKEN, useValue: `plugin:${id}` }],
            TestBed.inject(EnvironmentInjector)
          );
    disposers.push(
      registerOnboardingStep({
        panel: {
          kind: "panel",
          id,
          slot: ONBOARDING_STEP_SLOT,
          title,
          description: options.description ?? "",
          order,
          ...(options.props ? { props: options.props } : {}),
        },
        load: () => Promise.resolve(TestStepComponent),
        ...(options.hooks ? { hooks: options.hooks } : {}),
        injector,
        siblings: [],
      })
    );
  });
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface Options {
  language?: "en" | "pt";
  onboarding?: string;
  setPluginEnabled?: ReturnType<typeof vi.fn>;
}

async function create(options: Options = {}): Promise<{
  fixture: ComponentFixture<DcfHarnessOnboardingComponent>;
  root: HTMLElement;
  preferences: Record<string, any>;
  saveGeneral: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
}> {
  const general = signal({ language: options.language ?? "en", onboarding: options.onboarding ?? "" });
  const saveGeneral = vi.fn(async (values: Record<string, unknown>) => {
    general.set({ ...general(), ...(values as object) });
    const language = String(values["language"] ?? "");
    if (language === "en" || language === "pt") TestBed.inject(TranslateService).use(language);
    return general();
  });
  const preferences: Record<string, any> = {
    general,
    branding: signal({ harnessName: "" }),
    logoUrl: signal(null),
    loaded: Promise.resolve(),
    saveGeneral,
  };
  TestBed.configureTestingModule({
    imports: [DcfHarnessOnboardingComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessPreferencesService, useValue: preferences },
      {
        provide: DcfHarnessNoticesService,
        useValue: { statuses: signal([]), ready: Promise.resolve(), setPluginEnabled: options.setPluginEnabled ?? vi.fn() },
      },
    ],
  });
  while (pending.length) pending.shift()!();
  const navigate = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.setTranslation("pt", PT);
  translate.use(options.language ?? "en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  const fixture = TestBed.createComponent(DcfHarnessOnboardingComponent);
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement, preferences, saveGeneral, navigate };
}

async function settle(fixture: ComponentFixture<unknown>, ms = 45): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
  fixture.detectChanges();
  await Promise.resolve();
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve, ms));
  fixture.detectChanges();
}

const wizardButtons = (root: HTMLElement): HTMLButtonElement[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>("form button"));

const nextButton = (root: HTMLElement): HTMLButtonElement => wizardButtons(root).at(-1)!;

const backButton = (root: HTMLElement): HTMLButtonElement => wizardButtons(root)[0]!;

const titles = (root: HTMLElement): string[] =>
  Array.from(root.querySelectorAll("nav .sr-only")).map(
    (entry) => entry.querySelector("div")?.textContent?.trim() ?? ""
  );

const region = (root: HTMLElement): HTMLElement => root.querySelector('[data-testid="onboarding-step-region"]')!;

describe("DcfHarnessOnboardingComponent", () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    while (disposers.length) disposers.pop()!();
  });

  it("C5 one page for each panel by order", async () => {
    addStep("third", 30, "test.titles.three", { hooks: { complete: async () => true } });
    addStep("off", 5, "test.titles.three", { injector: null, hooks: { complete: async () => true } });
    addStep("first", 10, "test.titles.one", {
      description: "test.description.one",
      hooks: { complete: async () => true },
    });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    expect(titles(root)).toEqual(["Step one title", "Step two title", "Step three title"]);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
  });

  it("C7 the step decides whether the page moves", async () => {
    const seen: string[] = [];
    let answer = deferred<boolean>();
    let reject = false;
    const hooks: OnboardingStepHooks = {
      complete: () => {
        seen.push(inject(PLUGIN_TOKEN));
        if (reject) return Promise.reject(new Error("refused"));
        return answer.promise;
      },
    };
    addStep("first", 10, "test.titles.one", { hooks });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    const typed = root.querySelector<HTMLInputElement>('[data-testid="typed"]')!;
    typed.value = "typed";
    // Two presses, one call, in the injector of the plugin.
    nextButton(root).click();
    nextButton(root).click();
    await settle(fixture);
    expect(seen).toEqual(["plugin:first"]);
    // While it waits: Back and Next disabled, the content inert.
    expect(nextButton(root).disabled).toBe(true);
    expect(backButton(root).disabled).toBe(true);
    expect(region(root).hasAttribute("inert")).toBe(true);
    // False keeps the page and what was typed.
    answer.resolve(false);
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    expect(root.querySelector<HTMLInputElement>('[data-testid="typed"]')?.value).toBe("typed");
    expect(nextButton(root).disabled).toBe(false);
    expect(region(root).hasAttribute("inert")).toBe(false);
    // A rejection keeps the page too.
    reject = true;
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    expect(root.querySelector<HTMLInputElement>('[data-testid="typed"]')?.value).toBe("typed");
    // True moves.
    reject = false;
    answer = deferred<boolean>();
    nextButton(root).click();
    answer.resolve(true);
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
  });

  it("C8 nothing can be changed while a step works", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const waiting = deferred<boolean>();
    addStep("second", 20, "test.titles.two", { hooks: { complete: () => waiting.promise } });
    const { fixture, root } = await create();
    await settle(fixture);
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(backButton(root).disabled).toBe(false);
    expect(nextButton(root).disabled).toBe(false);
    nextButton(root).click();
    await settle(fixture);
    expect(backButton(root).disabled).toBe(true);
    expect(nextButton(root).disabled).toBe(true);
    expect(region(root).hasAttribute("inert")).toBe(true);
    waiting.resolve(false);
    await settle(fixture);
    expect(backButton(root).disabled).toBe(false);
    expect(region(root).hasAttribute("inert")).toBe(false);
  });

  it("C9 focus and names of the steps", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    addStep("third", 30, "test.titles.three", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    const current = region(root);
    expect(document.activeElement).toBe(current);
    expect(current.getAttribute("aria-label")).toBe("Step two title");
    expect(current.getAttribute("role")).toBe("group");
    expect(titles(root)).toEqual(["Step one title", "Step two title", "Step three title"]);
    const marked = root.querySelectorAll('nav [aria-current="step"]');
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent?.trim()).toBe("2");
  });

  it("C10 language keeps what was typed", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const { fixture, root, saveGeneral } = await create({ language: "pt" });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Título um");
    expect(root.querySelector('[data-testid="step-body"]')?.textContent?.trim()).toBe("Texto do corpo");
    expect(nextButton(root).textContent).toContain("Criar e começar");
    const typed = root.querySelector<HTMLInputElement>('[data-testid="typed"]')!;
    typed.value = "typed";
    root.querySelector<HTMLButtonElement>('[data-testid="onboarding-language"] button')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLElement>('[data-testid="onboarding-language-en"]')!.click();
    await settle(fixture);
    expect(saveGeneral).toHaveBeenCalledWith({ language: "en" });
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    expect(root.querySelector('[data-testid="step-body"]')?.textContent?.trim()).toBe("Body text");
    expect(nextButton(root).textContent).toContain("Create and start");
    expect(root.querySelector<HTMLInputElement>('[data-testid="typed"]')?.value).toBe("typed");
  });

  it("C11 theme applies at once", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    const theme = TestBed.inject(ThemeModeService);
    const spy = vi.spyOn(theme, "setMode");
    root.querySelector<HTMLButtonElement>('[data-testid="onboarding-theme"] button')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLElement>('[data-testid="onboarding-theme-dark"]')!.click();
    await settle(fixture);
    expect(spy).toHaveBeenCalledWith("dark");
    expect(document.documentElement.classList.contains("dcf-palette-dark")).toBe(true);
  });
});
