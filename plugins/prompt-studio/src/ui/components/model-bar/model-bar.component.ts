/**
 * @module harness-prompt-studio/ui/components/model-bar
 * @description Model and parameter bar of the Prompt Studio prompt editor.
 * @summary Offers the models of the provider list (CLI providers left out) through the chat model
 * selector with the shared favourites, edits every parameter the chosen protocol takes, keeps a
 * stored parameter the new model does not take (a protocol parameter, a stored reasoning effort
 * the new model does not offer or a temperature above the protocol `maxTemperature`) but marks
 * it as not sent, shows the JSON mode notice, shows the input and output price per 1M tokens of
 * the chosen model (or price unknown) and the cost estimate per completion. A parameter edit is
 * emitted as `{ key, value }` so the owner merges it into its draft. The parameter panel closes on
 * Escape and on a click outside it.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { Dynamic } from "@decaf-ts/for-angular";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
} from "@decaf-ts/for-angular";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessChatModelFavoritesService,
  modelsOf,
} from "@decaf-ts/harness-chat/ui/shell";
import { DcfHarnessChatModelSelectorComponent } from "@decaf-ts/harness-chat/ui";
import type {
  AgentChatModel,
  AgentChatModelFavorite,
} from "@decaf-ts/harness-chat/shared";
import type { LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import { substituteTemplate } from "../../../shared/template";
import type {
  PromptStudioMessage,
  PromptStudioModelInfo,
  PromptStudioParams,
  PromptStudioVariables,
} from "../../../shared/contracts";
import { PARAMETER_BY_REQUEST } from "../../../shared/params";
import { formatPromptStudioMoney } from "../../helpers/format";
import { promptStudioLanguage } from "../../helpers/language";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessPromptStudioCostEstimateComponent } from "../cost-estimate/cost-estimate.component";
import {
  harnessPromptStudioModelBarSelectorTheme,
  harnessPromptStudioModelBarTheme,
  type IHarnessPromptStudioModelBarTheme,
  type IPromptStudioParamChange,
  type PromptStudioParamKey,
} from "./theme";

/** What one parameter chip shows. */
interface IParamChip {
  readonly key: PromptStudioParamKey;
  readonly active: boolean;
  readonly valueText: string;
}

/** One selectable value of a list parameter. */
interface IParamOption {
  readonly text: string;
  readonly value: string;
}

/** How a parameter is edited. */
interface IParamDefinition {
  readonly key: PromptStudioParamKey;
  readonly kind: "number" | "select" | "boolean" | "stop";
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly defaultValue?: number | string;
}

const PARAMETER_DEFINITIONS: readonly IParamDefinition[] = [
  { key: "maxTokens", kind: "number", min: 1, step: 1 },
  { key: "temperature", kind: "number", min: 0, max: 2, step: 0.1, defaultValue: 1 },
  { key: "topP", kind: "number", min: 0, max: 1, step: 0.05, defaultValue: 1 },
  { key: "stop", kind: "stop" },
  { key: "reasoningEffort", kind: "select", defaultValue: "medium" },
  { key: "frequencyPenalty", kind: "number", min: -2, max: 2, step: 0.1, defaultValue: 0 },
  { key: "presencePenalty", kind: "number", min: -2, max: 2, step: 0.1, defaultValue: 0 },
  { key: "seed", kind: "number", min: 0, step: 1, defaultValue: 0 },
  { key: "webSearch", kind: "select", defaultValue: "medium" },
  { key: "jsonMode", kind: "boolean" },
];

const WEB_SEARCH_SIZES = ["low", "medium", "high"] as const;

