import { Component, EnvironmentInjector, InjectionToken, inject, input, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { createEnvironmentInjector } from "@angular/core";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { provideTranslateParser, provideTranslateService, TranslatePipe, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
    language: { label: "Language" },
    reopened: { back: "Back to Settings" },
    end: { error: "It could not be saved. Try again." },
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
    reopened: { back: "Voltar às Configurações" },
    end: { error: "Não foi possível salvar. Tente de novo." },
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
  generalRead?: boolean;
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
  const navigate = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockImplementation(((url: unknown) => {
    trace?.push(`navigate:${String(url)}`);
    return Promise.resolve(true);
  }) as never);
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

  it("C59 the brand is inside the card, above the steps, in one line on a low window", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const { fixture, root } = await create();
    await settle(fixture);
    const card = root.querySelector('[data-testid="onboarding-card"]')!;
    const brand = root.querySelector("h1")!;
    expect(card.contains(brand)).toBe(true);
    const wizard = card.querySelector("ngx-decaf-crud-wizard")!;
    expect(brand.compareDocumentPosition(wizard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(brand.className).toContain("flex-col");
    expect(brand.className).toContain("max-height:880px");
    expect(brand.querySelector("img")!.className).toContain("size-14");
    expect(root.querySelectorAll("h1")).toHaveLength(1);
  });

  it("C53 where it continues and what it stores: starts at the stored step, stores each next id and none by Back", async () => {
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", { hooks: { complete: async () => true } });
    addStep("third", 30, "test.titles.three", { hooks: { complete: async () => true } });
    const { fixture, root, saveGeneral } = await create({ onboarding: "second" });
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step two title");
    expect(root.querySelector('[data-testid="onboarding-back-to-settings"]')).toBeNull();
    expect(saveGeneral).not.toHaveBeenCalled();
    nextButton(root).click();
    await settle(fixture);
    expect(root.querySelector("h2")?.textContent?.trim()).toBe("Step three title");
    expect(saveGeneral).toHaveBeenCalledWith({ onboarding: "third" });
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
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    const { fixture, root, navigate, saveGeneral } = await create({
      onboarding: "",
      beforeSave: (values) => {
        if ("onboarding" in values) throw Object.assign(new Error("refused"), { status: 403 });
      },
    });
    await settle(fixture);
    expect(saveGeneral).toHaveBeenCalledWith({ onboarding: "first" });
    expect(navigate).toHaveBeenCalledWith("/home");
    expect(root.querySelector("h2")).toBeNull();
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
        if (values["onboarding"] === "done" && refuseDone) throw Object.assign(new Error("refused"), { status: 403 });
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
    expect(navigate).toHaveBeenCalledWith("/workspace/w1");
    const completeAt = trace.lastIndexOf("complete:second");
    const doneAt = trace.lastIndexOf("save:done");
    const leaveAt = trace.lastIndexOf("leave");
    const navigateAt = trace.lastIndexOf("navigate:/workspace/w1");
    expect(completeAt).toBeGreaterThanOrEqual(0);
    expect(doneAt).toBeGreaterThan(completeAt);
    expect(leaveAt).toBeGreaterThan(doneAt);
    expect(navigateAt).toBeGreaterThan(leaveAt);
  });

  it("C55 done is stored before leaving: skipping stores done too and creates nothing", async () => {
    const trace: string[] = [];
    let refuseDone = true;
    const completeSecond = vi.fn(async () => true);
    addStep("first", 10, "test.titles.one", { hooks: { complete: async () => true } });
    addStep("second", 20, "test.titles.two", {
      props: { skippable: true },
      hooks: {
        complete: completeSecond,
        leave: async () => {
          trace.push("leave");
          return "/workspace/active";
        },
      },
    });
    const { fixture, root, navigate, saveGeneral } = await create({
      onboarding: "",
      trace,
      beforeSave: (values) => {
        if (values["onboarding"] === "done" && refuseDone) throw Object.assign(new Error("refused"), { status: 403 });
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
    expect(saveGeneral).toHaveBeenLastCalledWith({ onboarding: "done" });
    expect(navigate).toHaveBeenCalledWith("/workspace/active");
    expect(trace.lastIndexOf("save:done")).toBeLessThan(trace.lastIndexOf("navigate:/workspace/active"));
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
    expect(navigate).toHaveBeenCalledWith("/settings/general");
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
    expect(navigate).toHaveBeenCalledWith("/workspace/w2");
  });
});
