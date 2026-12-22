import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
  type WritableSignal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfPasswordFieldComponent,
  DcfProgressComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import type {
  HarnessContributionCatalogLike,
  HarnessModelProvider,
  HarnessProviderBudgetState,
  HarnessProviderConnectionTestResult,
  HarnessProviderDefault,
  HarnessProviderRemovalResult,
  HarnessProviderSettingField,
  HarnessProviderSettingsSave,
  HarnessProviderUpdateRequest,
  HarnessProviderView,
  HarnessProviderWriteRequest,
  HarnessProvidersBudget,
} from "../ai/types";
import { collectModelProviders } from "../ai/types";
import { HarnessProviderManagerComponent } from "./harness-provider-manager/harness-provider-manager.component";
import type { IHarnessProvidersTheme } from "./theme";
import { harnessProvidersTheme } from "./theme";

/**
 * @description Per-provider spend view resolved for a provider card.
 * @summary Flattens the budget snapshot's per-provider entry into the values the
 * card renders: spend, cap, currency, clamped percentage, and budget state.
 * `cap` is `null` when the provider has no cap.
 * @typedef HarnessProviderSpendView
 * @category Harness UI
 */
interface HarnessProviderSpendView {
  spent: number;
  cap: number | null;
  currency: string;
  pct: number;
  state: HarnessProviderBudgetState;
}

/** Presentation-only pricing/metadata for the model catalog. */
interface HarnessModelCatalogMeta {
  context: string;
  input: string;
  output: string;
  latency: string;
  tags: readonly string[];
}

const MODEL_META: readonly {
  readonly match: RegExp;
  readonly meta: HarnessModelCatalogMeta;
}[] = [
  {
    match: /opus/i,
    meta: {
      context: "200k",
      input: "$15.00",
      output: "$75.00",
      latency: "1.9s",
      tags: ["reasoning", "premium"],
    },
  },
  {
    match: /sonnet/i,
    meta: {
      context: "200k",
      input: "$3.00",
      output: "$15.00",
      latency: "1.2s",
      tags: ["reasoning"],
    },
  },
  {
    match: /haiku/i,
    meta: {
      context: "200k",
      input: "$0.80",
      output: "$4.00",
      latency: "0.6s",
      tags: ["cheap", "fast"],
    },
  },
  {
    match: /gpt-5\.1|gpt-5-1/i,
    meta: {
      context: "272k",
      input: "$1.25",
      output: "$10.00",
      latency: "1.4s",
      tags: ["fast"],
    },
  },
  {
    match: /gpt-5-mini|gpt-5\.1-mini/i,
    meta: {
      context: "128k",
      input: "$0.30",
      output: "$1.20",
      latency: "0.9s",
      tags: ["cheap", "fast"],
    },
  },
  {
    match: /gpt-4o/i,
    meta: {
      context: "128k",
      input: "$2.50",
      output: "$10.00",
      latency: "1.1s",
      tags: ["reasoning"],
    },
  },
  {
    match: /gemini.*flash/i,
    meta: {
      context: "1M",
      input: "$0.30",
      output: "$2.50",
      latency: "0.8s",
      tags: ["cheap", "fast"],
    },
  },
  {
    match: /deepseek/i,
    meta: {
      context: "128k",
      input: "$0.27",
      output: "$1.10",
      latency: "1.1s",
      tags: ["cheap"],
    },
  },
];

let nextProvidersId = 0;

