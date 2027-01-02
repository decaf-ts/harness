/**
 * @module harness-prompt-studio/ui/components/evaluator-form
 * @description Add and edit form of a Prompt Studio evaluator.
 * @summary The form asks name, type and description and shows only the fields of the chosen
 * type; the picker offers the thirteen kinds, Code included. Choosing Code shows the shared code
 * editor (`ngx-decaf-harness-text-editor`) with the starting example of the evaluate function
 * (the body of `function evaluate({ output, variables, sent })`) and keeps the typed code on
 * leave, reload and a cancelled navigation. Every length bound keeps its own unit. The judge
 * provider and model come from the model picker of the configured providers (API providers
 * only). In edit mode it shows the config version "(vN)" and
 * "EXECUTED" or "NOT EXECUTED". Saving sends `baseVersion` and `baseUpdatedAt` (the version and
 * updatedAt the form opened with): a stale tab answers `409`, and the form reloads the head
 * version and updatedAt, keeps the typed values and asks for review instead of overwriting; a
 * create refused with `409` shows the six-evaluator limit message. Closing with unsaved input
 * asks whether to discard it, including a browser Back or a page unload (leave guard and
 * `beforeunload`). Only the explicit Discard button discards: closing the discard question
 * any other way keeps editing and cancels a pending navigation. A cancelled navigation
 * re-binds the fields to the draft (the library clears its field values on every navigation
 * start).
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationCancel, Router } from "@angular/router";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  DcfDialogComponent,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessTextEditorComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessChatModelSelectorComponent } from "@decaf-ts/harness-chat/ui";
import {
  DcfHarnessChatModelFavoritesService,
  modelsOf,
} from "@decaf-ts/harness-chat/ui/shell";
import type {
  AgentChatModel,
  AgentChatModelFavorite,
} from "@decaf-ts/harness-chat/shared";
import type { LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import type {
  PromptStudioCodeSandboxView,
  PromptStudioEvaluatorView,
} from "../../../shared/contracts";
import {
  PROMPT_STUDIO_CODE_EVALUATOR_EXAMPLE,
  PROMPT_STUDIO_EVALUATOR_KINDS,
  validateEvaluatorConfig,
  type PromptStudioEvaluatorKind,
  type PromptStudioEvaluatorConfig,
} from "../../../shared/evaluators";
import { promptStudioEvaluatorKindKey } from "../../helpers/evaluators";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PromptStudioRequestError } from "../../transport/client";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { registerPromptStudioLeaveHandler } from "../../services/leave.guard";
import {
  defaultEvaluatorDraft,
  draftNumber,
  externalConfigFromDraft,
  harnessPromptStudioEvaluatorFormTheme,
  judgeConfigFromDraft,
  type IEvaluatorConfigDraft,
  type IPromptStudioEvaluatorFormDraft,
  type IHarnessPromptStudioEvaluatorFormTheme,
} from "./theme";

interface ISelectOption {
  value: string;
  text: string;
}

const KIND_OPTIONS: readonly string[] = PROMPT_STUDIO_EVALUATOR_KINDS;

/** Text of an input or select event payload. */
function textOf(event: unknown): string {
  if (typeof event === "string") return event;
  if (event && typeof event === "object") {
    const source = event as { value?: unknown; detail?: unknown };
    const detail = source.detail;
    const value =
      source.value !== undefined
        ? source.value
        : detail && typeof detail === "object"
          ? (detail as { value?: unknown }).value
          : detail;
    if (value === null || value === undefined) return "";
    return String(value);
  }
  return "";
}

/** Boolean of a checkbox change event payload. */
function boolOf(event: unknown): boolean {
  if (typeof event === "boolean") return event;
  if (typeof event === "string") return event === "true";
  const text = textOf(event);
  if (text) return text === "true";
  if (event && typeof event === "object") {
    const detail = (event as { detail?: unknown }).detail;
    if (typeof detail === "boolean") return detail;
    const target = (event as { target?: { checked?: boolean } }).target;
    if (typeof target?.checked === "boolean") return target.checked;
  }
  return false;
}

