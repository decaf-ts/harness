import { Component, EnvironmentInjector, InjectionToken, inject, input, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import type { Routes } from "@angular/router";
import { createEnvironmentInjector } from "@angular/core";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import { provideTranslateParser, provideTranslateService, TranslatePipe, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enCatalogue from "../../i18n/en.json";
import ptCatalogue from "../../i18n/pt.json";
import { OnboardingAccountPanel } from "../../panels";
import { HarnessPreferencesService } from "../../preferences/harness-preferences.service";
import { HARNESS_PROVIDERS_API } from "../../preferences/harness-providers-api";
import { DcfHarnessNoticesService } from "../../services/notices.service";
import { DcfHarnessOnboardingService } from "../../onboarding/onboarding.service";
import { registerOnboardingStep } from "../../onboarding/registry";
import { ONBOARDING_STEP_SLOT } from "../../onboarding/slot";
import type { OnboardingStepHooks } from "../../onboarding/types";
import { DcfHarnessOnboardingComponent } from "./onboarding.component";

const EN = {
  test: {
    titles: { one: "Step one title", two: "Step two title", three: "Step three title" },
    description: { one: "First text" },
    body: "Body text",
  },
  onboarding: {
    skip: "Skip for now",
    language: { label: "Language", error: "The language could not be saved. Try again." },
    reopened: { back: "Back to Settings" },
    end: { error: "It could not be saved. Try again." },
    wizard: { previous: "Back", next: "Next", submit: "Finish", saving: "Saving…" },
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
    language: { label: "Idioma", error: "Não foi possível salvar o idioma. Tente de novo." },
    reopened: { back: "Voltar às Configurações" },
    end: { error: "Não foi possível salvar. Tente de novo." },
    wizard: { previous: "Voltar", next: "Próximo", submit: "Concluir", saving: "Salvando…" },
  },
  harness: {
    theme: { system: "Tema: sistema", light: "Tema: claro", dark: "Tema: escuro", toggle: "Alternar esquema de cores" },
  },
  shell: { menuActions: { brand: "Decaf Harness" } },
};

/** Plugin token whose value `complete()` reads inside the injector of the plugin. */
const PLUGIN_TOKEN = new InjectionToken<string>("plugin-token");

@Component({ standalone: true, selector: "test-blank", template: "" })
class BlankComponent {}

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
  generalRead?: boolean;
  generalReady?: Promise<void>;
  realNavigation?: boolean;
  routes?: Routes;
  providers?: () => Promise<unknown[]>;
  trace?: string[];
  beforeSave?: (values: Record<string, unknown>) => void | Promise<void>;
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
  const trace = options.trace;
  const saveGeneral = vi.fn(async (values: Record<string, unknown>) => {
    if (trace && "onboarding" in values) trace.push(`save:${String(values["onboarding"])}`);
    if (options.beforeSave) await options.beforeSave(values);
    general.set({ ...general(), ...(values as object) });
    const language = String(values["language"] ?? "");
    if (language === "en" || language === "pt") TestBed.inject(TranslateService).use(language);
    return general();
  });
  const preferences: Record<string, any> = {
    general,
    generalLoaded: signal(options.generalRead ?? true),
    generalReady: options.generalReady ?? Promise.resolve(),
    branding: signal({ harnessName: "" }),
    logoUrl: signal(null),
    loaded: Promise.resolve(),
    saveGeneral,
  };
  TestBed.configureTestingModule({
    imports: [DcfHarnessOnboardingComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter(options.routes ?? []),
      { provide: HarnessPreferencesService, useValue: preferences },
      {
        provide: HARNESS_PROVIDERS_API,
        useValue: {
          aiProviders: options.providers ?? (async () => []),
          providerDefault: async () => null,
          setProviderDefault: async (provider: string, model: string) => ({ provider, model }),
        },
      },
      {
        provide: DcfHarnessNoticesService,
        useValue: { statuses: signal([]), ready: Promise.resolve(), setPluginEnabled: options.setPluginEnabled ?? vi.fn() },
      },
    ],
  });
  while (pending.length) pending.shift()!();
  const router = TestBed.inject(Router);
  const originalNavigate = router.navigateByUrl.bind(router);
  const navigate = vi.spyOn(router, "navigateByUrl").mockImplementation(((url: unknown, extras?: unknown) => {
    trace?.push(`navigate:${String(url)}`);
    return options.realNavigation ? originalNavigate(url as never, extras as never) : Promise.resolve(true);
  }) as never);
  navigate.mockClear();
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
    expect(nextButton(root).textContent).toContain("Concluir");
    const typed = root.querySelector<HTMLInputElement>('[data-testid="typed"]')!;
    typed.value = "typed";
    root.querySelector<HTMLButtonElement>('[data-testid="onboarding-language"] button')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLElement>('[data-testid="onboarding-language-en"]')!.click();
    await settle(fixture);
    expect(saveGeneral).toHaveBeenCalledWith({ language: "en" });
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    expect(root.querySelector('[data-testid="step-body"]')?.textContent?.trim()).toBe("Body text");
    expect(nextButton(root).textContent).toContain("Finish");
    expect(root.querySelector<HTMLInputElement>('[data-testid="typed"]')?.value).toBe("typed");
  });

  it("C11 the window is always dark, with no theme selector", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    // The page stays light; the window paints itself dark.
    expect(document.documentElement.classList.contains("dcf-palette-dark")).toBe(false);
    const window = root.querySelector('[data-testid="onboarding-window"]')!;
    expect(window.classList.contains("dcf-palette-dark")).toBe(true);
    expect(root.querySelector('[data-testid="onboarding-theme"]')).toBeNull();
    expect(root.querySelector('[data-testid="onboarding-language"]')).not.toBeNull();
  });

  it("C59 the brand is inside the card, above the steps, the same in every step; the column is centred at any size and the brand is one line only by window size", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    const brand = root.querySelector("h1")!;
    const inner = root.querySelector('[data-testid="onboarding-window"] > div')!;
    const column = root.querySelector('[data-testid="onboarding-column"]')!;
    const page = root.querySelector('[data-testid="onboarding-window"]')!;
    expect(page.className).toContain("fixed");
    expect(page.className).toContain("inset-0");
    expect(page.className).toContain("overflow-y-auto");
    expect(page.className).toContain("[scrollbar-width:none]!");
    expect(page.className).toContain("[&::-webkit-scrollbar]:hidden!");
    expect(inner.className).toContain("min-h-full");
    expect(inner.className).toContain("items-center");
    expect(column.className).toContain("my-auto");
    expect(column.className).toContain("w-full");
    expect(column.className).toContain("items-center");
    expect(column.className).not.toContain("min-h-");
    for (const page of [1, 2]) {
      const card = root.querySelector('[data-testid="onboarding-card"]')!;
      expect(card.contains(brand)).toBe(true);
      const wizard = card.querySelector("ngx-decaf-crud-wizard")!;
      expect(brand.compareDocumentPosition(wizard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Stacked in every step at a tall window; one line only by window size, never by the step.
      expect(brand.className).toContain("flex-col");
      expect(brand.className).toContain("[@media(max-height:880px)]:flex-row");
      expect(brand.className).not.toContain("group-has");
      expect(brand.querySelector("img")!.className).toContain("size-14");
      expect(brand.querySelector("img")!.className).toContain("[@media(max-height:880px)]:size-8");
      expect(brand.querySelector("img")!.className).not.toContain("group-has");
      expect(root.querySelectorAll("h1")).toHaveLength(1);
      if (page === 1) {
        nextButton(root).click();
        await settle(fixture);
      }
    }
  });

  it("C53 where it continues and what it stores: starts at the stored step, stores each next id and none by Back", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    addStep("third", 30, "test.titles.three", { hooks: { complete: async () => true } });
    const { fixture, root, saveGeneral } = await create({ onboarding: "second" });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(root.querySelector('[data-testid="onboarding-back-to-settings"]')).toBeNull();
    // The opening writes the step it shows even when it is the same one, so a refused write is seen.
    expect(saveGeneral).toHaveBeenCalledWith({ onboarding: "second" });
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step three title");
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "third" });
    const calls = saveGeneral.mock.calls.length;
    backButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(saveGeneral.mock.calls.length).toBe(calls);
  });

  it("C53 where it continues and what it stores: stores the first id before complete and opens the first step for an unknown id", async () => {
    const trace: string[] = [];
    addStep("first", 10, "test.titles.one", {
      hooks: {
        complete: async () => {
          trace.push("complete:first");
          return true;
        },
      },
    });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    const { fixture, root } = await create({ onboarding: "no.such.step", trace });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    nextButton(root).click();
    await settle(fixture);
    expect(trace).toEqual(["save:first", "complete:first", "save:second"]);
  });

  it("C54 never holds a person who cannot store", async () => {
    // Empty or stored at the first step: the first write of the opening is refused by a limited device.
    for (const onboarding of ["", "first"]) {
      TestBed.resetTestingModule();
      addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
      const { fixture, root, navigate, saveGeneral } = await create({
        onboarding,
        beforeSave: (values) => {
          if ("onboarding" in values) throw Object.assign(new Error("refused"), { status: 403 });
        },
      });
      await settle(fixture);
      expect(saveGeneral).toHaveBeenCalledWith({ onboarding: "first" });
      expect(navigate).toHaveBeenCalledWith("/home", { replaceUrl: true });
      expect(root.querySelector("h2")).toBeNull();
      const service = TestBed.inject(DcfHarnessOnboardingService);
      expect(await service.homeEntry()).toBe("home");
    }
  });

  it("C54 skip leaves when done is refused by a limited device, and Home stays Home", async () => {
    addStep("first", 10, "test.titles.one", {
      props: { skippable: true },
      hooks: { complete: async () => true },
    });
    const { fixture, root, navigate } = await create({
      onboarding: "first",
      beforeSave: (values) => {
        if (values["onboarding"] === "done") throw Object.assign(new Error("refused"), { status: 403 });
      },
    });
    await settle(fixture);
    const skip = root.querySelector<HTMLButtonElement>('[data-testid="onboarding-skip"] button')!;
    skip.click();
    await settle(fixture);
    expect(navigate).toHaveBeenCalledWith("/home", { replaceUrl: true });
    expect(root.querySelector('[data-testid="onboarding-end-error"]')).toBeNull();
    const service = TestBed.inject(DcfHarnessOnboardingService);
    expect(await service.homeEntry()).toBe("home");
  });

  it("C55 done is stored before leaving", async () => {
    const trace: string[] = [];
    let refuseDone = true;
    const completeSecond = vi.fn(async () => {
      trace.push("complete:second");
      return true;
    });
    const leave = vi.fn(async () => {
      trace.push("leave");
      return "/workspace/w1";
    });
    addStep("first", 10, "test.titles.one", {
      hooks: {
        complete: async () => {
          trace.push("complete:first");
          return true;
        },
      },
    });
    addStep("second", 20, "test.titles.two", {
      props: { skippable: true },
      hooks: { complete: completeSecond, leave },
    });
    const { fixture, root, navigate, saveGeneral } = await create({
      onboarding: "",
      trace,
      beforeSave: (values) => {
        if (values["onboarding"] === "done" && refuseDone) throw Object.assign(new Error("refused"), { status: 500 });
      },
    });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    const before = completeSecond.mock.calls.length;
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(root.querySelector('[data-testid="onboarding-end-error"]')?.textContent?.trim()).toBe("It could not be saved. Try again.");
    expect(navigate).not.toHaveBeenCalled();
    expect(completeSecond).toHaveBeenCalledTimes(before + 1);
    refuseDone = false;
    nextButton(root).click();
    await settle(fixture);
    expect(completeSecond).toHaveBeenCalledTimes(before + 1);
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "done" });
    expect(navigate).toHaveBeenCalledWith("/workspace/w1", { replaceUrl: true });
    const completeAt = trace.lastIndexOf("complete:second");
    const doneAt = trace.lastIndexOf("save:done");
    const leaveAt = trace.lastIndexOf("leave");
    const navigateAt = trace.lastIndexOf("navigate:/workspace/w1");
    expect(completeAt).toBeGreaterThanOrEqual(0);
    expect(doneAt).toBeGreaterThan(completeAt);
    expect(leaveAt).toBeGreaterThan(doneAt);
    expect(navigateAt).toBeGreaterThan(leaveAt);
  });

  it("C55/C31 done is stored before leaving: skipping stores done too, creates nothing and opens the workspace of the step", async () => {
    const trace: string[] = [];
    let refuseDone = true;
    const completeSecond = vi.fn(async () => true);
    const leave = vi.fn(async () => {
      trace.push("leave");
      return "/workspace/active";
    });
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", {
      props: { skippable: true },
      hooks: { complete: completeSecond, leave },
    });
    const { fixture, root, navigate, saveGeneral } = await create({
      onboarding: "",
      trace,
      beforeSave: (values) => {
        if (values["onboarding"] === "done" && refuseDone) throw Object.assign(new Error("refused"), { status: 500 });
      },
    });
    await settle(fixture);
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    const skip = root.querySelector<HTMLButtonElement>('[data-testid="onboarding-skip"] button')!;
    skip.click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(root.querySelector('[data-testid="onboarding-end-error"]')?.textContent?.trim()).toBe("It could not be saved. Try again.");
    expect(navigate).not.toHaveBeenCalled();
    refuseDone = false;
    skip.click();
    await settle(fixture);
    expect(completeSecond).not.toHaveBeenCalled();
    expect(leave).toHaveBeenCalledTimes(1);
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "done" });
    expect(navigate).toHaveBeenCalledWith("/workspace/active", { replaceUrl: true });
    expect(trace.lastIndexOf("save:done")).toBeLessThan(trace.lastIndexOf("leave"));
    expect(trace.lastIndexOf("leave")).toBeLessThan(trace.lastIndexOf("navigate:/workspace/active"));
  });

  it("C56 the reopened window leaves by Back to Settings, calling closed of each step and storing nothing", async () => {
    const closedFirst = vi.fn();
    const closedSecond = vi.fn();
    addStep("first", 10, "test.titles.one", {
      props: { required: true },
      hooks: { complete: async () => true, closed: closedFirst },
    });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true, closed: closedSecond } });
    const { fixture, root, saveGeneral, navigate } = await create({ onboarding: "done" });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    expect(saveGeneral).not.toHaveBeenCalled();
    const back = root.querySelector<HTMLButtonElement>('[data-testid="onboarding-back-to-settings"] button');
    expect(back).not.toBeNull();
    back!.click();
    await settle(fixture);
    expect(closedFirst).toHaveBeenCalledTimes(1);
    expect(closedSecond).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/settings/general", { replaceUrl: true });
    expect(saveGeneral).not.toHaveBeenCalled();
  });

  it("C56 the reopened window finishes without storing progress", async () => {
    const closedSecond = vi.fn();
    const leave = vi.fn(async () => "/workspace/w2");
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true, leave, closed: closedSecond } });
    const { fixture, root, saveGeneral, navigate } = await create({ onboarding: "done" });
    await settle(fixture);
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    nextButton(root).click();
    await settle(fixture);
    expect(saveGeneral).not.toHaveBeenCalled();
    expect(closedSecond).toHaveBeenCalledTimes(1);
    expect(leave).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/workspace/w2", { replaceUrl: true });
  });

  it("C52 the window shows a spinner in the card while the general settings have not answered", async () => {
    let answerGeneral!: () => void;
    const generalReady = new Promise<void>((resolve) => (answerGeneral = resolve));
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const { fixture, root } = await create({ generalReady });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="onboarding-loading"] [role="status"], [data-testid="onboarding-loading"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="onboarding-card"] ngx-decaf-crud-wizard')).toBeNull();
    answerGeneral();
    await settle(fixture);
    expect(root.querySelector('[data-testid="onboarding-loading"]')).toBeNull();
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
  });

  it("C16 a refused language choice is told", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const { fixture, root } = await create({
      language: "pt",
      beforeSave: (values) => {
        if ("language" in values) throw Object.assign(new Error("refused"), { status: 403 });
      },
    });
    await settle(fixture);
    root.querySelector<HTMLButtonElement>('[data-testid="onboarding-language"] button')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLElement>('[data-testid="onboarding-language-en"]')!.click();
    await settle(fixture);
    expect(root.querySelector('[data-testid="onboarding-language-error"]')?.textContent?.trim()).toContain(
      "Não foi possível salvar o idioma. Tente de novo."
    );
  });

  it("C9 Enter in a field presses Next and the window moves the focus the step asked for", async () => {
    const holder: { core?: DcfHarnessOnboardingService } = {};
    addStep("first", 10, "test.titles.one", {
      hooks: {
        complete: async () => {
          holder.core?.requestFocus('[data-testid="typed"]');
          return false;
        },
      },
    });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    holder.core = TestBed.inject(DcfHarnessOnboardingService);
    await settle(fixture);
    const typed = root.querySelector<HTMLInputElement>('[data-testid="typed"]')!;
    typed.focus();
    typed.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle(fixture);
    expect(document.activeElement).toBe(typed);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
  });

  it("C9 Enter in a field presses Next and moves when the step answers true", async () => {
    const complete = vi.fn(async () => true);
    addStep("first", 10, "test.titles.one", { hooks: { complete } });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    const typed = root.querySelector<HTMLInputElement>('[data-testid="typed"]')!;
    typed.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle(fixture);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
  });

  it("Enter presses Next once, and not in an open list", async () => {
    const complete = vi.fn(async () => false);
    addStep("first", 10, "test.titles.one", { hooks: { complete } });
    const { fixture, root } = await create();
    await settle(fixture);
    const typed = root.querySelector<HTMLInputElement>('[data-testid="typed"]')!;
    const enter = async (target: HTMLElement, more: KeyboardEventInit = {}): Promise<void> => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...more }));
      await settle(fixture);
    };
    await enter(typed, { isComposing: true });
    await enter(typed, { repeat: true });
    typed.setAttribute("aria-expanded", "true");
    await enter(typed);
    typed.removeAttribute("aria-expanded");
    const inside = (holder: string): HTMLInputElement => {
      const box = region(root).appendChild(document.createElement("div"));
      box.setAttribute("role", holder);
      return box.appendChild(document.createElement("input"));
    };
    for (const holder of ["listbox", "menu", "dialog"]) await enter(inside(holder));
    const button = region(root).appendChild(document.createElement("input"));
    button.type = "button";
    await enter(button);
    for (const tag of ["textarea", "button", "a", "div"]) await enter(region(root).appendChild(document.createElement(tag)));
    expect(complete).not.toHaveBeenCalled();
    // A closed list is a field like any other.
    typed.setAttribute("role", "combobox");
    typed.setAttribute("aria-expanded", "false");
    await enter(typed);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("C9 the window gives the focus back to Next when a kept step asks for none", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => false } });
    const { fixture, root } = await create();
    await settle(fixture);
    nextButton(root).click();
    await settle(fixture);
    expect(document.activeElement).toBe(nextButton(root));
  });

  it("C56 a window kept alive after the end opens again at step 1, with the router", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", {
      hooks: { complete: async () => true, leave: async () => "/done" },
    });
    const routes: Routes = [
      { path: "onboarding", component: BlankComponent },
      { path: "done", component: BlankComponent },
      { path: "settings/general", component: BlankComponent },
    ];
    const { fixture, root, saveGeneral } = await create({ onboarding: "", routes, realNavigation: true });
    const router = TestBed.inject(Router);
    await settle(fixture);
    nextButton(root).click();
    await settle(fixture);
    nextButton(root).click();
    await vi.waitFor(() => fixture.detectChanges());
    await vi.waitFor(() => expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title"));
    await settle(fixture);
    // The second Next finished the window: the real router went to /done and this component stays.
    await vi.waitFor(() => expect(router.url).toBe("/done"));
    await settle(fixture);
    saveGeneral.mockClear();
    await router.navigateByUrl("/settings/general");
    await settle(fixture);
    await router.navigateByUrl("/onboarding");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    });
    expect(root.querySelector('[data-testid="onboarding-back-to-settings"]')).not.toBeNull();
    expect(saveGeneral).not.toHaveBeenCalled();
  });

  it("C30 the window lists core.account after the workspace step, always skippable and never required", () => {
    const panel = getPluginContributions(OnboardingAccountPanel, "panel")[0];
    expect(panel).toMatchObject({
      id: "core.account",
      pluginId: "core",
      slot: ONBOARDING_STEP_SLOT,
      order: 40,
      title: "onboarding.account.title",
      description: "onboarding.account.description",
      props: { skippable: true },
    });
    expect(panel?.props?.["required"]).toBeUndefined();
    expect(enCatalogue.onboarding.wizard.submit).toBe("Finish");
    expect(ptCatalogue.onboarding.wizard.submit).toBe("Concluir");
  });

  it("C30 a stored step id from before continues there and reaches the account step at the end", async () => {
    addStep("providers.onboarding", 10, "test.titles.three", {
      props: { skippable: true },
      hooks: { complete: async () => true },
    });
    addStep("workspaces.onboarding", 30, "test.titles.one", {
      props: { skippable: true },
      hooks: { complete: async () => true },
    });
    addStep("core.account", 40, "test.titles.two", {
      props: { skippable: true },
      hooks: { complete: async () => true },
    });
    const { fixture, root } = await create({ onboarding: "workspaces.onboarding" });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
  });

  it("C30 Skip on a middle step shows the next one without complete() and stores progress as Next does", async () => {
    const completeWorkspace = vi.fn(async () => true);
    const completeAccount = vi.fn(async () => true);
    addStep("workspaces.onboarding", 30, "test.titles.one", {
      props: { skippable: true },
      hooks: { complete: completeWorkspace },
    });
    addStep("core.account", 40, "test.titles.two", {
      props: { skippable: true },
      hooks: { complete: completeAccount },
    });
    const { fixture, root, saveGeneral } = await create({
      onboarding: "",
      trace: [],
    });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step one title");
    const skip = root.querySelector<HTMLButtonElement>('[data-testid="onboarding-skip"] button')!;
    skip.click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(completeWorkspace).not.toHaveBeenCalled();
    expect(completeAccount).not.toHaveBeenCalled();
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "core.account" });
  });

  it("C31 Finish on the last step stores done and opens the workspace of the workspace step", async () => {
    const trace: string[] = [];
    const leave = vi.fn(async () => {
      trace.push("leave");
      return "/workspace/w1";
    });
    addStep("workspaces.onboarding", 30, "test.titles.one", {
      props: { skippable: true },
      hooks: { complete: async () => true, leave },
    });
    addStep("core.account", 40, "test.titles.two", {
      props: { skippable: true },
      hooks: { complete: async () => true },
    });
    const { fixture, root, navigate, saveGeneral } = await create({ onboarding: "", trace });
    await settle(fixture);
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(nextButton(root).textContent).toContain("Finish");
    nextButton(root).click();
    await settle(fixture);
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "done" });
    expect(navigate).toHaveBeenCalledWith("/workspace/w1", { replaceUrl: true });
    expect(trace.lastIndexOf("save:done")).toBeLessThan(trace.lastIndexOf("leave"));
    expect(trace.lastIndexOf("leave")).toBeLessThan(trace.lastIndexOf("navigate:/workspace/w1"));
  });

  it("C31 Skip on the last step stores done and opens the workspace of the step before it", async () => {
    const leave = vi.fn(async () => "/workspace/w1");
    addStep("workspaces.onboarding", 30, "test.titles.one", {
      props: { skippable: true },
      hooks: { complete: async () => true, leave },
    });
    addStep("core.account", 40, "test.titles.two", {
      props: { skippable: true },
      hooks: { complete: async () => true },
    });
    const { fixture, root, navigate, saveGeneral } = await create({ onboarding: "core.account" });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    const skip = root.querySelector<HTMLButtonElement>('[data-testid="onboarding-skip"] button')!;
    skip.click();
    await settle(fixture);
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "done" });
    expect(leave).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/workspace/w1", { replaceUrl: true });
  });

  it("C31 with the workspace step skipped, Skip on the last step stores done and opens Home", async () => {
    const leave = vi.fn(async () => "/workspace/w1");
    addStep("workspaces.onboarding", 30, "test.titles.one", {
      props: { skippable: true },
      hooks: { complete: async () => true, leave },
    });
    addStep("core.account", 40, "test.titles.two", {
      props: { skippable: true },
      hooks: { complete: async () => true },
    });
    const { fixture, root, navigate, saveGeneral } = await create({ onboarding: "" });
    await settle(fixture);
    const skip = (): HTMLButtonElement =>
      root.querySelector<HTMLButtonElement>('[data-testid="onboarding-skip"] button')!;
    skip().click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    skip().click();
    await settle(fixture);
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "done" });
    expect(leave).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/home", { replaceUrl: true });
  });
});