/**
 * @description Harness model-providers page (`ngx-decaf-harness-providers-page`).
 * @summary Lists the normalized LLM providers collected from a contribution
 * catalog and/or a supplied provider list via {@link collectModelProviders},
 * shows each provider's models, default model, and metadata, and renders an
 * editable settings form for providers that declare setting fields. Submitting
 * a form emits {@link HarnessProvidersPage.settingsSave} with coerced values;
 * secret inputs are cleared from the DOM after emitting, and secret
 * (`type: "secret"`) fields always render the
 * `harness.ai.providers.secretPlaceholder` i18n placeholder, ignoring any
 * provider-supplied `field.placeholder`. Providers not listed in
 * {@link HarnessProvidersPage.settingsEditableIds} render their settings
 * read-only with a translated note and no Save action; while
 * {@link HarnessProvidersPage.settingsSaving} is true the Save button is
 * disabled with a loader while the fields stay editable. The Import config and
 * Add provider actions render only with
 * {@link HarnessProvidersPage.providerManagement} on.
 *
 * @example
 * ```html
 * <ngx-decaf-harness-providers-page
 *   [catalog]="catalog"
 *   (settingsSave)="persistProviderSettings($event)"
 * ></ngx-decaf-harness-providers-page>
 * ```
 *
 * @class HarnessProvidersPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfPasswordFieldComponent,
    DcfProgressComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessProviderManagerComponent,
  ],
  templateUrl: "./harness-providers.page.html",
  styleUrl: "./harness-providers.page.scss",
})
export class HarnessProvidersPage {
  /** Theme slots of the providers page. */
  readonly theme: IHarnessProvidersTheme = harnessProvidersTheme;
  private readonly uid = `harness-providers-${nextProvidersId++}`;
  readonly headingId = `${this.uid}-title`;
  /** Stable ids derived from the page uid for the catalog filters and routing controls. */
  readonly catalogProviderFilterId = `${this.uid}-catalog-provider-filter`;
  readonly catalogTagFilterId = `${this.uid}-catalog-tag-filter`;
  readonly routingPrimaryId = `${this.uid}-routing-primary`;
  readonly routingCheapId = `${this.uid}-routing-cheap`;
  readonly routingFallbackId = `${this.uid}-routing-fallback`;
  readonly triggersLabelId = `${this.uid}-triggers`;
  readonly routingRetryId = `${this.uid}-routing-retry`;
  readonly routingEscalateId = `${this.uid}-routing-escalate`;
  readonly routingFallbackOnCapId = `${this.uid}-routing-fallback-on-cap`;
  readonly routingCapId = `${this.uid}-routing-cap`;
  /** Selected values of the dynamic provider setting selects, keyed by `<providerId>:<fieldKey>`. */
  private readonly settingsValues = signal<Record<string, string>>({});

  /** Contribution catalog whose model-provider entries are rendered. */
  readonly catalog = input<HarnessContributionCatalogLike | null>(null);
  /** Additional raw model-provider entries merged with the catalog. */
  readonly modelProviders = input<readonly unknown[]>([]);
  /**
   * Effective budget/cap view feeding the header spend chip and the
   * per-provider spend meters. `null` hides both rather than fabricating spend.
   */
  readonly budget = input<HarnessProvidersBudget | null>(null);
  /**
   * Whether to render the embedded {@link HarnessProviderManagerComponent}
   * add/edit/remove/test/set-default surface and the Import config and Add
   * provider actions. Defaults to `false`; a host turns it on only when the
   * `providers` plugin is enabled so a disabled plugin shows no management
   * controls.
   */
  readonly providerManagement = input(false);
  /**
   * Ids of the providers whose settings form can be saved. `null` keeps every
   * provider editable; an empty list or a list without the provider id renders
   * that provider's settings read-only with the translated note.
   */
  readonly settingsEditableIds = input<readonly string[] | null>(null);
  /**
   * Whether a provider settings save is in flight: the Save button is disabled
   * with a loader while the fields stay editable.
   */
  readonly settingsSaving = input(false);
  /** Persisted provider records rendered by the manager. */
  readonly providerRecords = input<readonly HarnessProviderView[]>([]);
  /** Current default provider/model, used to badge and preselect the manager. */
  readonly providerDefault = input<HarnessProviderDefault | null>(null);
  /** Secret-safe connection-test results keyed by provider id. */
  readonly providerTestResults = input<
    Readonly<Record<string, HarnessProviderConnectionTestResult>>
  >({});
  /** Id of the provider whose Test action is in flight, disabling its button. */
  readonly providerBusyId = input<string | null>(null);
  /**
   * Pending removal confirmation, including the sessions pinned to the provider,
   * or `null` when no removal is awaiting confirmation.
   */
  readonly providerRemoval = input<HarnessProviderRemovalResult | null>(null);
  /** Message from the last failed provider save, surfaced above the manager. */
  readonly providerSubmitError = input<string | null>(null);
  /** Message from the last successful provider save, surfaced above the manager. */
  readonly providerSubmitSuccess = input<string | null>(null);
  /** Normalized, deduplicated providers sorted for display. */
  readonly providers = computed<HarnessModelProvider[]>(() =>
    collectModelProviders(this.catalog(), this.modelProviders())
  );
  /**
   * Provider ids backed by a persisted user configuration or active default.
   * Catalog-only entries stay unconfigured until the operator adds a provider
   * or selects a default, so they are never presented as connected.
   */
  readonly configuredProviderIds = computed<ReadonlySet<string>>(() => {
    const ids = new Set<string>();
    for (const record of this.providerRecords()) ids.add(record.id);
    const defaultProvider = this.providerDefault()?.provider;
    if (defaultProvider) ids.add(defaultProvider);
    return ids;
  });

  readonly catalogHeadingId = `${this.uid}-catalog`;
  readonly routingHeadingId = `${this.uid}-routing`;

  /** Model catalog rows flattened from every provider's declared models. */
  readonly catalogRows = computed(() =>
    this.providers().flatMap((provider) =>
      provider.models.map((model) => ({
        key: `${provider.id}-${model}`,
        providerId: provider.id,
        model,
        providerLabel: provider.label || provider.id,
        meta: this.modelMeta(model),
      }))
    )
  );

  /** Distinct tags across the catalog, sorted for the tag filter. */
  readonly catalogTagOptions = computed(() => {
    const tags = new Set<string>();
    for (const row of this.catalogRows()) {
      for (const tag of row.meta.tags) tags.add(tag);
    }
    return Array.from(tags).sort();
  });

  /** Local catalog filters; empty string means "all". */
  readonly catalogProviderFilter = signal<string>("");
  readonly catalogTagFilter = signal<string>("");

  /** Catalog rows narrowed by the provider and tag filters. */
  readonly filteredCatalogRows = computed(() => {
    const provider = this.catalogProviderFilter();
    const tag = this.catalogTagFilter();
    return this.catalogRows().filter(
      (row) =>
        (!provider || row.providerId === provider) &&
        (!tag || row.meta.tags.includes(tag))
    );
  });

  /** Every provider/model pair as `providerId/model` routing options. */
  readonly modelOptions = computed(() =>
    this.providers().flatMap((provider) =>
      provider.models.map((model) => ({
        value: `${provider.id}/${model}`,
        label: `${provider.label || provider.id} \u00b7 ${model}`,
      }))
    )
  );

  /** Routing select options built from every provider/model pair. */
  readonly modelSelectOptions = computed(() =>
    this.modelOptions().map((option) => ({
      value: option.value,
      text: option.label,
    }))
  );

  /** Catalog provider filter options: the "all" entry plus every provider. */
  readonly catalogProviderOptions = computed(() => [
    { value: "", text: "harness.ai.providers.allProviders" },
    ...this.providers().map((provider) => ({
      value: provider.id,
      text: provider.label || provider.id,
    })),
  ]);

  /** Catalog tag filter options: the "all" entry plus every declared tag. */
  readonly catalogTagSelectOptions = computed(() => [
    { value: "", text: "harness.ai.providers.allTags" },
    ...this.catalogTagOptions().map((tag) => ({ value: tag, text: tag })),
  ]);

  /** Local routing overrides; `null` falls back to the derived default. */
  readonly primaryOverride = signal<string | null>(null);
  readonly cheapOverride = signal<string | null>(null);
  readonly fallbackOverride = signal<string | null>(null);
  readonly retryOnRateLimit = signal(true);
  readonly escalateOnLowConfidence = signal(true);
  readonly fallbackOnCap = signal(true);
  readonly capPerTask = signal<number | string>(3);

  readonly defaultPrimary = computed(() => {
    const provider = this.providers()[0];
    if (!provider) return "";
    const model = provider.defaultModel || provider.models[0] || "";
    return model ? `${provider.id}/${model}` : "";
  });

  readonly defaultCheap = computed(() => {
    for (const provider of this.providers()) {
      for (const model of provider.models) {
        if (this.modelMeta(model).tags.includes("cheap")) {
          return `${provider.id}/${model}`;
        }
      }
    }
    return this.defaultPrimary();
  });

  readonly effectivePrimary = computed(
    () => this.primaryOverride() || this.defaultPrimary()
  );
  readonly effectiveCheap = computed(
    () => this.cheapOverride() || this.defaultCheap()
  );
  readonly effectiveFallback = computed(() => {
    const override = this.fallbackOverride();
    if (override !== null) return override;
    const primary = this.effectivePrimary();
    return this.modelOptions()
      .map((option) => option.value)
      .filter((value) => value !== primary)
      .slice(0, 2)
      .join(" \u2192 ");
  });

  /** Emits the coerced settings values for a provider when its form submits. */
  readonly settingsSave = output<HarnessProviderSettingsSave>();

  /** Emits when the user asks to add another provider. */
  readonly addProvider = output<void>();

  /** Emits when the user asks to import provider configuration. */
  readonly importConfig = output<void>();

  /** Emits the manager's create request (`POST /providers`). */
  readonly providerCreate = output<HarnessProviderWriteRequest>();
  /** Emits the manager's update request (`PUT /providers/:id`). */
  readonly providerUpdate = output<{
    id: string;
    body: HarnessProviderUpdateRequest;
  }>();
  /** Emits a provider id when the operator asks to remove it (before confirm). */
  readonly providerRemoveRequest = output<string>();
  /** Emits a provider id when the operator confirms the pending removal. */
  readonly providerRemoveConfirm = output<string>();
  /** Emits when the operator cancels the pending removal. */
  readonly providerRemoveCancel = output<void>();
  /** Emits a provider id when the operator runs a connection test. */
  readonly providerTest = output<string>();
  /** Emits the provider/model pair when the operator sets a default. */
  readonly providerDefaultSet = output<{ provider: string; model: string }>();

  /**
   * @description Resolve the presentation metadata (context, price, latency,
   * tags) for a model id from the static catalog table.
   * @param {string} model - the model id.
   * @returns {HarnessModelCatalogMeta} the catalog metadata, with dashes when
   * the model is not in the table.
   */
  modelMeta(model: string): HarnessModelCatalogMeta {
    const normalized = model.toLowerCase();
    const hit = MODEL_META.find((entry) => entry.match.test(normalized));
    return (
      hit?.meta ?? {
        context: "\u2014",
        input: "\u2014",
        output: "\u2014",
        latency: "\u2014",
        tags: [],
      }
    );
  }

  /**
   * @description Configuration status for a provider card.
   * @summary Catalog-only entries that are neither user-configured nor the
   * active default report `"catalog"` instead of `"connected"`. A configured
   * provider reports `"connected"` when enabled with models and `"unavailable"`
   * when disabled or empty.
   * @param {HarnessModelProvider} provider - the provider.
   * @returns {"connected"|"unavailable"|"catalog"} the status state.
   */
  providerHealth(
    provider: HarnessModelProvider
  ): "connected" | "unavailable" | "catalog" {
    if (!this.configuredProviderIds().has(provider.id)) return "catalog";
    const record = this.providerRecords().find(
      (entry) => entry.id === provider.id
    );
    if (record && record.enabled === false) return "unavailable";
    return provider.models.length ? "connected" : "unavailable";
  }

  /**
   * @description Masked, non-secret key fingerprint for a provider that
   * declares a secret setting field (cosmetic; never derived from a real key).
   * @param {HarnessModelProvider} provider - the provider.
   * @returns {string} a masked fingerprint, or an em dash when the provider
   * has no secret credential field.
   */
  providerKeyFingerprint(provider: HarnessModelProvider): string {
    const hasSecret = provider.settings?.fields?.some(
      (field) => field.type === "secret"
    );
    if (!hasSecret) return "\u2014";
    let hash = 2166136261;
    for (let index = 0; index < provider.id.length; index += 1) {
      hash ^= provider.id.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `\u2022\u2022\u2022\u2022${((hash >>> 0) & 0xffff).toString(16).padStart(4, "0")}`;
  }

  /**
   * @description Resolve the per-provider spend meter from the budget view.
   * @summary Returns `null` when the budget has no entry for the provider, so a
   * card never shows invented spend. `pct` is the clamped usage percentage.
   * @param {HarnessModelProvider} provider - the provider.
   * @returns {HarnessProviderSpendView|null} the spend view, or `null` when
   * unmeasured.
   */
  providerBudget(
    provider: HarnessModelProvider
  ): HarnessProviderSpendView | null {
    const entry = this.budget()?.providerUsage?.find(
      (usage) => usage.provider === provider.id
    );
    if (!entry) return null;
    const ratio =
      entry.usageRatio ??
      (entry.cap !== null && entry.cap > 0 ? entry.spent / entry.cap : null);
    const pct =
      ratio === null ? 0 : Math.min(100, Math.max(0, Math.round(ratio * 100)));
    return {
      spent: entry.spent,
      cap: entry.cap,
      currency: entry.currency,
      pct,
      state: entry.state,
    };
  }

  /**
   * @description Format a monetary value in its currency.
   * @param {number} value - the amount.
   * @param {string} currency - the ISO currency code.
   * @returns {string} the formatted amount, falling back to a plain suffix when
   * the environment cannot format the currency.
   */
  money(value: number, currency: string): string {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
      }).format(value);
    } catch {
      return `${value.toFixed(2)} ${currency}`;
    }
  }

  onCatalogProviderFilter(value: string): void {
    this.catalogProviderFilter.set(value ?? "");
  }

  onCatalogTagFilter(value: string): void {
    this.catalogTagFilter.set(value ?? "");
  }

  onSelectChange(target: WritableSignal<string | null>, value: string): void {
    target.set(value ?? null);
  }

  onFallbackInput(event: unknown): void {
    this.fallbackOverride.set(this.valueOf(event));
  }

  onCapInput(event: unknown): void {
    const raw = this.valueOf(event);
    this.capPerTask.set(raw === "" ? "" : Number(raw));
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @returns {string} the normalized string value.
   */
  valueOf(value: unknown): string {
    const raw =
      value &&
      typeof value === "object" &&
      "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /**
   * @description Build the accessible group label id of a provider settings group.
   * @param {number} index - the provider's index in the rendered list.
   * @returns {string} the group heading element id.
   */
  settingsGroupId(index: number): string {
    return `${this.uid}-settings-${index}`;
  }

  /**
   * @description Select options of one dynamic provider setting field.
   * @param {HarnessProviderSettingField} field - the setting field.
   * @returns {{ value: string; text: string }[]} one option per declared value.
   */
  settingOptions(
    field: HarnessProviderSettingField
  ): Array<{ value: string; text: string }> {
    return (field.options ?? []).map((option) => ({
      value: option.value,
      text: option.label || option.value,
    }));
  }

  /**
   * @description Current value of a provider setting select, falling back to the field default.
   * @param {HarnessModelProvider} provider - the provider being configured.
   * @param {HarnessProviderSettingField} field - the setting field.
   * @returns {string} the selected or default value.
   */
  settingValue(
    provider: HarnessModelProvider,
    field: HarnessProviderSettingField
  ): string {
    const stored = this.settingsValues()[`${provider.id}:${field.key}`];
    if (stored !== undefined) return stored;
    const value = field.default;
    return typeof value === "string" || typeof value === "number"
      ? String(value)
      : "";
  }

  /**
   * @description Record the chosen value of a provider setting select.
   * @param {string} providerId - the provider id.
   * @param {string} key - the setting field key.
   * @param {string} value - the chosen option value.
   * @returns {void}
   */
  setSettingValue(providerId: string, key: string, value: string): void {
    this.settingsValues.update((current) => ({
      ...current,
      [`${providerId}:${key}`]: value ?? "",
    }));
  }

  /**
   * @description Progress palette matching a provider spend state.
   * @param {HarnessProviderBudgetState} state - the budget state.
   * @returns {{ rule: string; color: string }[]} a progress palette entry for that state.
   */
  spendPalette(
    state: HarnessProviderBudgetState
  ): Array<{ rule: string; color: string }> {
    const color =
      state === "hard-stop"
        ? "bg-error-500 dark:bg-error-400"
        : state === "warning"
          ? "bg-warning-500 dark:bg-warning-400"
          : "bg-success-500 dark:bg-success-400";
    return [{ rule: ">=0", color }];
  }

  /**
   * @description Build a stable DOM id for a provider card heading.
   * @param {number} index - the provider's index in the rendered list.
   * @returns {string} the heading element id.
   */
  providerHeadingId(index: number): string {
    return `${this.uid}-provider-${index}`;
  }

  /**
   * @description Build a stable DOM id for a provider setting input.
   * @param {number} index - the provider's index in the rendered list.
   * @param {string} key - the setting field key.
   * @returns {string} the input element id.
   */
  fieldId(index: number, key: string): string {
    return `${this.uid}-field-${index}-${key}`;
  }

  /**
   * @description Build a stable DOM id for a field description.
   * @param {number} index - the provider's index in the rendered list.
   * @param {string} key - the setting field key.
   * @returns {string} the description element id.
   */
  descriptionId(index: number, key: string): string {
    return `${this.uid}-description-${index}-${key}`;
  }

  /**
   * @description Build a stable DOM id for a secret field hint.
   * @param {number} index - the provider's index in the rendered list.
   * @param {string} key - the setting field key.
   * @returns {string} the hint element id.
   */
  secretHintId(index: number, key: string): string {
    return `${this.uid}-secret-hint-${index}-${key}`;
  }

  /**
   * @description Build a stable DOM id for an environment-variable note.
   * @param {number} index - the provider's index in the rendered list.
   * @param {string} key - the setting field key.
   * @returns {string} the env-var note element id.
   */
  envVarId(index: number, key: string): string {
    return `${this.uid}-env-var-${index}-${key}`;
  }

  /**
   * @description Render a field's default as input text.
   * @param {HarnessProviderSettingField} field - the setting field.
   * @returns {string|number} the default when it is a string or number, else
   * an empty string.
   */
  defaultText(field: HarnessProviderSettingField): string | number {
    const value = field.default;
    return typeof value === "string" || typeof value === "number" ? value : "";
  }

  /**
   * @description Test whether a value equals the field's declared default.
   * @param {HarnessProviderSettingField} field - the setting field.
   * @param {string} value - the candidate value.
   * @returns {boolean} `true` when `value` matches `field.default`.
   */
  isDefault(field: HarnessProviderSettingField, value: string): boolean {
    return field.default === value;
  }

  /**
   * @description Whether one provider's settings form is editable.
   * @summary `true` when {@link HarnessProvidersPage.settingsEditableIds} is
   * `null` or lists the provider id; otherwise the form renders read-only.
   * @param {HarnessModelProvider} provider - the provider being configured.
   * @returns {boolean} `true` when the settings form accepts a save.
   */
  providerSettingsEditable(provider: HarnessModelProvider): boolean {
    const ids = this.settingsEditableIds();
    return ids === null || ids.includes(provider.id);
  }

  /**
   * @description Read a submitted settings form and emit the coerced values.
   * @summary Prevents the native submit, ignores read-only providers and
   * submits while {@link HarnessProvidersPage.settingsSaving} is true, coerces
   * each declared field according to its type (booleans from presence, numbers
   * from finite parsing, secrets only when non-empty), clears password inputs
   * from the DOM, and emits {@link HarnessProvidersPage.settingsSave}.
   * @param {HarnessModelProvider} provider - the provider being configured.
   * @param {Event} event - the form submit event.
   * @returns {void}
   */
  saveSettings(provider: HarnessModelProvider, event: Event): void {
    event.preventDefault();
    if (!this.providerSettingsEditable(provider) || this.settingsSaving())
      return;
    const form = event.target as HTMLFormElement | null;
    if (!form) return;
    const data = new FormData(form);
    const values: Record<string, string | number | boolean> = {};
    for (const field of provider.settings?.fields ?? []) {
      if (field.type === "select") {
        values[field.key] = this.settingValue(provider, field);
        continue;
      }
      if (field.type === "boolean") {
        values[field.key] = data.has(field.key);
        continue;
      }
      const raw = data.get(field.key);
      if (typeof raw !== "string") continue;
      if (field.type === "secret") {
        if (raw.trim().length) values[field.key] = raw;
        continue;
      }
      if (field.type === "number") {
        const parsed = Number(raw);
        values[field.key] = Number.isFinite(parsed) ? parsed : raw;
        continue;
      }
      values[field.key] = raw;
    }
    for (const input of Array.from(
      form.querySelectorAll<HTMLInputElement>('input[type="password"]')
    )) {
      input.value = "";
    }
    this.settingsSave.emit({ providerId: provider.id, values });
  }
}

export { HarnessProvidersPage as HarnessProvidersComponent };