function valueText(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

/** Config of the draft for the chosen kind, before validation. */
function buildConfig(kind: string, config: IEvaluatorConfigDraft): unknown {
  switch (kind) {
    case "text":
      return { ...config.text };
    case "length": {
      const out: Record<string, unknown> = {};
      if (config.length.minOp !== "none") {
        out["min"] = {
          op: config.length.minOp,
          value: draftNumber(config.length.minValue),
          unit: config.length.minUnit,
        };
      }
      if (config.length.maxOp !== "none") {
        out["max"] = {
          op: config.length.maxOp,
          value: draftNumber(config.length.maxValue),
          unit: config.length.maxUnit,
        };
      }
      if (config.length.exactOn) {
        out["exact"] = {
          value: draftNumber(config.length.exactValue),
          unit: config.length.exactUnit,
        };
      }
      return out;
    }
    case "number": {
      const out: Record<string, unknown> = {};
      if (config.number.value.trim().length) {
        out["value"] = draftNumber(config.number.value);
      }
      if (config.number.minOp !== "none") {
        out["min"] = {
          op: config.number.minOp,
          value: draftNumber(config.number.minValue),
        };
      }
      if (config.number.maxOp !== "none") {
        out["max"] = {
          op: config.number.maxOp,
          value: draftNumber(config.number.maxValue),
        };
      }
      return out;
    }
    case "regex":
      return { pattern: config.regex.pattern, negate: config.regex.negate };
    case "schema":
      return {
        requiredKeys: config.schema.requiredKeys
          .split(",")
          .map((key) => key.trim())
          .filter((key) => key.length > 0),
      };
    case "judge":
      return judgeConfigFromDraft(config.judge);
    case "boolean":
      return config.boolean.expected === ""
        ? {}
        : { expected: config.boolean.expected === "true" };
    case "json":
      return { rootType: config.json.rootType };
    case "format":
      return { format: config.format.format };
    case "time": {
      const out: Record<string, unknown> = {
        max: { op: config.time.maxOp, value: draftNumber(config.time.maxValue) },
        unit: config.time.unit,
      };
      if (config.time.minOp !== "none") {
        out["min"] = {
          op: config.time.minOp,
          value: draftNumber(config.time.minValue),
        };
      }
      return out;
    }
    case "cost":
      return {
        max: { op: config.cost.maxOp, value: draftNumber(config.cost.maxValue) },
        currency: config.cost.currency.trim().toUpperCase(),
      };
    case "external":
      return externalConfigFromDraft(config.external);
    case "code":
      return { code: config.code.code };
    default:
      return {};
  }
}

/** Draft filled from a stored evaluator view. */
function draftFromEvaluator(view: PromptStudioEvaluatorView): IPromptStudioEvaluatorFormDraft {
  const draft = defaultEvaluatorDraft();
  draft.name = view.name ?? "";
  draft.description = view.description ?? "";
  draft.kind = view.kind ?? "";
  const raw = (view.config ?? {}) as Record<string, unknown>;
  switch (view.kind) {
    case "text":
      draft.config.text = {
        negate: raw["negate"] === true,
        mode: (valueText(raw["mode"], "contains") || "contains") as IEvaluatorConfigDraft["text"]["mode"],
        caseSensitive: raw["caseSensitive"] === true,
        text: valueText(raw["text"]),
      };
      break;
    case "length": {
      const min = (raw["min"] ?? null) as Record<string, unknown> | null;
      const max = (raw["max"] ?? null) as Record<string, unknown> | null;
      const exact = (raw["exact"] ?? null) as Record<string, unknown> | null;
      const unitOf = (bound: Record<string, unknown> | null): IEvaluatorConfigDraft["length"]["minUnit"] =>
        (valueText(bound?.["unit"], "tokens") || "tokens") as IEvaluatorConfigDraft["length"]["minUnit"];
      draft.config.length = {
        minOp: min ? (valueText(min["op"], ">=") as ">" | ">=") : "none",
        minValue: min ? valueText(min["value"]) : "",
        minUnit: unitOf(min),
        maxOp: max ? (valueText(max["op"], "<=") as "<" | "<=") : "none",
        maxValue: max ? valueText(max["value"]) : "",
        maxUnit: unitOf(max),
        exactOn: !!exact,
        exactValue: exact ? valueText(exact["value"]) : "",
        exactUnit: unitOf(exact),
      };
      break;
    }
    case "number": {
      const min = (raw["min"] ?? null) as Record<string, unknown> | null;
      const max = (raw["max"] ?? null) as Record<string, unknown> | null;
      draft.config.number = {
        value: raw["value"] !== undefined ? valueText(raw["value"]) : "",
        minOp: min ? (valueText(min["op"], ">=") as ">" | ">=") : "none",
        minValue: min ? valueText(min["value"]) : "",
        maxOp: max ? (valueText(max["op"], "<=") as "<" | "<=") : "none",
        maxValue: max ? valueText(max["value"]) : "",
      };
      break;
    }
    case "regex":
      draft.config.regex = {
        pattern: valueText(raw["pattern"]),
        negate: raw["negate"] === true,
      };
      break;
    case "schema":
      draft.config.schema = {
        requiredKeys: Array.isArray(raw["requiredKeys"])
          ? (raw["requiredKeys"] as unknown[]).map((key) => String(key)).join(", ")
          : "",
      };
      break;
    case "judge": {
      const rubric = Array.isArray(raw["rubric"]) ? (raw["rubric"] as unknown[]) : [];
      draft.config.judge = {
        provider: valueText(raw["provider"]),
        model: valueText(raw["model"]),
        rubric: rubric.length
          ? rubric.map((entry) => {
              const item = (entry ?? {}) as Record<string, unknown>;
              return {
                criterion: valueText(item["criterion"]),
                weight: valueText(item["weight"], "1"),
              };
            })
          : [{ criterion: "", weight: "1" }],
        threshold: valueText(raw["threshold"], "4"),
      };
      break;
    }
    case "boolean":
      draft.config.boolean = {
        expected:
          raw["expected"] === true ? "true" : raw["expected"] === false ? "false" : "",
      };
      break;
    case "json":
      draft.config.json = {
        rootType: (valueText(raw["rootType"], "any") || "any") as IEvaluatorConfigDraft["json"]["rootType"],
      };
      break;
    case "format":
      draft.config.format = {
        format: (valueText(raw["format"], "yaml") || "yaml") as IEvaluatorConfigDraft["format"]["format"],
      };
      break;
    case "time": {
      const max = (raw["max"] ?? {}) as Record<string, unknown>;
      const min = (raw["min"] ?? null) as Record<string, unknown> | null;
      draft.config.time = {
        maxOp: (valueText(max["op"], "<=") || "<=") as "<" | "<=",
        maxValue: valueText(max["value"]),
        minOp: min ? (valueText(min["op"], ">=") as ">" | ">=") : "none",
        minValue: min ? valueText(min["value"]) : "",
        unit: (valueText(raw["unit"], "ms") || "ms") as IEvaluatorConfigDraft["time"]["unit"],
      };
      break;
    }
    case "cost": {
      const max = (raw["max"] ?? {}) as Record<string, unknown>;
      draft.config.cost = {
        maxOp: (valueText(max["op"], "<=") || "<=") as "<" | "<=",
        maxValue: valueText(max["value"]),
        currency: valueText(raw["currency"], "USD") || "USD",
      };
      break;
    }
    case "external":
      draft.config.external = {
        url: valueText(raw["url"]),
        timeoutSeconds: valueText(raw["timeoutSeconds"], "10") || "10",
      };
      break;
    case "code":
      draft.config.code = { code: valueText(raw["code"]) };
      break;
    default:
      break;
  }
  return draft;
}

/**
 * @description Evaluator form (`ngx-decaf-harness-evaluator-form`)
 * @class DcfHarnessEvaluatorFormComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-evaluator-form",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessChatModelSelectorComponent,
    DcfDialogComponent,
    DcfHarnessTextEditorComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./evaluator-form.component.html",
  styleUrl: "./evaluator-form.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessEvaluatorFormComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioEvaluatorFormTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioEvaluatorFormTheme>(
    () =>
      mergeTheme<IHarnessPromptStudioEvaluatorFormTheme>(
        harnessPromptStudioEvaluatorFormTheme,
        this.theme()
      )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-evaluator-form-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the form dialog is open. */
  readonly open = model(false);
  /** Prompt that owns the evaluator. */
  readonly promptId = input("");
  /** Evaluator edited; `null` creates one. */
  readonly evaluator = input<PromptStudioEvaluatorView | null>(null);
  /** Whether the controls are disabled. */
  readonly disabled = input(false);

  /** Emitted with the stored evaluator after a save. */
  readonly savedEvent = output<PromptStudioEvaluatorView>();
  /** Emitted with the evaluator id after a delete. */
  readonly deletedEvent = output<string>();
  /** Emitted when the form closed, saved, deleted or discarded. */
  readonly closedEvent = output<void>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly providersApi = inject(HARNESS_PROVIDERS_API, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  protected readonly favoritesService = inject(DcfHarnessChatModelFavoritesService);

  /** Generation of the field controls; bumping it recreates them so they rebind to the draft. */
  protected readonly fieldCycles = signal([0]);

  /** Dialog open state; the dialog writes it false on a user exit and `requestClose` reopens it. */
  protected readonly shown = signal(false);
  /** Draft of the form. */
  protected readonly draft = signal<IPromptStudioEvaluatorFormDraft>(defaultEvaluatorDraft());
  /** Last saved snapshot used to tell unsaved input. */
  private readonly snapshot = signal("");
  /** Config version the edit started from; the save sends it as `baseVersion`. */
  protected readonly baseVersion = signal<number | null>(null);
  /** Row updatedAt the edit started from; the save sends it as `baseUpdatedAt`. */
  protected readonly baseUpdatedAt = signal<number | null>(null);
  /** Whether the head version of the edited evaluator was executed. */
  protected readonly executed = signal(false);
  /** Providers whose models the judge picker offers (API providers only). */
  protected readonly descriptors = signal<LlmProviderDescriptor[]>([]);
  /** Refusal text of the last save or delete. */
  protected readonly formError = signal<string | null>(null);
  /** Stale-tab notice after a `409` answer. */
  protected readonly stale = signal<string | null>(null);
  /** Whether a save or delete is in flight. */
  protected readonly saving = signal(false);
  /** Sandbox isolation reported by the server (network cut and Bubblewrap). */
  protected readonly codeSandbox = signal<PromptStudioCodeSandboxView | null>(null);
  /** Whether the code kind is chosen while the sandbox cannot isolate the network. */
  protected readonly codeNetworkNotIsolated = computed<boolean>(
    () => this.draft().kind === "code" && this.codeSandbox()?.networkIsolated === false
  );
  /** Whether the discard confirmation is open. */
  protected readonly discardOpen = signal(false);
  /** Whether the delete confirmation is open. */
  protected readonly deleteOpen = signal(false);

  private wasOpen = false;
  /** Pending answer of a leave question started by the route guard. */
  private pendingLeave: ((allowed: boolean) => void) | null = null;

  /** Whether the form edits an existing evaluator. */
  protected readonly editing = computed<boolean>(() => !!this.evaluator());

  /** Models the judge picker offers: the models of the configured API providers. */
  protected readonly chatModels = computed<AgentChatModel[]>(() =>
    modelsOf(this.descriptors().filter((descriptor) => descriptor.ownTools !== true))
  );

  /** Favourites shared with the chat for the judge picker. */
  protected readonly favorites = computed<readonly AgentChatModelFavorite[]>(() =>
    this.favoritesService.favorites()
  );

  /** Model of the judge picker, resolved to its provider entry when present. */
  protected readonly selectedJudgeModel = computed<AgentChatModel | string | null>(() => {
    const provider = this.draft().config.judge.provider;
    const model = this.draft().config.judge.model;
    if (!model) return null;
    return (
      this.chatModels().find(
        (item) =>
          item.id === model && (item.providerId ?? item.provider) === provider
      ) ?? model
    );
  });

  /** Whether the draft differs from the snapshot taken when the form opened. */
  protected readonly dirty = computed<boolean>(
    () => JSON.stringify(this.draft()) !== this.snapshot()
  );

  /** Type options: the thirteen kinds with their translated names. */
  protected readonly kindOptions = computed<ISelectOption[]>(() =>
    KIND_OPTIONS.map((kind) => ({ value: kind, text: promptStudioEvaluatorKindKey(kind) }))
  );

  protected readonly modeOptions: ISelectOption[] = ["contains", "equals", "startsWith", "endsWith"].map(
    (value) => ({ value, text: `harness.promptStudio.evaluators.options.modes.${value}` })
  );
  protected readonly unitOptions: ISelectOption[] = ["tokens", "chars", "words"].map((value) => ({
    value,
    text: `harness.promptStudio.evaluators.options.units.${value}`,
  }));
  protected readonly timeUnitOptions: ISelectOption[] = ["ms", "s"].map((value) => ({
    value,
    text: `harness.promptStudio.evaluators.options.timeUnits.${value}`,
  }));
  protected readonly rootTypeOptions: ISelectOption[] = ["any", "object", "array"].map((value) => ({
    value,
    text: `harness.promptStudio.evaluators.options.rootTypes.${value}`,
  }));
  protected readonly formatOptions: ISelectOption[] = [
    "yaml",
    "xml",
    "email",
    "url",
    "uuid",
    "date",
  ].map((value) => ({
    value,
    text: `harness.promptStudio.evaluators.options.formats.${value}`,
  }));
  protected readonly expectedOptions: ISelectOption[] = [
    { value: "", text: "harness.promptStudio.evaluators.options.none" },
    { value: "true", text: "harness.promptStudio.evaluators.options.true" },
    { value: "false", text: "harness.promptStudio.evaluators.options.false" },
  ];
  protected readonly noneOpOptions: ISelectOption[] = [
    { value: "none", text: "harness.promptStudio.evaluators.options.none" },
    { value: ">", text: "harness.promptStudio.evaluators.options.ops.gt" },
    { value: ">=", text: "harness.promptStudio.evaluators.options.ops.gte" },
  ];
  protected readonly noneMaxOpOptions: ISelectOption[] = [
    { value: "none", text: "harness.promptStudio.evaluators.options.none" },
    { value: "<", text: "harness.promptStudio.evaluators.options.ops.lt" },
    { value: "<=", text: "harness.promptStudio.evaluators.options.ops.lte" },
  ];
  protected readonly minOpOptions: ISelectOption[] = [
    { value: ">", text: "harness.promptStudio.evaluators.options.ops.gt" },
    { value: ">=", text: "harness.promptStudio.evaluators.options.ops.gte" },
  ];
  protected readonly maxOpOptions: ISelectOption[] = [
    { value: "<", text: "harness.promptStudio.evaluators.options.ops.lt" },
    { value: "<=", text: "harness.promptStudio.evaluators.options.ops.lte" },
  ];

  protected readonly textOf = textOf;
  protected readonly boolOf = boolOf;

  constructor() {
    effect(() => {
      const open = this.open();
      if (open && !this.wasOpen) {
        untracked(() => {
          this.shown.set(true);
          this.load();
          void this.loadCodeSandbox();
        });
      } else if (!open && this.wasOpen) {
        untracked(() => this.shown.set(false));
      }
      untracked(() => {
        this.wasOpen = open;
      });
    });
    this.destroyRef.onDestroy(() => {
      this.unregisterLeave?.();
      window.removeEventListener("beforeunload", this.beforeUnload);
    });
    this.unregisterLeave = registerPromptStudioLeaveHandler(() => this.confirmLeave());
    window.addEventListener("beforeunload", this.beforeUnload);
    this.router?.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event instanceof NavigationCancel && this.open() && this.shown()) {
          this.rebindFields();
        }
      });
    void this.loadProviders();
    void this.loadCodeSandbox();
  }

  private unregisterLeave: (() => void) | null = null;

  /** Browser reload or close: asks when the open form holds unsaved input. */
  private readonly beforeUnload = (event: Event): void => {
    if (this.open() && this.dirty()) {
      event.preventDefault();
      (event as BeforeUnloadEvent).returnValue = "";
    }
  };

  /** Loads how the server confines a code check, to warn when the network is not isolated. */
  private async loadCodeSandbox(): Promise<void> {
    try {
      const view = await this.transport.codeSandbox();
      this.codeSandbox.set(view ?? null);
    } catch {
      this.codeSandbox.set(null);
    }
  }

  /** Loads the configured providers for the judge model picker. */
  private async loadProviders(): Promise<void> {
    if (!this.providersApi) {
      this.descriptors.set([]);
      return;
    }
    try {
      const descriptors = await this.providersApi.aiProviders();
      this.descriptors.set(Array.isArray(descriptors) ? descriptors : []);
    } catch {
      this.descriptors.set([]);
    }
  }

  /** Title of the dialog. */
  protected titleText(): string {
    return this.translate.instant(
      this.editing()
        ? "harness.promptStudio.evaluators.editTitle"
        : "harness.promptStudio.evaluators.addTitle"
    );
  }

  /** Version text of an edit: "Version (vN)". */
  protected versionText(): string {
    return this.translate.instant("harness.promptStudio.evaluators.version", {
      version: this.baseVersion() ?? this.evaluator()?.configVersion ?? 1,
    });
  }

  /** Fills the draft from the evaluator (edit) or the defaults (create). */
  private load(): void {
    const view = this.evaluator();
    const draft = view ? draftFromEvaluator(view) : defaultEvaluatorDraft();
    this.draft.set(draft);
    this.snapshot.set(JSON.stringify(draft));
    this.baseVersion.set(view ? view.configVersion : null);
    this.baseUpdatedAt.set(view ? view.updatedAt : null);
    this.executed.set(!!view?.executed);
    this.formError.set(null);
    this.stale.set(null);
    this.discardOpen.set(false);
    this.deleteOpen.set(false);
    this.settleLeave(false);
  }

  /** Chooses the judge provider and model from the model picker. */
  protected setJudgeModel(model: AgentChatModel | string): void {
    if (typeof model === "string") {
      this.setField("judge", "model", model);
      return;
    }
    const provider = model.providerId ?? model.provider ?? "";
    this.draft.update((current) => ({
      ...current,
      config: {
        ...current.config,
        judge: { ...current.config.judge, provider, model: model.id },
      },
    }));
  }

  /** Toggles a favourite model of the judge picker. */
  protected handleJudgeFavorite(entry: AgentChatModelFavorite): void {
    this.favoritesService.toggle(entry);
  }

  /** Updates the name, description or kind of the draft; choosing Code fills the starting example. */
  protected setBasics(patch: Partial<Pick<IPromptStudioEvaluatorFormDraft, "name" | "description" | "kind">>): void {
    this.draft.update((current) => {
      const next = { ...current, ...patch };
      if (
        patch.kind === "code" &&
        current.kind !== "code" &&
        !current.config.code.code.trim().length
      ) {
        next.config = {
          ...current.config,
          code: { code: PROMPT_STUDIO_CODE_EVALUATOR_EXAMPLE },
        };
      }
      return next;
    });
  }

  /** Updates one field of a kind's configuration draft. */
  protected setField<K extends keyof IEvaluatorConfigDraft>(
    section: K,
    key: Exclude<keyof IEvaluatorConfigDraft[K], "rubric">,
    value: unknown
  ): void {
    const draft = this.draft();
    const current = draft.config[section] as unknown as Record<string, unknown>;
    this.draft.set({
      ...draft,
      config: {
        ...draft.config,
        [section]: { ...current, [key]: value },
      } as IEvaluatorConfigDraft,
    });
  }

  /** Updates one criterion of the judge rubric. */
  protected setCriterion(index: number, key: "criterion" | "weight", value: string): void {
    this.draft.update((current) => {
      const rubric = current.config.judge.rubric.map((entry, position) =>
        position === index ? { ...entry, [key]: value } : entry
      );
      return {
        ...current,
        config: { ...current.config, judge: { ...current.config.judge, rubric } },
      };
    });
  }

  /** Adds an empty criterion row to the judge rubric. */
  protected addCriterion(): void {
    this.draft.update((current) => ({
      ...current,
      config: {
        ...current.config,
        judge: {
          ...current.config.judge,
          rubric: [...current.config.judge.rubric, { criterion: "", weight: "1" }],
        },
      },
    }));
  }

  /** Removes one criterion row of the judge rubric. */
  protected removeCriterion(index: number): void {
    this.draft.update((current) => {
      const rubric = current.config.judge.rubric.filter((_, position) => position !== index);
      return {
        ...current,
        config: { ...current.config, judge: { ...current.config.judge, rubric } },
      };
    });
  }

  /** Document id of the code editor: one per evaluator, recreated with the field cycle. */
  protected codeDocumentId(): string {
    return `${this.uid()}-code-${this.evaluator()?.id ?? "new"}-${this.fieldCycles()[0]}`;
  }

  /** Accessible label of the remove action of a rubric row. */
  protected removeCriterionLabel(index: number): string {
    return this.translate.instant("harness.promptStudio.evaluators.fields.removeCriterion", {
      index: index + 1,
    });
  }

  /** Saves the evaluator through the transport. */
  protected async handleSave(): Promise<void> {
    if (this.disabled() || this.saving()) return;
    this.formError.set(null);
    this.stale.set(null);
    const draft = this.draft();
    let config: PromptStudioEvaluatorConfig;
    try {
      config = validateEvaluatorConfig(draft.kind, buildConfig(draft.kind, draft.config));
    } catch (failure) {
      this.formError.set(
        promptStudioErrorMessage(
          failure,
          this.translate.instant("harness.promptStudio.evaluators.save")
        )
      );
      return;
    }
    this.saving.set(true);
    const view = this.evaluator();
    try {
      const stored = view
        ? await this.transport.patchEvaluator(view.id, {
            name: draft.name,
            description: draft.description,
            config: config as unknown as Record<string, unknown>,
            baseVersion: this.baseVersion() ?? view.configVersion,
            baseUpdatedAt: this.baseUpdatedAt() ?? view.updatedAt,
          })
        : await this.transport.createEvaluator(this.promptId(), {
            name: draft.name,
            kind: draft.kind as PromptStudioEvaluatorKind,
            description: draft.description,
            config: config as unknown as Record<string, unknown>,
          });
      this.savedEvent.emit(stored);
      this.close();
    } catch (failure) {
      if (
        failure instanceof PromptStudioRequestError &&
        failure.status === 409
      ) {
        if (view) await this.handleStale();
        else
          this.formError.set(
            this.translate.instant("harness.promptStudio.evaluators.limit")
          );
      } else {
        this.formError.set(
          promptStudioErrorMessage(
            failure,
            this.translate.instant("harness.promptStudio.evaluators.save")
          )
        );
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** After a `409`, reloads the head version and updatedAt as the new base and keeps the typed values. */
  private async handleStale(): Promise<void> {
    const view = this.evaluator();
    let latest: PromptStudioEvaluatorView | undefined;
    try {
      const rows = await this.transport.listEvaluators(view?.promptId || this.promptId());
      latest = rows.find((row) => row.id === view?.id);
    } catch {
      latest = undefined;
    }
    this.stale.set(this.translate.instant("harness.promptStudio.evaluators.stale"));
    if (latest) {
      this.baseVersion.set(latest.configVersion);
      this.baseUpdatedAt.set(latest.updatedAt);
      this.executed.set(!!latest.executed);
    }
  }

  /** Asks before deleting the edited evaluator. */
  protected askDelete(): void {
    if (this.disabled() || this.saving()) return;
    this.deleteOpen.set(true);
  }

  /** Deletes the edited evaluator after confirmation. */
  protected async confirmDelete(): Promise<void> {
    const view = this.evaluator();
    if (!view || this.saving()) return;
    this.deleteOpen.set(false);
    this.formError.set(null);
    this.saving.set(true);
    try {
      await this.transport.deleteEvaluator(view.id);
      this.deletedEvent.emit(view.id);
      this.close();
    } catch (failure) {
      this.formError.set(
        promptStudioErrorMessage(
          failure,
          this.translate.instant("harness.promptStudio.evaluators.delete")
        )
      );
    } finally {
      this.saving.set(false);
    }
  }

  /** Closes the delete confirmation and keeps editing. */
  protected cancelDelete(): void {
    this.deleteOpen.set(false);
  }

  /** User exit of the dialog: asks before losing unsaved input. */
  protected requestClose(): void {
    if (this.saving()) return;
    if (!this.dirty()) {
      this.close();
      return;
    }
    this.discardOpen.set(true);
  }

  /** Asks before a route leaves Prompt Studio: cancels navigation while the person keeps editing. */
  private confirmLeave(): boolean | Promise<boolean> {
    if (!this.open() || !this.dirty()) return true;
    if (this.saving()) return false;
    this.discardOpen.set(true);
    this.shown.set(true);
    return new Promise<boolean>((resolve) => {
      this.settleLeave(false);
      this.pendingLeave = resolve;
    });
  }

  /** Answers a pending leave question. */
  private settleLeave(allowed: boolean): void {
    const pending = this.pendingLeave;
    this.pendingLeave = null;
    pending?.(allowed);
  }

  /** Discards the unsaved input and closes. */
  protected confirmDiscard(): void {
    this.discardOpen.set(false);
    this.settleLeave(true);
    this.close();
  }

  /** Keeps editing after the discard question. */
  protected keepEditing(): void {
    this.discardOpen.set(false);
    this.shown.set(true);
    this.settleLeave(false);
    this.rebindFields();
  }

  /**
   * Recreates the field controls so their `value` bindings take the draft again.
   * @summary The library clears the value of every form field when a navigation starts; a
   * navigation that ends cancelled leaves the draft intact with empty controls on screen.
   */
  private rebindFields(): void {
    this.fieldCycles.update(([cycle]) => [cycle + 1]);
  }

  /** Closes the form and reports it. */
  private close(): void {
    this.discardOpen.set(false);
    this.deleteOpen.set(false);
    this.shown.set(false);
    this.open.set(false);
    this.closedEvent.emit();
  }
}