/**
 * @description Model and parameter bar of the Prompt Studio editor
 * @class DcfHarnessPromptStudioModelBarComponent
 * @memberOf module:harness-prompt-studio/ui/components/model-bar
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-model-bar",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfHarnessChatModelSelectorComponent,
    DcfHarnessPromptStudioCostEstimateComponent,
  ],
  templateUrl: "./model-bar.component.html",
  styleUrl: "./model-bar.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioModelBarComponent {
  readonly theme = input<Partial<IHarnessPromptStudioModelBarTheme>>();
  readonly className = input<string>("");
  readonly uid = input<string>("");
  readonly locale = input<string>("");
  readonly refreshing = input<boolean>(false);
  readonly enableDarkMode = input<boolean>(true);
  readonly provider = input<string>("");
  readonly model = input<string>("");
  readonly params = input<PromptStudioParams>({});
  /** Messages of the prompt, for the input estimate of the cost estimate. */
  readonly messages = input<PromptStudioMessage[]>([]);
  /** Draft texts by variant id, for the input estimate of the cost estimate. */
  readonly texts = input<Record<string, string>>({});
  /** Resolved variables (prompt value winning over project), substituted into the estimated text. */
  readonly variables = input<PromptStudioVariables>({});
  /** Whether the model picker and parameter chips are not editable (another prompt is being loaded). */
  readonly disabled = input<boolean>(false);

  readonly modelChange = output<{ provider: string; model: string }>();
  /** One parameter edit: `{ key, value }`, merged into the owner's draft by key. */
  readonly paramsChange = output<IPromptStudioParamChange>();

  private readonly providersApi = inject(HARNESS_PROVIDERS_API);
  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly language = promptStudioLanguage(this.translate, this.destroyRef);
  protected readonly favoritesService = inject(
    DcfHarnessChatModelFavoritesService
  );

  protected readonly resolvedTheme = computed<IHarnessPromptStudioModelBarTheme>(
    () => ({ ...harnessPromptStudioModelBarTheme, ...(this.theme() ?? {}) })
  );

  /** Selector theme: its panel opens downward in the model bar. */
  protected readonly selectorTheme = harnessPromptStudioModelBarSelectorTheme;

  protected readonly descriptors = signal<LlmProviderDescriptor[]>([]);
  /** Whether the provider list finished loading, so an absent model is known to be unconfigured. */
  protected readonly providersLoaded = signal(false);
  protected readonly info = signal<PromptStudioModelInfo | null>(null);
  protected readonly openParam = signal<PromptStudioParamKey | null>(null);

  private infoSeq = 0;

  /** Models offered by the picker: providers that run their own tools are left out. */
  readonly chatModels = computed<AgentChatModel[]>(() =>
    modelsOf(
      this.descriptors().filter((descriptor) => descriptor.ownTools !== true)
    )
  );

  /** Favourites shared with the chat. */
  readonly favorites = computed<readonly AgentChatModelFavorite[]>(() =>
    this.favoritesService.favorites()
  );

  /** Model of the selector, resolved to the list entry when present. */
  readonly selectedModel = computed<AgentChatModel | string | null>(() => {
    const provider = this.provider();
    const model = this.model();
    if (!model) return null;
    return (
      this.chatModels().find(
        (item) =>
          item.id === model && (item.providerId ?? item.provider) === provider
      ) ?? model
    );
  });

  /**
   * Whether the stored provider and model are not configured: an imported prompt keeps them until
   * another model is chosen, and the bar tells the person that the pair is unavailable.
   */
  readonly modelUnavailable = computed<boolean>(() => {
    if (!this.providersLoaded()) return false;
    const model = this.model();
    if (!model) return false;
    const provider = this.provider();
    return !this.chatModels().some(
      (item) => item.id === model && (item.providerId ?? item.provider) === provider
    );
  });

  /** Text the estimate counts: the active, non-muted blocks with their variables substituted. */
  readonly promptText = computed<string>(() => {
    const values = this.variables();
    const texts = this.texts();
    const pieces: string[] = [];
    for (const message of this.messages() ?? []) {
      for (const block of message.blocks ?? []) {
        if (block.muted) continue;
        const raw = texts[block.activeId] ?? "";
        const text = substituteTemplate(raw, values);
        if (text.trim().length) pieces.push(text);
      }
    }
    return pieces.join("\n\n");
  });

  /** Highest temperature the chosen protocol takes. */
  readonly temperatureMax = computed<number>(
    () => this.info()?.maxTemperature ?? 2
  );

  /** Stored parameters the chosen model does not take, kept and marked as not sent. */
  readonly notSent = computed<
    { key: PromptStudioParamKey; value: string }[]
  >(() => {
    this.language();
    const info = this.info();
    if (!info) return [];
    const supported = new Set(info.supportedParameters);
    const stored = this.params() as Record<string, unknown>;
    const out: { key: PromptStudioParamKey; value: string }[] = [];
    for (const [key, value] of Object.entries(stored)) {
      if (value === undefined || value === null || value === false) continue;
      const def = PARAMETER_DEFINITIONS.find((item) => item.key === key);
      if (!def) continue;
      if (def.key === "reasoningEffort") {
        if (!info.efforts.includes(String(value))) {
          out.push({ key: def.key, value: this.textOf(def, value) });
        }
        continue;
      }
      if (def.key === "temperature") {
        const max = info.maxTemperature ?? 2;
        if (typeof value === "number" && value > max) {
          out.push({ key: def.key, value: this.textOf(def, value) });
        }
        continue;
      }
      const requestName = this.requestNameFor(def.key);
      if (!requestName || supported.has(requestName)) continue;
      out.push({ key: def.key, value: this.textOf(def, value) });
    }
    return out;
  });

  /** Parameters that go to the request: the stored ones the chosen model takes. */
  readonly effectiveParams = computed<PromptStudioParams>(() => {
    const info = this.info();
    const supported = info ? new Set(info.supportedParameters) : null;
    const stored = this.params() as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(stored)) {
      if (value === undefined) continue;
      if (key === "reasoningEffort") {
        if (info && !info.efforts.includes(String(value))) continue;
        out[key] = value;
        continue;
      }
      if (key === "temperature") {
        const max = info?.maxTemperature ?? 2;
        if (info && typeof value === "number" && value > max) continue;
        out[key] = value;
        continue;
      }
      const requestName = Object.keys(PARAMETER_BY_REQUEST).find(
        (name) => PARAMETER_BY_REQUEST[name] === key
      );
      if (requestName && supported && !supported.has(requestName)) continue;
      out[key] = value;
    }
    return out as PromptStudioParams;
  });

  /** Chips offered for the chosen model. */
  readonly chips = computed<IParamChip[]>(() => {
    this.language();
    const info = this.info();
    const supported = info ? new Set(info.supportedParameters) : null;
    const stored = this.params() as Record<string, unknown>;
    return PARAMETER_DEFINITIONS.filter((def) => {
      if (def.key === "reasoningEffort") return !!info?.efforts.length;
      const requestName = Object.keys(PARAMETER_BY_REQUEST).find(
        (name) => PARAMETER_BY_REQUEST[name] === def.key
      );
      if (!requestName) return true;
      return !!supported && supported.has(requestName);
    }).map((def) => {
      const value = stored[def.key];
      const active =
        def.kind === "boolean"
          ? value === true
          : Array.isArray(value)
            ? value.length > 0
            : value !== undefined && value !== null && value !== "";
      return {
        key: def.key,
        active,
        valueText: this.chipText(def, stored),
      };
    });
  });

  /** Definition of the open parameter panel. */
  readonly openDefinition = computed<IParamDefinition | null>(() => {
    const key = this.openParam();
    return key ? PARAMETER_DEFINITIONS.find((def) => def.key === key) ?? null : null;
  });

  /** Input value of the open numeric parameter. */
  readonly openNumberValue = computed<number | string>(() => {
    const def = this.openDefinition();
    if (!def) return "";
    const value = (this.params() as Record<string, unknown>)[def.key];
    if (typeof value === "number") return value;
    return def.defaultValue !== undefined ? (def.defaultValue as number) : "";
  });

  /** Options of the open select parameter. */
  readonly openOptions = computed<IParamOption[]>(() => {
    this.language();
    const def = this.openDefinition();
    if (!def) return [];
    if (def.key === "reasoningEffort") {
      const efforts = this.info()?.efforts ?? [];
      return efforts.map((effort) => ({ text: effort, value: effort }));
    }
    if (def.key === "webSearch") {
      return WEB_SEARCH_SIZES.map((size) => ({
        text: this.translate.instant(`harness.promptStudio.param.${size}`),
        value: size,
      }));
    }
    return [];
  });

  /** Current select value of the open parameter. */
  readonly openSelectValue = computed<string>(() => {
    const def = this.openDefinition();
    if (!def) return "";
    const value = (this.params() as Record<string, unknown>)[def.key];
    if (typeof value === "string") return value;
    if (def.key === "webSearch" && value && typeof value === "object") {
      const size = (value as { contextSize?: string }).contextSize;
      return size ?? "";
    }
    return "";
  });

  /** Text of the stop sequences editor. */
  readonly stopText = computed<string>(() => {
    const value = this.params().stop;
    return Array.isArray(value) ? value.join("\n") : "";
  });

  /** Range text of the open parameter. */
  readonly openRange = computed<string>(() => {
    this.language();
    const def = this.openDefinition();
    if (!def || def.kind !== "number") return "";
    if (def.min === undefined || def.max === undefined) return "";
    const max = def.key === "temperature" ? this.temperatureMax() : def.max;
    return this.translate.instant("harness.promptStudio.param.range", {
      min: def.min,
      max,
    });
  });

  /** Default text of the open parameter. */
  readonly openDefault = computed<string>(() => {
    this.language();
    const def = this.openDefinition();
    if (!def) return "";
    if (def.kind === "boolean") {
      return this.translate.instant("harness.promptStudio.param.off");
    }
    if (def.defaultValue !== undefined) {
      return this.translate.instant("harness.promptStudio.param.default", {
        value: def.defaultValue,
      });
    }
    return "";
  });

  /** Min attribute of the open numeric input. */
  readonly openMin = computed<string>(() => {
    const def = this.openDefinition();
    return def?.min !== undefined ? String(def.min) : "";
  });

  /** Max attribute of the open numeric input. */
  readonly openMax = computed<string>(() => {
    const def = this.openDefinition();
    if (!def) return "";
    const max = def.key === "temperature" ? this.temperatureMax() : def.max;
    return max !== undefined ? String(max) : "";
  });

  constructor() {
    void this.loadProviders();
    effect(() => {
      const provider = this.provider();
      const model = this.model();
      untracked(() => void this.loadInfo(provider, model));
    });
    effect(() => {
      if (!this.disabled()) return;
      untracked(() => this.openParam.set(null));
    });
  }

  /** Whether the model info carries a usable known price. */
  protected priceKnown(info: PromptStudioModelInfo): boolean {
    return (
      info.priceKnown === true &&
      typeof info.inputPerMillion === "number" &&
      Number.isFinite(info.inputPerMillion) &&
      info.inputPerMillion >= 0 &&
      typeof info.outputPerMillion === "number" &&
      Number.isFinite(info.outputPerMillion) &&
      info.outputPerMillion >= 0
    );
  }

  /** Input price text per 1M tokens. */
  protected inputPriceText(info: PromptStudioModelInfo): string {
    const language = this.language();
    return this.translate.instant("harness.promptStudio.modelBar.inputPrice", {
      price: formatPromptStudioMoney(info.inputPerMillion as number, info.currency || "USD", language),
    });
  }

  /** Output price text per 1M tokens. */
  protected outputPriceText(info: PromptStudioModelInfo): string {
    const language = this.language();
    return this.translate.instant("harness.promptStudio.modelBar.outputPrice", {
      price: formatPromptStudioMoney(info.outputPerMillion as number, info.currency || "USD", language),
    });
  }

  protected labelKey(key: PromptStudioParamKey): string {
    return `harness.promptStudio.param.${key}`;
  }

  protected handleModel(model: AgentChatModel): void {
    if (this.disabled()) return;
    const provider = model.providerId ?? model.provider ?? "";
    this.openParam.set(null);
    this.modelChange.emit({ provider, model: model.id });
  }

  protected handleFavorite(entry: AgentChatModelFavorite): void {
    this.favoritesService.toggle(entry);
  }

  protected toggleParam(key: PromptStudioParamKey): void {
    if (this.disabled()) return;
    this.openParam.update((current) => (current === key ? null : key));
  }

  /** Closes the parameter panel. */
  protected closeParam(): void {
    this.openParam.set(null);
  }

  /** Closes the parameter panel when a click lands outside the model bar. */
  @HostListener("document:click", ["$event"])
  onDocumentClick(event: MouseEvent): void {
    if (!this.openParam()) return;
    const target = event.target as Node | null;
    if (target && this.elementRef.nativeElement.contains(target)) return;
    this.closeParam();
  }

  /** Closes the parameter panel on Escape. */
  @HostListener("document:keydown.escape", ["$event"])
  onEscape(event: Event): void {
    if (!this.openParam() || event.defaultPrevented) return;
    this.closeParam();
  }

  protected handleNumberInput(payload: { value?: unknown } | number): void {
    const def = this.openDefinition();
    if (!def) return;
    const raw =
      payload && typeof payload === "object" && "value" in payload
        ? payload.value
        : payload;
    if (raw === "" || raw === null || raw === undefined) {
      this.updateParam(def.key, undefined);
      return;
    }
    const parsed = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(parsed)) return;
    const min = def.min ?? -Infinity;
    const max = def.key === "temperature" ? this.temperatureMax() : (def.max ?? Infinity);
    this.updateParam(def.key, Math.min(max, Math.max(min, parsed)));
  }

  protected handleSelect(event: unknown): void {
    const def = this.openDefinition();
    if (!def) return;
    const raw =
      event && typeof event === "object" && "value" in event
        ? (event as { value: unknown }).value
        : event;
    const text = raw === null || raw === undefined ? "" : String(raw);
    if (!text) {
      this.updateParam(def.key, undefined);
      return;
    }
    if (def.key === "webSearch") {
      this.updateParam(def.key, { contextSize: text });
      return;
    }
    this.updateParam(def.key, text);
  }

  protected handleJsonChange(checked: boolean): void {
    this.updateParam("jsonMode", checked ? true : undefined);
  }

  protected handleStopInput(payload: { value?: unknown } | string): void {
    const raw =
      payload && typeof payload === "object" && "value" in payload
        ? payload.value
        : payload;
    const sequences = String(raw ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .slice(0, 4);
    this.updateParam("stop", sequences.length ? sequences : undefined);
  }

  protected resetParam(): void {
    const def = this.openDefinition();
    if (!def) return;
    if (def.key === "webSearch" && def.defaultValue) {
      this.updateParam(def.key, { contextSize: String(def.defaultValue) });
      return;
    }
    this.updateParam(def.key, def.defaultValue);
  }

  protected chipClass(chip: IParamChip): string {
    const base = this.resolvedTheme().chip;
    return chip.active ? `${base} ${this.resolvedTheme().chipActive}` : base;
  }

  private updateParam(key: PromptStudioParamKey, value: unknown): void {
    if (this.disabled()) return;
    // Only the edited key is emitted; the owner merges it into the draft. Stored parameters the
    // chosen model does not take stay untouched in the owner's draft and are still marked not sent.
    const normalized = value === undefined || value === null || value === "" ? undefined : value;
    this.paramsChange.emit({ key, value: normalized });
  }

  private requestNameFor(key: PromptStudioParamKey): string | undefined {
    return Object.keys(PARAMETER_BY_REQUEST).find(
      (name) => PARAMETER_BY_REQUEST[name] === key
    );
  }

  private textOf(def: IParamDefinition, value: unknown): string {
    if (def.key === "webSearch" && value && typeof value === "object") {
      const size = (value as { contextSize?: string }).contextSize;
      return size ? this.translate.instant(`harness.promptStudio.param.${size}`) : "";
    }
    if (Array.isArray(value)) return value.join(", ");
    if (def.key === "jsonMode") {
      return value === true ? this.translate.instant("harness.promptStudio.param.on") : "";
    }
    return String(value);
  }

  private chipText(def: IParamDefinition, stored: Record<string, unknown>): string {
    const value = stored[def.key];
    if (value === undefined || value === null || value === "") {
      if (def.kind === "boolean") return "";
      return "";
    }
    return this.textOf(def, value);
  }

  private async loadProviders(): Promise<void> {
    try {
      const descriptors = await this.providersApi.aiProviders();
      this.descriptors.set(Array.isArray(descriptors) ? descriptors : []);
    } catch {
      this.descriptors.set([]);
    } finally {
      this.providersLoaded.set(true);
    }
  }

  private async loadInfo(provider: string, model: string): Promise<void> {
    const seq = ++this.infoSeq;
    if (!provider || !model) {
      this.info.set(null);
      return;
    }
    try {
      const info = await this.transport.modelInfo(provider, model);
      if (seq === this.infoSeq) this.info.set(info);
    } catch {
      if (seq === this.infoSeq) this.info.set(null);
    }
  }
}
