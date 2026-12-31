/**
 * @module harness-ui/workflow/harness-block-inspector/harness-block-inspector.component
 * @description Kind-specific editor of one workflow block.
 * @summary Renders the editors a workflow block needs (prompt/model plus the routing summary and
 * the execution group for `llm`/`agent`, the agent picker for `agent`, and the command,
 * condition, human options and notify message fields) and emits patch and remove events. Renders
 * through an external template and the {@link harnessBlockInspectorTheme} slots: every visual
 * class comes from `theme.ts`, and the host palette follows {@link NgxMediaService}. It
 * implements `IDecafComponent` and carries `@Dynamic()`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import { SlicePipe } from "@angular/common";
import { Router } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfMultiSelectComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfCronBuilderComponent } from "@decaf-ts/for-angular/cron";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessModalComponent,
  HARNESS_PROVIDERS_API,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type {
  BoardColumnView,
  WorkflowBlock,
  WorkflowBlockAverage,
  WorkflowBlockResult,
  WorkflowTrigger,
  WorkflowTriggerEventRow,
  WorkflowTriggerView,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  HARNESS_SETTINGS_ROWS_PAGE,
} from "@decaf-ts/harness-core/ui";
import { hasAnswerForm, type AgentProfileView, type LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import {
  browserTimeZone,
  defaultTrigger,
  formatMoneyAmount,
  normalizeTrigger,
  sameTrigger,
  scheduleCronValue,
  triggerSentence as triggerSentenceOf,
  TRIGGER_KINDS,
} from "../block-mix";
import type { TriggerKind } from "../block-mix";
import type { IHarnessBlockInspectorTheme } from "./theme";
import { harnessBlockInspectorTheme } from "./theme";

function parseLimit(value: unknown): number | undefined {
  const cleaned = String(value ?? "")
    .trim()
    .replace(/[$,\s]/g, "");
  if (!cleaned || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return undefined;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * @description Block inspector (`ngx-decaf-harness-block-inspector`).
 * @summary Renders kind-specific editors for the bound `block` input (prompt/model for LLM blocks, condition for branches, options for human gates, agent selection for agent blocks) and emits {@link HarnessBlockInspector.change} patches or {@link HarnessBlockInspector.remove}.
 *
 * Data-testids (`inspector-*`, from `inspector-title` and `inspector-empty` through the
 * kind-specific `inspector-*-input` fields to `inspector-remove`) are the verification contract.
 *
 * @class HarnessBlockInspector
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-block-inspector",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfCronBuilderComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfMultiSelectComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    SlicePipe,
  ],
  templateUrl: "./harness-block-inspector.component.html",
  styleUrl: "./harness-block-inspector.component.scss",
})
// catalog-registered component id is HarnessBlockInspector
export class HarnessBlockInspector implements IDecafComponent {
  /** Theme slots of the inspector. */
  readonly theme: IHarnessBlockInspectorTheme = harnessBlockInspectorTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-block-inspector-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  readonly block = input<WorkflowBlock | undefined>(undefined);
  readonly agents = input<AgentProfileView[]>([]);
  /** Board columns of the workflow's project, for the "by a card" trigger. */
  readonly columns = input<readonly BoardColumnView[]>([]);
  /** Board sources of the workflow's project, for the "by a card" and "by a ticket" triggers. */
  readonly sources = input<readonly { id: string; title: string }[]>([]);
  /** Trigger of the workflow as the server shows it, with state, next time and note. */
  readonly trigger = input<WorkflowTriggerView | undefined>(undefined);
  /** Whether the workflow has a published version. */
  readonly published = input(false);
  /** Whether the columns and sources lists could not be read. */
  readonly listsFailed = input(false);
  /** Result of the block in the open run, when one is open. */
  readonly result = input<WorkflowBlockResult | undefined>(undefined);
  /** Name of the project of the workflow; empty when it has none or could not be read. */
  readonly projectName = input("");
  /** Name of the block an edge `failed` of this block leads to, when it has one. */
  readonly failureTarget = input<string | undefined>(undefined);
  /** Problem the server validation found in the answer form of this block, when one exists. */
  readonly formProblem = input<string | undefined>(undefined);
  /** Usual cost, tokens and price of the block, when known. */
  readonly average = input<WorkflowBlockAverage | undefined>(undefined);
  /** Number of validation problems of the block. */
  readonly problems = input<number>(0);
  // "change" is the block patch event consumed by the workflow canvas
  readonly change = output<{ id: string; patch: Partial<WorkflowBlock> }>();
  readonly remove = output<string>();
  /** The two limits of the trigger changed in the inspector. */
  readonly limits = output<{ atOnce: number; perHour: number }>();
  /** A received event whose run should be opened on the page. */
  readonly openRun = output<string>();

  private readonly api = inject(HarnessUiApi);
  private readonly providersApi = inject(HARNESS_PROVIDERS_API, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;

  /** Example shown in the help of the answer form. */
  readonly formExample =
    '{"type":"object","properties":{"size":{"type":"string","enum":["S","M","L"]},"confidence":{"type":"number"}}}';

  /** Options of the "on cap" select: stop and try once with the main model. */
  readonly onCapOptions: { value: string; text: string }[] = [
    { value: "stop", text: "harness.workflow.inspector.exec.onCapStop" },
    { value: "main", text: "harness.workflow.inspector.exec.onCapMain" },
  ];

  /** Provider model catalogue read for the model selects. */
  private readonly providers = signal<LlmProviderDescriptor[]>([]);
  /** Whether the models could not be read. */
  readonly modelsFailed = signal(false);
  /** Default provider/model of the application, when it could be read. */
  private readonly appDefault = signal<{ provider: string; model: string } | undefined>(undefined);

  /** Draft trigger of the trigger block, absent read as by hand. */
  readonly currentTrigger = computed<WorkflowTrigger>(() => normalizeTrigger(this.block()?.trigger));
  /** Kind of the draft trigger. */
  readonly triggerKind = computed<TriggerKind>(() => this.currentTrigger().kind as TriggerKind);
  /** Translation key and values of the sentence that says when the workflow starts. */
  readonly sentence = computed(() =>
    triggerSentenceOf(this.currentTrigger(), {
      columns: this.columns(),
      sources: this.sources(),
      listsFailed: this.listsFailed(),
    })
  );
  /** Time zone said in the help of the cron builder. */
  readonly zone = browserTimeZone();
  /** Text of the next start, only for a schedule trigger that is on. */
  readonly nextAtText = computed<string | undefined>(() => {
    const view = this.trigger();
    if (!view || !view.on || this.triggerKind() !== "schedule" || view.nextAt === undefined) {
      return undefined;
    }
    const date = new Date(view.nextAt);
    if (Number.isNaN(date.getTime())) return undefined;
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
  });
  /** What keeps the trigger from hearing: the note of the server, else why it paused. */
  readonly stopMessage = computed(() => {
    const view = this.trigger();
    if (!view) return "";
    return view.note ?? view.paused ?? "";
  });
  /** Whether the draft trigger differs from the published one while a version is published. */
  readonly publishFirst = computed(() => {
    const view = this.trigger();
    if (!this.published() || !view) return false;
    return !sameTrigger(this.block()?.trigger, view.trigger);
  });
  /** Options of the trigger kind select. */
  readonly kindOptions: { value: TriggerKind; text: string }[] = TRIGGER_KINDS.map((kind) => ({
    value: kind,
    text: `harness.workflow.trigger.kind.${kind}`,
  }));
  /** Options of the card event select. */
  readonly taskEventOptions: { value: string; text: string }[] = [
    { value: "created", text: "harness.workflow.trigger.task.created" },
    { value: "moved", text: "harness.workflow.trigger.task.moved" },
    { value: "approved", text: "harness.workflow.trigger.task.approved" },
  ];
  /** Options of the ticket event select. */
  readonly ticketEventOptions: { value: string; text: string }[] = [
    { value: "new", text: "harness.workflow.trigger.ticket.new" },
    { value: "moved", text: "harness.workflow.trigger.ticket.moved" },
  ];
  /** Options of the column select, keeping the column the document names when the list could not be read. */
  readonly columnOptions = computed<{ value: string; text: string }[]>(() => {
    const current = this.currentTrigger();
    const options = this.columns().map((column) => ({ value: column.id, text: column.title }));
    const named = current.kind === "task" ? current.columnId : undefined;
    if (named && !options.some((option) => option.value === named)) {
      options.unshift({ value: named, text: named });
    }
    return options;
  });
  /** Options of the card source select, with "Any" first. */
  readonly sourceOptions = computed<{ value: string; text: string }[]>(() => {
    const current = this.currentTrigger();
    const options = [
      { value: "", text: "harness.workflow.trigger.any" },
      ...this.sources().map((source) => ({ value: source.id, text: source.title })),
    ];
    const named = current.kind === "task" ? current.source : undefined;
    if (named && !options.some((option) => option.value === named)) {
      options.push({ value: named, text: named });
    }
    return options;
  });
  /** Options of the ticket source select, keeping the source the document names when the list could not be read. */
  readonly ticketSourceOptions = computed<{ value: string; text: string }[]>(() => {
    const current = this.currentTrigger();
    const options = this.sources().map((source) => ({ value: source.id, text: source.title }));
    const named = current.kind === "ticket" ? current.source : undefined;
    if (named && !options.some((option) => option.value === named)) {
      options.push({ value: named, text: named });
    }
    return options;
  });
  /** Cron expression shown by the cron builder. */
  readonly cronValue = computed(() => scheduleCronValue(this.currentTrigger()));
  /** At-once limit field text, saved when left. */
  readonly atOnceDraft = linkedSignal(() => String(this.trigger()?.atOnce ?? 3));
  /** Per-hour limit field text, saved when left. */
  readonly perHourDraft = linkedSignal(() => String(this.trigger()?.perHour ?? 20));
  /** Whether the received-events window is open. */
  readonly eventsOpen = signal(false);
  /** Events read by page, newest first. */
  readonly eventsRows = signal<WorkflowTriggerEventRow[]>([]);
  /** Whole number of events the trigger received. */
  readonly eventsTotal = signal(0);
  /** Why the next page of events could not be read. */
  readonly eventsMoreError = signal<string | null>(null);
  /** Whether a page of events is being read. */
  readonly eventsLoading = signal(false);
  private eventsPage = 1;

  /** Provider/model pairs offered by the active providers. */
  private readonly offeredModels = computed<string[]>(() =>
    this.providers().flatMap((provider) =>
      (provider.models ?? []).map((model) => `${provider.id}/${model}`)
    )
  );

  /** Reference of the block model, found under its provider or a provider that has it. */
  private readonly blockModelRef = computed<string>(() => {
    const current = this.block();
    const model = current?.model?.trim();
    if (!current || !model) return "";
    if (current.provider) return `${current.provider}/${model}`;
    if (model.includes("/")) return model;
    const host = this.providers().find((provider) =>
      (provider.models ?? []).includes(model)
    );
    return host ? `${host.id}/${model}` : model;
  });

  /** Normalized reference of a model text of the document, for the selects. */
  private normalizeModel(text: string): string {
    const trimmed = text.trim();
    if (!trimmed || trimmed.includes("/")) return trimmed;
    const host = this.providers().find((provider) =>
      (provider.models ?? []).includes(trimmed)
    );
    return host ? `${host.id}/${trimmed}` : trimmed;
  }

  /** Value shown by the model select of an llm block. */
  readonly modelValue = computed(() => this.blockModelRef());

  /** Options of the model select of an llm block. */
  readonly modelOptions = computed<{ value: string; text: string }[]>(() => {
    const current = this.modelValue();
    const options: { value: string; text: string }[] = [
      { value: "", text: "harness.workflow.inspector.modelDefault" },
    ];
    if (this.modelsFailed()) {
      return current ? [{ value: current, text: current }] : [options[0]];
    }
    for (const value of this.offeredModels()) {
      options.push({ value, text: value });
    }
    if (current && !options.some((option) => option.value === current)) {
      options.push({ value: current, text: current });
    }
    return options;
  });

  /** Whether no active provider offers the model the block names. */
  readonly modelGone = computed<boolean>(() => {
    const current = this.blockModelRef();
    if (!current || !this.providers().length) return false;
    return !this.offeredModels().includes(current);
  });

  /** Current cheap model of an llm block, from `config.models.cheap` or the older field. */
  readonly cheapValue = computed(() => {
    const current = this.block();
    if (!current) return "";
    const config = (current.config ?? {}) as Record<string, unknown>;
    const models = config["models"] as Record<string, unknown> | undefined;
    const configured =
      typeof models?.["cheap"] === "string" ? (models["cheap"] as string) : "";
    const legacy =
      typeof current.cheapModel === "string" ? current.cheapModel : "";
    return this.normalizeModel(configured || legacy);
  });

  /** Whether no active provider offers the cheap model of the block. */
  readonly cheapGone = computed<boolean>(() => {
    const current = this.cheapValue();
    if (!current || !this.providers().length) return false;
    return !this.offeredModels().includes(current);
  });

  /** Options of the cheap model select, with None first. */
  readonly cheapOptions = computed<{ value: string; text: string }[]>(() => {
    const none = { value: "", text: "harness.workflow.inspector.none" };
    const current = this.cheapValue();
    if (this.modelsFailed()) {
      return current ? [{ value: current, text: current }] : [none];
    }
    const options = [
      none,
      ...this.offeredModels().map((value) => ({ value, text: value })),
    ];
    if (current && !options.some((option) => option.value === current)) {
      options.push({ value: current, text: current });
    }
    return options;
  });

  /** Fallback models chosen for an llm block, in the order chosen. */
  readonly fallbackValues = computed<string[]>(() => {
    const current = this.block();
    if (!current) return [];
    const config = (current.config ?? {}) as Record<string, unknown>;
    const models = config["models"] as Record<string, unknown> | undefined;
    const configured = Array.isArray(models?.["fallbacks"])
      ? (models["fallbacks"] as unknown[])
          .filter((entry): entry is string => typeof entry === "string")
          .slice(0, 3)
      : [];
    if (configured.length) return configured.map((entry) => this.normalizeModel(entry));
    return current.fallbackModel
      ? [this.normalizeModel(current.fallbackModel)]
      : [];
  });

  /** Whether none of the chosen fallbacks is offered by an active provider. */
  readonly fallbacksGone = computed<boolean>(() => {
    const values = this.fallbackValues();
    if (!values.length || !this.providers().length) return false;
    return values.some((value) => !this.offeredModels().includes(value));
  });

  /** Options of the fallback multi-select. */
  readonly fallbackOptions = computed<{ value: string; text: string }[]>(() => {
    const current = this.fallbackValues();
    if (this.modelsFailed()) {
      return current.map((value) => ({ value, text: value }));
    }
    const options = this.offeredModels().map((value) => ({
      value,
      text: value,
    }));
    for (const value of current) {
      if (!options.some((option) => option.value === value)) {
        options.push({ value, text: value });
      }
    }
    return options;
  });

  /** Selected agent profile of the block, when the list has it. */
  readonly selectedAgent = computed(() => {
    const id = this.block()?.agentId;
    return id ? this.agents().find((entry) => entry.id === id) : undefined;
  });

  /** Read-only facts of the selected agent. */
  readonly agentFacts = computed(() => {
    const agent = this.selectedAgent();
    if (!agent) return undefined;
    return {
      model: agent.provider ? `${agent.provider}/${agent.model}` : agent.model || "—",
      output: agent.maxTokens !== undefined ? String(agent.maxTokens) : "—",
      mode: agent.approvalMode || agent.toolsMode || "—",
      tools: String((agent.tools ?? []).length),
      persona: (agent.persona ?? "").slice(0, 300),
    };
  });

  /** Price per million input tokens, formatted, when known. */
  readonly priceText = computed(() => {
    const price = this.average()?.price;
    return price ? formatMoneyAmount(price.inputPerMillion, price.currency) : "";
  });

  readonly routing = computed(() => {
    const current = this.block();
    if (!current) {
      return {
        block: "",
        cheap: "",
        fallback: "",
        agent: "",
        global: "",
        inEffect: "global" as const,
        price: "",
      };
    }
    const agentEntry = current.agentId
      ? this.agents().find((entry) => entry.id === current.agentId)
      : undefined;
    const agent = current.agentId
      ? (agentEntry?.name ?? current.agentId)
      : "";
    const app = this.appDefault();
    const global = app ? `${app.provider}/${app.model}` : "";
    const block = current.model
      ? current.provider
        ? `${current.provider}/${current.model}`
        : current.model
      : "";
    let inEffect: "block" | "agent" | "global" = "global";
    if (current.model) inEffect = "block";
    else if (current.kind === "agent" && agentEntry?.model) inEffect = "agent";
    return {
      block,
      cheap: this.cheapValue(),
      fallback: this.fallbackValues().join(" → "),
      agent,
      global,
      inEffect,
      price: this.priceText(),
    };
  });

  readonly exec = computed(() => {
    const config = (this.block()?.config ?? {}) as Record<string, unknown>;
    const text = (value: unknown): string =>
      value === undefined || value === null ? "" : String(value);
    const limit = (value: unknown, fallback = ""): string => {
      if (value === undefined || value === null) return fallback;
      const parsed = parseLimit(value);
      return parsed === undefined ? text(value) : String(parsed);
    };
    return {
      maxOut: limit(config["maxOutputTokens"]),
      exit: text(config["exit"]),
      cap: limit(config["cap"]),
      retries: limit(config["retries"], "0"),
      retrySeconds: limit(config["retrySeconds"], "30"),
      timeout: limit(config["timeoutMinutes"]),
      atOnce: limit(config["atOnce"], "4"),
      onCap: config["onCap"] === "main" ? "main" : "stop",
      form: hasAnswerForm(this.block()) ? text(config["schema"]) : "",
    };
  });

  /** Text of the time limit, empty when none is set. */
  readonly timeoutMinutes = computed(() => this.exec().timeout);

  /** Gate settings of a human block: hours, what happens at the time and how many approvals. */
  readonly gate = computed(() => {
    const config = (this.block()?.config ?? {}) as Record<string, unknown>;
    const limit = (value: unknown): string => {
      if (value === undefined || value === null) return "";
      const parsed = parseLimit(value);
      return parsed === undefined ? String(value) : String(parsed);
    };
    return {
      deadline: limit(config["deadlineHours"]),
      onDeadline: config["onDeadline"] === "reject" ? "reject" : "remind",
      approvals: limit(config["approvals"]) || "1",
    };
  });

  /** Whether the gate asks for more than one approval, which shows the help under the field. */
  readonly gateApprovalsHelp = computed(
    () => (parseLimit(this.gate().approvals) ?? 1) >= 2
  );

  /** Options of the "when the time passes" select: remind or refuse. */
  readonly deadlineOptions: { value: string; text: string }[] = [
    { value: "remind", text: "harness.workflow.inspector.gate.remind" },
    { value: "reject", text: "harness.workflow.inspector.gate.reject" },
  ];

  /** Text and parameters of the sentence that says where a failure goes. */
  readonly failureText = computed(() => {
    const target = this.failureTarget();
    return target
      ? {
          key: "harness.workflow.inspector.exec.onFailure",
          params: { name: target },
        }
      : {
          key: "harness.workflow.inspector.exec.onFailureEnds",
          params: {},
        };
  });

  /** Options of the agent select: the unselected placeholder plus one entry per agent profile. */
  readonly agentOptions = computed<{ value: string; text: string }[]>(() => [
    { value: "", text: "harness.workflow.inspector.pickAgent" },
    ...this.agents().map((agent) => ({ value: agent.id, text: agent.name })),
  ]);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
    void this.loadModels();
  }

  private async loadModels(): Promise<void> {
    if (!this.providersApi) {
      this.modelsFailed.set(true);
      return;
    }
    try {
      const [providers, appDefault] = await Promise.all([
        this.providersApi.aiProviders(),
        this.providersApi.providerDefault().catch(() => null),
      ]);
      if (this.destroyed) return;
      this.providers.set(Array.isArray(providers) ? providers : []);
      this.appDefault.set(
        appDefault?.provider && appDefault?.model
          ? { provider: appDefault.provider, model: appDefault.model }
          : undefined
      );
      this.modelsFailed.set(false);
    } catch {
      if (this.destroyed) return;
      this.modelsFailed.set(true);
    }
  }

  /**
   * @description Open the agents settings page from the agent facts.
   * @return {void}
   * @method
   */
  openAgents(): void {
    void this.router?.navigate(["/settings/agents"]);
  }

  /**
   * @description Build a uid-derived control id.
   * @param {string} key - stable suffix naming the control.
   * @return {string} the unique control id.
   */
  fieldId(key: string): string {
    return `${this.uid()}-${key}`;
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @return {string} the normalized string value.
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

  patch(patch: Partial<WorkflowBlock>): void {
    const current = this.block();
    if (!current) return;
    this.change.emit({ id: current.id, patch });
  }

  patchConfig(patch: Record<string, unknown>): void {
    const current = this.block();
    if (!current) return;
    const next: Record<string, unknown> = { ...(current.config ?? {}) };
    for (const [key, value] of Object.entries(patch)) {
      if (value === "" || value === null || value === undefined)
        delete next[key];
      else next[key] = value;
    }
    this.patch({ config: next });
  }

  /**
   * @description Write or clear `config.models.cheap` from the cheap select.
   * @summary Clears the older `cheapModel` field of the block when it is set.
   * @param {unknown} value - the select event detail or bare value.
   * @return {void}
   */
  setCheap(value: unknown): void {
    const current = this.block();
    if (!current) return;
    const raw = this.valueOf(value).trim();
    const config: Record<string, unknown> = { ...(current.config ?? {}) };
    const models: Record<string, unknown> = {
      ...((config["models"] as Record<string, unknown> | undefined) ?? {}),
    };
    if (raw) models["cheap"] = raw;
    else delete models["cheap"];
    if (Object.keys(models).length) config["models"] = models;
    else delete config["models"];
    this.patch({
      config,
      ...(current.cheapModel !== undefined ? { cheapModel: undefined } : {}),
    });
  }

  /**
   * @description Write the fallback models in the order chosen (at most three).
   * @summary Clears the older `fallbackModel` field of the block when it is set.
   * @param {unknown} values - the multi-select selection.
   * @return {void}
   */
  setFallbacks(values: unknown): void {
    const current = this.block();
    if (!current) return;
    const list = Array.isArray(values)
      ? values
          .map((entry) => String(entry).trim())
          .filter(Boolean)
          .slice(0, 3)
      : [];
    const config: Record<string, unknown> = { ...(current.config ?? {}) };
    const models: Record<string, unknown> = {
      ...((config["models"] as Record<string, unknown> | undefined) ?? {}),
    };
    if (list.length) models["fallbacks"] = list;
    else delete models["fallbacks"];
    if (Object.keys(models).length) config["models"] = models;
    else delete config["models"];
    this.patch({
      config,
      ...(current.fallbackModel !== undefined ? { fallbackModel: undefined } : {}),
    });
  }

  /**
   * @description Write the model chosen in the model select of an llm block.
   * @summary A provider/model pair is split at the first slash; the application default clears both fields.
   * @param {unknown} value - the select event detail or bare value.
   * @return {void}
   */
  setModel(value: unknown): void {
    const raw = this.valueOf(value).trim();
    if (!raw) {
      this.patch({ provider: undefined, model: undefined });
      return;
    }
    const slash = raw.indexOf("/");
    if (slash < 0) {
      this.patch({ model: raw, provider: undefined });
      return;
    }
    this.patch({
      provider: raw.slice(0, slash),
      model: raw.slice(slash + 1),
    });
  }

  /**
   * @description Write what happens when the block reaches its cap.
   * @param {unknown} value - `stop` or `main`.
   * @return {void}
   */
  setOnCap(value: unknown): void {
    const raw = this.valueOf(value);
    if (raw !== "stop" && raw !== "main") return;
    this.patchConfig({ onCap: raw });
  }

  /**
   * @description Write what a gate does when its time passes.
   * @param {unknown} value - `remind` or `reject`.
   * @return {void}
   */
  setOnDeadline(value: unknown): void {
    const raw = this.valueOf(value);
    if (raw !== "remind" && raw !== "reject") return;
    this.patchConfig({ onDeadline: raw });
  }

  /**
   * @description Write or take away `config.makesCards` from the checkbox change.
   * @param {unknown} event - the checkbox change detail (`{ value }`) or bare value.
   * @return {void}
   * @method
   */
  setMakesCards(event: unknown): void {
    const current = this.block();
    if (!current) return;
    const raw =
      event &&
      typeof event === "object" &&
      "value" in (event as Record<string, unknown>)
        ? (event as { value?: unknown }).value
        : event;
    const on = raw === true || raw === "true";
    const next: Record<string, unknown> = { ...(current.config ?? {}) };
    if (on) next['makesCards'] = true;
    else delete next['makesCards'];
    this.patch({ config: next });
  }

  /**
   * @description Write one numeric limit of the block, dropping an empty value.
   * @summary A readable number is stored as a number; other text is stored as
   * written so the validation can name the problem.
   * @param {"maxOutputTokens" | "cap" | "timeoutMinutes" | "retries" | "retrySeconds" | "atOnce" | "deadlineHours" | "approvals"} field - the config field to write.
   * @param {unknown} value - the number field event detail or bare value.
   * @return {void}
   */
  setLimit(
    field:
      | "maxOutputTokens"
      | "cap"
      | "timeoutMinutes"
      | "retries"
      | "retrySeconds"
      | "atOnce"
      | "deadlineHours"
      | "approvals",
    value: unknown
  ): void {
    const raw = this.valueOf(value).trim();
    if (!raw.length) {
      this.patchConfig({ [field]: "" });
      return;
    }
    const parsed = parseLimit(raw);
    this.patchConfig({ [field]: parsed !== undefined ? parsed : raw });
  }

  /**
   * @description Write the time limit of a command in minutes, dropping an empty or unreadable value.
   * @param {unknown} value - the number field event detail or bare value.
   * @return {void}
   */
  setTimeoutMinutes(value: unknown): void {
    this.setLimit("timeoutMinutes", value);
  }

  patchOptions(value: string): void {
    this.patch({
      options: value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    });
  }

  /**
   * @description Write the trigger of the first block, keeping every other field of the block.
   * @param {WorkflowTrigger} trigger - the new trigger of the block.
   * @return {void}
   */
  patchTrigger(trigger: WorkflowTrigger): void {
    this.patch({ trigger });
  }

  /**
   * @description Choose how the workflow starts and write the default fields of that kind.
   * @param {unknown} value - the select event detail or bare kind.
   * @return {void}
   */
  setTriggerKind(value: unknown): void {
    const kind = this.valueOf(value) as TriggerKind;
    if (!(TRIGGER_KINDS as readonly string[]).includes(kind)) return;
    this.patchTrigger(defaultTrigger(kind));
  }

  /**
   * @description Store the cron expression of the schedule trigger in the browser time zone.
   * @param {unknown} value - the cron expression emitted by the builder.
   * @return {void}
   */
  setCron(value: unknown): void {
    this.patchTrigger({
      kind: "schedule",
      timing: { kind: "cron", expression: this.valueOf(value), timeZone: browserTimeZone() },
    });
  }

  /**
   * @description Change the event of the card trigger.
   * @summary A column only matters when a card enters a column, so any other event drops it.
   * @param {unknown} value - `created`, `moved` or `approved`.
   * @return {void}
   */
  setTaskEvent(value: unknown): void {
    const raw = this.valueOf(value);
    if (raw !== "created" && raw !== "moved" && raw !== "approved") return;
    const event: "created" | "moved" | "approved" = raw;
    const next = { ...this.taskTrigger(), event };
    if (event !== "moved") delete next.columnId;
    this.emitTask(next);
  }

  /**
   * @description Change the column of the card trigger; an empty value drops it.
   * @param {unknown} value - the column id.
   * @return {void}
   */
  setTaskColumn(value: unknown): void {
    this.emitTask({ ...this.taskTrigger(), columnId: this.valueOf(value) });
  }

  /**
   * @description Change the source of the card trigger; an empty value is any source.
   * @param {unknown} value - the source id.
   * @return {void}
   */
  setTaskSource(value: unknown): void {
    this.emitTask({ ...this.taskTrigger(), source: this.valueOf(value) });
  }

  /**
   * @description Change the label of the card trigger; an empty value drops it.
   * @param {unknown} value - the label.
   * @return {void}
   */
  setTaskLabel(value: unknown): void {
    this.emitTask({ ...this.taskTrigger(), label: this.valueOf(value) });
  }

  /**
   * @description Change the source of the ticket trigger.
   * @param {unknown} value - the source id.
   * @return {void}
   */
  setTicketSource(value: unknown): void {
    const next = { ...this.ticketTrigger(), source: this.valueOf(value) };
    this.emitTicket(next);
  }

  /**
   * @description Change the event of the ticket trigger.
   * @summary The status only matters when a ticket changes its status, so any other event drops it.
   * @param {unknown} value - `new` or `moved`.
   * @return {void}
   */
  setTicketEvent(value: unknown): void {
    const raw = this.valueOf(value);
    if (raw !== "new" && raw !== "moved") return;
    const event: "new" | "moved" = raw;
    const next = { ...this.ticketTrigger(), event };
    if (event !== "moved") delete next.status;
    this.emitTicket(next);
  }

  /**
   * @description Change the status of the ticket trigger; an empty value is any status.
   * @param {unknown} value - the new status.
   * @return {void}
   */
  setTicketStatus(value: unknown): void {
    this.emitTicket({ ...this.ticketTrigger(), status: this.valueOf(value) });
  }

  /**
   * @description Change one field of the GitHub trigger.
   * @param {"event" | "action" | "repository" | "branch"} field - the field to change.
   * @param {unknown} value - the new field text.
   * @return {void}
   */
  setGithub(field: "event" | "action" | "repository" | "branch", value: unknown): void {
    this.emitGithub({ ...this.githubTrigger(), [field]: this.valueOf(value) });
  }

  /**
   * @description Save the two trigger limits when a field is left.
   * @summary Ignores unreadable numbers and a value that did not change.
   * @return {void}
   */
  saveLimits(): void {
    const view = this.trigger();
    if (!view) return;
    const atOnce = Math.trunc(Number(this.atOnceDraft()));
    const perHour = Math.trunc(Number(this.perHourDraft()));
    if (!Number.isFinite(atOnce) || !Number.isFinite(perHour)) return;
    if (atOnce === view.atOnce && perHour === view.perHour) return;
    this.limits.emit({ atOnce, perHour });
  }

  /**
   * @description Open the window of the events the trigger received and read its first page.
   * @return {void}
   */
  openEvents(): void {
    const workflowId = this.trigger()?.workflowId;
    if (!workflowId) return;
    this.eventsOpen.set(true);
    this.eventsPage = 1;
    this.eventsRows.set([]);
    this.eventsTotal.set(0);
    this.eventsMoreError.set(null);
    this.loadEvents(workflowId, 1);
  }

  /**
   * @description Read the next page of received events.
   * @return {void}
   */
  moreEvents(): void {
    const workflowId = this.trigger()?.workflowId;
    if (!workflowId || this.eventsLoading()) return;
    this.eventsMoreError.set(null);
    this.loadEvents(workflowId, this.eventsPage + 1);
  }

  /**
   * @description Read the first page of received events again after a failure.
   * @return {void}
   */
  retryEvents(): void {
    const workflowId = this.trigger()?.workflowId;
    if (!workflowId || this.eventsLoading()) return;
    this.eventsMoreError.set(null);
    this.eventsPage = 1;
    this.eventsRows.set([]);
    this.loadEvents(workflowId, 1);
  }

  /**
   * @description Close the events window and ask the page to open the run of an event.
   * @param {string} runId - the run started by the event.
   * @return {void}
   */
  openEventRun(runId: string): void {
    this.eventsOpen.set(false);
    this.openRun.emit(runId);
  }

  /**
   * @description Badge colour of an event outcome.
   * @param {string} outcome - `started`, `waiting`, `skipped` or `failed`.
   * @return {"success" | "primary" | "warning" | "error"} the badge colour.
   */
  outcomeColor(outcome: string): "success" | "primary" | "warning" | "error" {
    switch (outcome) {
      case "started":
        return "success";
      case "waiting":
        return "primary";
      case "skipped":
        return "warning";
      default:
        return "error";
    }
  }

  private taskTrigger(): Extract<WorkflowTrigger, { kind: "task" }> {
    const current = this.currentTrigger();
    return current.kind === "task" ? { ...current } : { kind: "task", event: "created" };
  }

  private emitTask(next: Extract<WorkflowTrigger, { kind: "task" }>): void {
    if (!next.columnId) delete next.columnId;
    if (!next.source) delete next.source;
    if (!next.label) delete next.label;
    this.patchTrigger(next);
  }

  private ticketTrigger(): Extract<WorkflowTrigger, { kind: "ticket" }> {
    const current = this.currentTrigger();
    return current.kind === "ticket" ? { ...current } : { kind: "ticket", source: "", event: "new" };
  }

  private emitTicket(next: Extract<WorkflowTrigger, { kind: "ticket" }>): void {
    if (!next.status) delete next.status;
    this.patchTrigger(next);
  }

  private githubTrigger(): Extract<WorkflowTrigger, { kind: "github" }> {
    const current = this.currentTrigger();
    return current.kind === "github" ? { ...current } : { kind: "github", event: "" };
  }

  private emitGithub(next: Extract<WorkflowTrigger, { kind: "github" }>): void {
    if (!next.action) delete next.action;
    if (!next.repository) delete next.repository;
    if (!next.branch) delete next.branch;
    this.patchTrigger(next);
  }

  private loadEvents(workflowId: string, page: number): void {
    this.eventsLoading.set(true);
    this.api
      .workflowTriggerEvents(workflowId, page, HARNESS_SETTINGS_ROWS_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (answer) => {
          this.eventsLoading.set(false);
          this.eventsPage = page;
          this.eventsRows.set(page === 1 ? answer.rows : [...this.eventsRows(), ...answer.rows]);
          this.eventsTotal.set(answer.total);
          this.eventsMoreError.set(null);
        },
        error: (error: unknown) => {
          this.eventsLoading.set(false);
          this.eventsMoreError.set(harnessErrorMessage(error));
        },
      });
  }
}
