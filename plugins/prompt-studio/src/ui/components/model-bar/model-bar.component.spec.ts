/**
 * @module harness-prompt-studio/ui/components/model-bar/spec
 * @summary Model bar of Prompt Studio: provider models through the chat selector with shared
 * favourites, CLI providers left out, JSON notice, unsupported stored parameters kept and
 * marked as not sent, parameter chips with ranges and defaults, and protocol-limited chips.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { expectNoAxeViolations } from "@harness/testing/harness-ui-testing";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessChatModelFavoritesService,
  MODEL_FAVORITES_STORAGE_KEY,
} from "@decaf-ts/harness-chat/ui/shell";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioModelInfo, PromptStudioParams } from "../../../shared/contracts";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { fakePromptStudioTransport } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioModelBarComponent } from "./model-bar.component";

const PROVIDERS = [
  {
    id: "openai",
    label: "OpenAI",
    models: ["m-a", "m-b", "gpt-4o"],
    efforts: ["low", "medium", "high"],
  },
  {
    id: "claude-cli",
    label: "Claude CLI",
    models: ["sonnet"],
    ownTools: true,
  },
];

const ALL_PARAMETERS = [
  "responseFormat",
  "webSearch",
  "seed",
  "frequencyPenalty",
  "presencePenalty",
  "maxTokens",
  "temperature",
  "topP",
  "reasoningEffort",
  "stop",
];

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as {
    harness?: Record<string, unknown>;
  };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

function info(overrides: Partial<PromptStudioModelInfo> = {}): PromptStudioModelInfo {
  return {
    provider: "openai",
    model: "m-a",
    priceKnown: false,
    contextWindow: 128000,
    efforts: ["low", "medium", "high"],
    supportedParameters: ALL_PARAMETERS,
    protocol: "openai-completions",
    maxTemperature: 2,
    ...overrides,
  };
}

async function mount(
  options: {
    provider?: string;
    model?: string;
    params?: PromptStudioParams;
    info?: (provider: string, model: string) => PromptStudioModelInfo;
  } = {}
): Promise<ComponentFixture<DcfHarnessPromptStudioModelBarComponent>> {
  const transport = fakePromptStudioTransport({
    modelInfo: options.info ?? (() => info()),
  });
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioModelBarComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => PROVIDERS } },
      { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
    ],
  });
  translate();
  const fixture = TestBed.createComponent(DcfHarnessPromptStudioModelBarComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.componentRef.setInput("provider", options.provider ?? "openai");
  fixture.componentRef.setInput("model", options.model ?? "m-a");
  fixture.componentRef.setInput("params", options.params ?? {});
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(fixture.componentInstance.chatModels().length).toBeGreaterThan(0);
    expect(fixture.componentInstance["info"]()).not.toBeNull();
  }, 4000);
  fixture.detectChanges();
  return fixture;
}

const byTestId = (host: HTMLElement, id: string): HTMLElement | null =>
  host.querySelector(`[data-testid="${id}"]`);

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("DcfHarnessPromptStudioModelBarComponent", () => {
  it("offers the provider models through the chat selector with the chat favourites and no key or address field [C81]", async () => {
    const fixture = await mount();
    const host = fixture.nativeElement as HTMLElement;
    const selector = host.querySelector("ngx-decaf-harness-chat-model-selector");
    expect(selector).not.toBeNull();
    host.querySelector<HTMLButtonElement>('[data-action="trigger"] button')!.click();
    fixture.detectChanges();
    const rows = [...host.querySelectorAll<HTMLElement>("[data-model-id]")];
    expect(rows.map((row) => row.getAttribute("data-model-id"))).toEqual([
      "m-a",
      "m-b",
      "gpt-4o",
    ]);
    const raw = host.innerHTML;
    expect(raw).not.toMatch(/type="password"/i);
    expect(raw).not.toMatch(/api[\s_-]?key|base[\s_-]?url|address/i);

    const favourites = TestBed.inject(DcfHarnessChatModelFavoritesService);
    const favorite = rows.find((row) => row.getAttribute("data-model-id") === "gpt-4o")!;
    favorite.querySelector<HTMLButtonElement>('[data-action="favourite"]')!.click();
    fixture.detectChanges();
    expect(favourites.isFavorite({ provider: "openai", model: "gpt-4o" })).toBe(true);
    expect(localStorage.getItem(MODEL_FAVORITES_STORAGE_KEY)).toContain("gpt-4o");
    expect(fixture.componentInstance.favorites()).toContainEqual({
      provider: "openai",
      model: "gpt-4o",
    });

    let picked: { provider: string; model: string } | null = null;
    fixture.componentInstance.modelChange.subscribe((event) => (picked = event));
    rows.find((row) => row.getAttribute("data-model-id") === "m-b")!.click();
    expect(picked).toEqual({ provider: "openai", model: "m-b" });
  });

  it("leaves out every provider whose descriptor carries ownTools [C82]", async () => {
    const fixture = await mount();
    const host = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.chatModels().map((model) => model.id)).not.toContain("sonnet");
    host.querySelector<HTMLButtonElement>('[data-action="trigger"] button')!.click();
    fixture.detectChanges();
    const ids = [...host.querySelectorAll("[data-model-id]")].map((row) =>
      row.getAttribute("data-model-id")
    );
    expect(ids).not.toContain("sonnet");
    expect(host.textContent).not.toContain("Claude CLI");
  });

  it("shows the JSON mode notice while JSON mode is on [C83]", async () => {
    const fixture = await mount({ params: { jsonMode: true } });
    const host = fixture.nativeElement as HTMLElement;
    const notice = byTestId(host, "prompt-studio-json-notice");
    expect(notice).not.toBeNull();
    expect(notice!.textContent).toContain("json");
    fixture.componentRef.setInput("params", {});
    fixture.detectChanges();
    expect(byTestId(host, "prompt-studio-json-notice")).toBeNull();
  });

  it("keeps a stored parameter the new model does not take, marks it as not sent and omits it from the request [C84]", async () => {
    const fixture = await mount({
      model: "m-a",
      params: { webSearch: { contextSize: "high" }, temperature: 0.6 },
      info: (provider, model) =>
        info({
          provider,
          model,
          supportedParameters:
            model === "m-a"
              ? ALL_PARAMETERS
              : ["responseFormat", "seed", "frequencyPenalty", "presencePenalty"],
        }),
    });
    const host = fixture.nativeElement as HTMLElement;
    expect(byTestId(host, "prompt-studio-chip-webSearch")).not.toBeNull();
    fixture.componentInstance.modelChange.subscribe((event) => {
      fixture.componentRef.setInput("provider", event.provider);
      fixture.componentRef.setInput("model", event.model);
      fixture.detectChanges();
    });
    const emitted: PromptStudioParams[] = [];
    let draft: PromptStudioParams = { webSearch: { contextSize: "high" }, temperature: 0.6 };
    const applyChange = (change: { key: string; value: unknown }): void => {
      draft = { ...draft };
      if (change.value === undefined) delete (draft as Record<string, unknown>)[change.key];
      else (draft as Record<string, unknown>)[change.key] = change.value;
      emitted.push(draft);
      fixture.componentRef.setInput("params", draft);
      fixture.detectChanges();
    };
    fixture.componentInstance.paramsChange.subscribe(applyChange);
    host.querySelector<HTMLButtonElement>('[data-action="trigger"] button')!.click();
    fixture.detectChanges();
    const target = [...host.querySelectorAll<HTMLElement>("[data-model-id]")].find(
      (row) => row.getAttribute("data-model-id") === "m-b"
    )!;
    target.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(host, "prompt-studio-not-sent-webSearch")).not.toBeNull();
    }, 4000);
    const badge = byTestId(host, "prompt-studio-not-sent-webSearch")!;
    expect(badge.textContent).toContain("High");
    expect(badge.textContent).toContain("not sent");
    expect(byTestId(host, "prompt-studio-chip-webSearch")).toBeNull();
    expect(fixture.componentInstance["params"]().webSearch).toEqual({ contextSize: "high" });
    expect(fixture.componentInstance["effectiveParams"]()).toEqual({ temperature: 0.6 });
    expect(byTestId(host, "prompt-studio-chip-temperature")!.textContent).toContain("0.6");

    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-chip-temperature"] button')!.click();
    fixture.detectChanges();
    const field = host.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-param-input-temperature"] input'
    )!;
    field.value = "0.9";
    field.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(emitted.at(-1)).toEqual({ webSearch: { contextSize: "high" }, temperature: 0.9 });
    expect(fixture.componentInstance["effectiveParams"]()).toEqual({ temperature: 0.9 });
    expect(byTestId(host, "prompt-studio-not-sent-webSearch")).not.toBeNull();
  });

  it("opens each parameter chip with its range and default and edits the parameter [C85]", async () => {
    const fixture = await mount();
    const host = fixture.nativeElement as HTMLElement;
    const changes: PromptStudioParams[] = [];
    let draft: PromptStudioParams = {};
    fixture.componentInstance.paramsChange.subscribe((change: { key: string; value: unknown }) => {
      draft = { ...draft };
      if (change.value === undefined) delete (draft as Record<string, unknown>)[change.key];
      else (draft as Record<string, unknown>)[change.key] = change.value;
      changes.push(draft);
      fixture.componentRef.setInput("params", draft);
      fixture.detectChanges();
    });

    const open = (key: string): HTMLElement => {
      host.querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-chip-${key}"] button`)!.click();
      fixture.detectChanges();
      return byTestId(host, `prompt-studio-param-${key}`)!;
    };
    const input = (key: string): HTMLInputElement =>
      host.querySelector<HTMLInputElement>(
        `[data-testid="prompt-studio-param-input-${key}"] input`
      )!;
    const type = (key: string, value: string): void => {
      const field = input(key);
      field.value = value;
      field.dispatchEvent(new Event("input"));
      fixture.detectChanges();
    };

    expect(fixture.componentInstance["chips"]().map((chip: { key: string }) => chip.key)).toEqual([
      "maxTokens",
      "temperature",
      "topP",
      "stop",
      "reasoningEffort",
      "frequencyPenalty",
      "presencePenalty",
      "seed",
      "webSearch",
      "jsonMode",
    ]);

    open("maxTokens");
    expect(input("maxTokens").min).toBe("1");
    type("maxTokens", "512");
    expect(changes.at(-1)).toEqual({ maxTokens: 512 });

    open("temperature");
    expect(input("temperature").min).toBe("0");
    expect(input("temperature").max).toBe("2");
    expect(input("temperature").value).toBe("1");
    expect(byTestId(host, "prompt-studio-param-range-temperature")!.textContent).toContain("0 to 2");
    expect(byTestId(host, "prompt-studio-param-default-temperature")!.textContent).toContain("1");
    type("temperature", "1.5");
    expect(changes.at(-1)).toEqual({ maxTokens: 512, temperature: 1.5 });

    open("topP");
    expect(input("topP").min).toBe("0");
    expect(input("topP").max).toBe("1");
    expect(input("topP").value).toBe("1");
    expect(byTestId(host, "prompt-studio-param-range-topP")!.textContent).toContain("0 to 1");
    type("topP", "0.5");
    expect(changes.at(-1)?.topP).toBe(0.5);

    open("frequencyPenalty");
    expect(input("frequencyPenalty").min).toBe("-2");
    expect(input("frequencyPenalty").max).toBe("2");
    expect(input("frequencyPenalty").value).toBe("0");
    expect(byTestId(host, "prompt-studio-param-default-frequencyPenalty")!.textContent).toContain("0");
    type("frequencyPenalty", "-1.5");
    expect(changes.at(-1)?.frequencyPenalty).toBe(-1.5);

    open("presencePenalty");
    expect(input("presencePenalty").min).toBe("-2");
    expect(input("presencePenalty").max).toBe("2");
    type("presencePenalty", "1");
    expect(changes.at(-1)?.presencePenalty).toBe(1);

    open("seed");
    expect(input("seed").min).toBe("0");
    expect(input("seed").value).toBe("0");
    type("seed", "42");
    expect(changes.at(-1)?.seed).toBe(42);

    const pick = async (key: string, text: string): Promise<void> => {
      byTestId(host, `prompt-studio-param-input-${key}`)!
        .querySelector<HTMLElement>('[role="combobox"]')!
        .click();
      await vi.waitFor(() => {
        expect(document.querySelector('[role="option"]')).not.toBeNull();
      }, 4000);
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (entry) => entry.textContent?.trim() === text
      )!;
      option.click();
      fixture.detectChanges();
    };

    open("reasoningEffort");
    expect(byTestId(host, "prompt-studio-param-input-reasoningEffort")!.tagName).toBe("NGX-DECAF-SELECT");
    expect(byTestId(host, "prompt-studio-param-default-reasoningEffort")!.textContent).toContain("medium");
    await pick("reasoningEffort", "high");
    expect(changes.at(-1)?.reasoningEffort).toBe("high");

    open("webSearch");
    expect(byTestId(host, "prompt-studio-param-input-webSearch")!.tagName).toBe("NGX-DECAF-SELECT");
    expect(byTestId(host, "prompt-studio-param-default-webSearch")!.textContent).toContain("medium");
    await pick("webSearch", "High");
    expect(changes.at(-1)?.webSearch).toEqual({ contextSize: "high" });

    const json = open("jsonMode");
    const checkbox = json.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    checkbox.click();
    fixture.detectChanges();
    expect(changes.at(-1)?.jsonMode).toBe(true);

    open("stop");
    const stop = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-param-input-stop"] textarea'
    )!;
    stop.value = "a\nb\nc\nd\ne";
    stop.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(changes.at(-1)?.stop).toEqual(["a", "b", "c", "d"]);

    await expectNoAxeViolations(host);
  });

  it("caps temperature at 1 on anthropic-messages [C85]", async () => {
    const fixture = await mount({
      info: () =>
        info({
          protocol: "anthropic-messages",
          maxTemperature: 1,
          supportedParameters: ["responseFormat"],
        }),
    });
    const host = fixture.nativeElement as HTMLElement;
    const changes: PromptStudioParams[] = [];
    let draft: PromptStudioParams = {};
    fixture.componentInstance.paramsChange.subscribe((change: { key: string; value: unknown }) => {
      draft = { ...draft };
      if (change.value === undefined) delete (draft as Record<string, unknown>)[change.key];
      else (draft as Record<string, unknown>)[change.key] = change.value;
      changes.push(draft);
    });
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-chip-temperature"] button')!.click();
    fixture.detectChanges();
    expect(byTestId(host, "prompt-studio-param-range-temperature")!.textContent).toContain("0 to 1");
    const field = host.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-param-input-temperature"] input'
    )!;
    expect(field.max).toBe("1");
    field.value = "5";
    field.dispatchEvent(new Event("input"));
    expect(changes.at(-1)).toEqual({ temperature: 1 });
  });

  it("marks a stored temperature above the protocol max as not sent and omits it [C84]", async () => {
    const fixture = await mount({
      params: { temperature: 1.5, maxTokens: 100 },
      info: () =>
        info({
          protocol: "anthropic-messages",
          maxTemperature: 1,
          supportedParameters: ["responseFormat"],
        }),
    });
    const host = fixture.nativeElement as HTMLElement;
    const badge = byTestId(host, "prompt-studio-not-sent-temperature");
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toContain("1.5");
    expect(badge!.textContent).toContain("not sent");
    expect(byTestId(host, "prompt-studio-chip-temperature")!.textContent).toContain("1.5");
    expect(fixture.componentInstance["effectiveParams"]()).toEqual({ maxTokens: 100 });
  });

  it("shows no chip for a parameter the protocol does not take and does not send it [C86]", async () => {
    const fixture = await mount({
      params: { frequencyPenalty: 0.5, seed: 7, temperature: 0.5 },
      info: () =>
        info({
          supportedParameters: ["responseFormat"],
          efforts: [],
        }),
    });
    const host = fixture.nativeElement as HTMLElement;
    const keys = fixture.componentInstance["chips"]().map((chip: { key: string }) => chip.key);
    expect(keys).toEqual(["maxTokens", "temperature", "topP", "stop", "jsonMode"]);
    for (const hidden of ["frequencyPenalty", "presencePenalty", "seed", "webSearch", "reasoningEffort"]) {
      expect(byTestId(host, `prompt-studio-chip-${hidden}`)).toBeNull();
    }
    expect(fixture.componentInstance["effectiveParams"]()).toEqual({ temperature: 0.5 });
    expect(byTestId(host, "prompt-studio-not-sent-frequencyPenalty")).not.toBeNull();
    expect(byTestId(host, "prompt-studio-not-sent-seed")).not.toBeNull();
  });

  it("marks a stored reasoning effort the new model does not offer as not sent and omits it [C84]", async () => {
    const fixture = await mount({
      model: "m-a",
      params: { reasoningEffort: "high", temperature: 0.5 },
      info: (provider, model) =>
        info({
          provider,
          model,
          efforts: model === "m-a" ? ["low", "medium", "high"] : ["low", "medium"],
        }),
    });
    const host = fixture.nativeElement as HTMLElement;
    expect(byTestId(host, "prompt-studio-not-sent-reasoningEffort")).toBeNull();
    expect(fixture.componentInstance["effectiveParams"]()).toEqual({
      reasoningEffort: "high",
      temperature: 0.5,
    });
    fixture.componentRef.setInput("model", "m-b");
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(host, "prompt-studio-not-sent-reasoningEffort")).not.toBeNull();
    }, 4000);
    const badge = byTestId(host, "prompt-studio-not-sent-reasoningEffort")!;
    expect(badge.textContent).toContain("high");
    expect(badge.textContent).toContain("not sent");
    expect(byTestId(host, "prompt-studio-not-sent-temperature")).toBeNull();
    expect(fixture.componentInstance["effectiveParams"]()).toEqual({ temperature: 0.5 });
  });

  it("closes the parameter panel on Escape and on a click outside it [C85]", async () => {
    const fixture = await mount();
    const host = fixture.nativeElement as HTMLElement;
    const open = (key: string): void => {
      host.querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-chip-${key}"] button`)!.click();
      fixture.detectChanges();
    };
    open("maxTokens");
    expect(byTestId(host, "prompt-studio-param-maxTokens")).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    fixture.detectChanges();
    expect(byTestId(host, "prompt-studio-param-maxTokens")).toBeNull();
    expect(
      host
        .querySelector('[data-testid="prompt-studio-chip-maxTokens"] button')
        ?.getAttribute("aria-expanded")
    ).toBe("false");

    open("temperature");
    expect(byTestId(host, "prompt-studio-param-temperature")).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    fixture.detectChanges();
    expect(byTestId(host, "prompt-studio-param-temperature")).toBeNull();

    open("temperature");
    byTestId(host, "prompt-studio-param-temperature")!.dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
    fixture.detectChanges();
    expect(byTestId(host, "prompt-studio-param-temperature")).not.toBeNull();
  });

  it("hides the Effort, Fast mode and Auto-compact rows of the model picker [C81]", async () => {
    const fixture = await mount();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-action="trigger"] button')!.click();
    fixture.detectChanges();
    expect(host.querySelector('[data-model-id]')).not.toBeNull();
    expect(host.querySelector('[data-action="effort-row"]')).toBeNull();
    expect(host.querySelector("[data-auto-compact]")).toBeNull();
    expect(host.querySelector('[data-slot="fast-mode-row"]')).toBeNull();
    expect(host.textContent).not.toContain("Auto-compact");
  });

  it("shows the input and output price per 1M tokens of the chosen model, or price unknown, never 0 [C90]", async () => {
    const priced = await mount({
      info: () =>
        info({
          priceKnown: true,
          inputPerMillion: 2,
          outputPerMillion: 8,
          currency: "USD",
        }),
    });
    const transport = priced.componentInstance["transport"] as unknown as {
      modelInfo: { mock: { calls: unknown[][] } };
    };
    expect(transport.modelInfo.mock.calls[0]).toEqual(["openai", "m-a"]);
    const host = priced.nativeElement as HTMLElement;
    const input = byTestId(host, "prompt-studio-price-input")!;
    const output = byTestId(host, "prompt-studio-price-output")!;
    expect(input.textContent).toContain("$2.00");
    expect(input.textContent).toContain("1M");
    expect(output.textContent).toContain("$8.00");
    expect(output.textContent).toContain("1M");
    expect(byTestId(host, "prompt-studio-price-unknown")).toBeNull();

    document.body.replaceChildren();
    TestBed.resetTestingModule();
    const unknown = await mount({
      info: () => info({ priceKnown: false, inputPerMillion: undefined, outputPerMillion: undefined, currency: undefined }),
    });
    const unknownHost = unknown.nativeElement as HTMLElement;
    const badge = byTestId(unknownHost, "prompt-studio-price-unknown")!;
    expect(badge.textContent).toContain("Price unknown");
    expect(badge.textContent).not.toContain("0");
    expect(byTestId(unknownHost, "prompt-studio-price-input")).toBeNull();
    expect(byTestId(unknownHost, "prompt-studio-price-output")).toBeNull();
    expect(byTestId(unknownHost, "prompt-studio-cost-estimate")).toBeNull();
  });

  it("[C67] shows an imported prompt's model as unavailable until another model is chosen", async () => {
    const fixture = await mount({ provider: "ghost", model: "ghost-model" });
    const host = fixture.nativeElement as HTMLElement;
    const badge = byTestId(host, "prompt-studio-model-unavailable");
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toContain("Unavailable");
    let picked: { provider: string; model: string } | null = null;
    fixture.componentInstance.modelChange.subscribe((event) => {
      picked = event;
      fixture.componentRef.setInput("provider", event.provider);
      fixture.componentRef.setInput("model", event.model);
      fixture.detectChanges();
    });
    host.querySelector<HTMLButtonElement>('[data-action="trigger"] button')!.click();
    fixture.detectChanges();
    const rows = [...host.querySelectorAll<HTMLElement>("[data-model-id]")];
    rows.find((row) => row.getAttribute("data-model-id") === "m-b")!.click();
    fixture.detectChanges();
    expect(picked).toEqual({ provider: "openai", model: "m-b" });
    expect(byTestId(host, "prompt-studio-model-unavailable")).toBeNull();
  });
});
