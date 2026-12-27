/**
 * @module harness-agents/ui/components/route
 * @description Provider and model of an agent together, used by the page and by the reserves window.
 * @summary A controlled pair: the owner gives the provider and the model and receives a pair only
 * when it is whole. Choosing a provider clears the model and waits for the choice; nothing is
 * emitted until both are chosen (or the default of the application, the empty pair). A stored
 * provider or model that is gone stays selected and is marked.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from "@angular/core";
import { DcfLabelComponent, DcfSelectComponent, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { textOf } from "../../helpers/values";
import { harnessAgentsRouteTheme, type IHarnessAgentsRouteTheme } from "./theme";

/** A provider and a model; both empty is the default of the application. */
export interface AgentPair {
  readonly provider: string;
  readonly model: string;
}

/** One option of a select of the pair. */
interface PairOption {
  readonly value: string;
  readonly text: string;
}

/**
 * @description Provider and model pair (`ngx-decaf-harness-agents-route`)
 * @class DcfHarnessAgentsRouteComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-route",
  standalone: true,
  imports: [DcfLabelComponent, DcfSelectComponent],
  templateUrl: "./route.component.html",
  styleUrl: "./route.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsRouteComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsRouteTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsRouteTheme>(() => ({
    ...harnessAgentsRouteTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-route-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Stored provider; empty is the default of the application. */
  readonly provider = input("");
  /** Stored model; empty means the pair is the default of the application. */
  readonly model = input("");
  /** The provider catalogue; `null` while it is not read yet. */
  readonly providers = input<readonly LlmProviderDescriptor[] | null>(null);
  /** Model of the default of the application, for the label of the empty pair. */
  readonly defaultModel = input("");
  /** Whether the provider may be the default of the application (the main pair, not a reserve). */
  readonly allowDefault = input(true);
  /** Whether the fields cannot be changed. */
  readonly disabled = input(false);
  /** Prefix of the ids of the fields, unique on the page. */
  readonly prefix = input("agents-route");

  /** A whole pair was chosen: both values, or both empty for the default of the application. */
  readonly pairChange = output<AgentPair>();

  private readonly translate = inject(TranslateService);
  /** Provider chosen that still waits for its model; `null` while the fields follow the inputs. */
  private readonly waitingProvider = signal<string | null>(null);

  /** Provider on screen. */
  protected readonly shownProvider = computed(() => this.waitingProvider() ?? this.provider() ?? "");
  /** Model on screen: empty while a provider chosen still waits for its model. */
  protected readonly shownModel = computed(() => (this.waitingProvider() !== null ? "" : (this.model() ?? "")));
  protected readonly waiting = computed(() => this.waitingProvider() !== null);

  /** Options of the provider select. */
  protected readonly providerOptions = computed<PairOption[]>(() => {
    const list = this.providers() ?? [];
    const options: PairOption[] = [];
    if (this.allowDefault()) {
      const fallback = this.defaultModel();
      options.push({
        value: "",
        text: fallback
          ? this.translate.instant("agents.model.default", { model: fallback })
          : this.translate.instant("agents.model.defaultNone"),
      });
    } else {
      // A reserve may be none: the empty pair.
      options.push({ value: "", text: this.translate.instant("agents.model.none") });
    }
    for (const provider of list) options.push({ value: provider.id, text: provider.label ?? provider.id });
    const shown = this.shownProvider();
    if (shown && !list.some((provider) => provider.id === shown))
      options.push({
        value: shown,
        text: this.translate.instant("agents.model.missingOption", { name: shown }),
      });
    return options;
  });

  /** Options of the model select: those of the chosen provider, with a gone model kept and marked. */
  protected readonly modelOptions = computed<PairOption[]>(() => {
    const shown = this.shownProvider();
    if (!shown) return [];
    const descriptor = (this.providers() ?? []).find((provider) => provider.id === shown);
    const models = descriptor?.models ?? [];
    const options: PairOption[] = [{ value: "", text: this.translate.instant("agents.model.choose") }];
    for (const name of models) options.push({ value: name, text: name });
    const model = this.shownModel();
    if (model && !models.includes(model))
      options.push({
        value: model,
        text: this.translate.instant("agents.model.missingOption", { name: model }),
      });
    return options;
  });

  /** Accessible name of the provider select, when no separate label text names it apart. */
  protected readonly providerPlaceholder = computed(() => this.translate.instant("agents.model.provider"));

  /** Whether the model select waits for a provider. */
  protected readonly modelDisabled = computed(() => this.disabled() || !this.shownProvider());

  /** A stored pair chosen already, when the fields come with one: they wait for nothing. */
  protected readonly modelPlaceholder = computed(() =>
    this.modelDisabled()
      ? this.translate.instant("agents.model.providerFirst")
      : this.translate.instant("agents.model.choose")
  );

  protected readonly providerId = computed(() => `${this.prefix()}-provider-${this.uid()}`);
  protected readonly modelId = computed(() => `${this.prefix()}-model-${this.uid()}`);

  constructor() {
    effect(() => {
      // A pair chosen elsewhere replaces the one waiting here.
      this.provider();
      this.model();
      untracked(() => this.waitingProvider.set(null));
    });
  }

  /** A provider changed: the model waits for the choice, nothing is emitted until it is chosen. */
  protected pickProvider(event: unknown): void {
    const provider = textOf(event);
    if (provider === "") {
      this.waitingProvider.set(null);
      this.pairChange.emit({ provider: "", model: "" });
      return;
    }
    this.waitingProvider.set(provider);
  }

  /** A model changed: with a provider, the pair is whole and goes to the owner. */
  protected pickModel(event: unknown): void {
    const model = textOf(event);
    const provider = this.shownProvider();
    if (!provider || !model) return;
    this.waitingProvider.set(null);
    this.pairChange.emit({ provider, model });
  }
}
