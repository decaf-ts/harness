/**
 * @module harness-providers/ui/components/models
 * @description Models of the provider on screen.
 * @summary The infinite list of the settings, whose rows have their own actions (make it the default, test,
 * edit, delete, switch), and which asks the provider for its models. The window that
 * adds or edits one is the model `CustomProviderModel` drawn by the renderer. Every change is a
 * patch of the service. The models of an installed program (`state.program`) are only fetched
 * and switched, and show their reasoning levels.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { FormGroup } from "@angular/forms";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfRendererComponent,
  DcfSearchbarComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  DcfVirtualForDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  escapeHtml,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { DcfHarnessSettingsEmptyComponent, DcfHarnessSettingsItemComponent, DcfHarnessSettingsRowsComponent, harnessSettingsRowTheme } from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent, HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { providerAddress } from "../../../shared/address";
import type { ProviderDefaultView, ProviderModelTestResult } from "../../../shared/contracts";
import {
  CustomProviderModel,
  mergeProviderModels,
  providerModelRecords,
  reasoningEffortsFromText,
  reasoningParametersFromText,
  type ProviderModelRecord,
} from "../../../shared/models/CustomProviderModel";
import { followTheme } from "../../helpers/theme";
import { reasonOf, textOf } from "../../helpers/values";
import {
  DRAFT_PROVIDER,
  refuseField,
} from "../../services/providers.service";
import { PROVIDERS_STATE } from "../../services/state";
import { PROVIDERS_TRANSPORT } from "../../transport/providers.transport";
import { harnessProvidersModelsTheme, harnessProvidersProgramModelsTheme, type IHarnessProvidersModelsTheme } from "./theme";

/** The fields of the window, by the form that draws them. */
const BASIC = ["id", "name", "contextWindow", "maxTokens", "inputPerMillion", "outputPerMillion", "currency"];
const ADVANCED = ["vision", "reasoningEfforts", "reasoningParameters"];

/** From this length on, the list has a search field. */
const SEARCH_FROM = 8;

/** Rows drawn at first and added on each scroll. */
const PAGE_SIZE = 12;

/** One model of the list and its place in the provider's models. */
type ModelRow = { readonly model: ProviderModelRecord; readonly index: number };

/** A context window as people read it: 1M, 500K. */
function sizeOf(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 100_000) / 10}M`;
  return tokens >= 1000 ? `${Math.round(tokens / 1000)}K` : String(tokens);
}

/**
 * @description Models of a provider (`ngx-decaf-harness-providers-models`)
 * @class DcfHarnessProvidersModelsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-models",
  standalone: true,
  imports: [
    NgTemplateOutlet,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfCheckboxComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsRowsComponent,
    HarnessInnerAriaDirective,
    DcfIconComponent,
    DcfRendererComponent,
    DcfSearchbarComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    DcfVirtualForDirective,
  ],
  templateUrl: "./models.component.html",
  styleUrl: "./models.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersModelsComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProvidersModelsTheme>>();
  protected readonly resolvedTheme = computed<IHarnessProvidersModelsTheme>(() =>
    mergeTheme<IHarnessProvidersModelsTheme>(
      // An installed program draws its models as settings rows, under its own row.
      this.state.program ? { ...harnessProvidersModelsTheme, ...harnessProvidersProgramModelsTheme } : harnessProvidersModelsTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-models-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);
  protected readonly state = inject(PROVIDERS_STATE);
  /** A row with its button at its size; the help keeps every line. */
  protected readonly rowTheme = { root: harnessSettingsRowTheme.root, control: harnessSettingsRowTheme.control };
  private readonly transport = inject(PROVIDERS_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly draftId = DRAFT_PROVIDER;
  protected readonly sizeOf = sizeOf;
  protected readonly pageSize = PAGE_SIZE;

  protected readonly models = computed(() => {
    const provider = this.state.current();
    return provider && (!this.state.program || provider.enabled) ? provider.models : [];
  });
  protected readonly search = signal("");
  protected readonly searchable = computed(() => this.models().length > SEARCH_FROM);
  /** The rows on screen, each with its place in the list. */
  protected readonly rows = computed<ModelRow[]>(() => {
    const text = this.searchable() ? this.search().trim().toLowerCase() : "";
    return this.models()
      .map((model, index) => ({ model, index }))
      .filter(({ model }) => `${model.id} ${model.name ?? ""}`.toLowerCase().includes(text));
  });
  /** Key of a row in the virtual list: its model id, so a filter keeps the view and height. */
  protected readonly rowKey = (row: ModelRow): string => row.model.id;
  private readonly list = viewChild(DcfHarnessSettingsRowsComponent);
  private readonly virtual = viewChild(DcfVirtualForDirective);
  /** The rows the infinite list has loaded: the first pages the settings rows draw. */
  protected readonly visibleRows = computed<ModelRow[]>(() => {
    const rows = this.rows();
    const count = this.list()?.count() ?? PAGE_SIZE;
    return count === Number.POSITIVE_INFINITY ? rows : rows.slice(0, count);
  });
  /** Scroll element of the page `ION-CONTENT` around the list, for the virtual list. */
  protected readonly pageScroller = signal<HTMLElement | null>(null);
  /** The provider and model new conversations start on. Not read for an installed program. */
  private readonly defaultModel = signal<ProviderDefaultView | undefined>(undefined);
  /** The last question about the default: an answer to an older one changes nothing. */
  private defaultTurn = 0;
  protected readonly loading = signal(false);
  /** Whether "Advanced settings" is open. */
  protected readonly advancedOpen = signal(false);
  /** The two forms of the window: basic fields, then advanced ones. */
  private readonly forms = viewChildren(DcfRendererComponent);
  /** What the last listing gave: a translation key and its values. */
  protected readonly notice = signal<{ key: string; reason?: string; count?: number } | null>(null);

  /** The window: the model being added or edited, with the reasoning fields as text. */
  protected readonly window = computed(() => {
    const editing = this.state.editingModel();
    if (!editing) return null;
    const record = untracked(this.models)[editing.index];
    const data = record && {
      ...record,
      reasoningEfforts: record.reasoningEfforts?.join(", "),
      reasoningParameters:
        record.reasoningParameters && JSON.stringify(record.reasoningParameters, null, 2),
    };
    return {
      index: editing.index,
      record,
      // One instance per form: the engine writes what it resolves on the model it draws.
      model: new CustomProviderModel(data as unknown as Partial<CustomProviderModel>),
      advanced: new CustomProviderModel(data as unknown as Partial<CustomProviderModel>),
    };
  });

  /** The basic form is a `create` one and the advanced an `update` one: see `CustomProviderModel`. */
  protected readonly basicGlobals = {
    operation: "create",
    locale: "harness.ai.providers",
    buttons: { clear: false },
    theme: { buttonsGrid: "hidden" },
  };
  protected readonly advancedGlobals = { ...this.basicGlobals, operation: "update" };

  /** Enter in either form saves both. */
  protected readonly formHandlers = {
    [ComponentEventNames.Submit]: async (): Promise<void> => this.saveModel(),
  };

  constructor() {
    followTheme(this.enableDarkMode);
    afterNextRender(() => this.resolvePageScroller());
    effect(() => {
      this.state.selectedId();
      untracked(() => {
        this.search.set("");
        this.notice.set(null);
        this.list()?.restart();
      });
    });
    // Read again after every save: the server clears the default when its model is deleted or turned off.
    if (!this.state.program) effect(() => {
      this.state.selectedId();
      if (!this.state.save().saving) void this.readDefault();
    });
  }

  protected testKey(model: ProviderModelRecord): string {
    return `${this.state.selectedId()} ${model.id}`;
  }

  /** What is known of the last test of a model: `null` while it runs, `undefined` when never run. */
  protected testOf(model: ProviderModelRecord): ProviderModelTestResult | null | undefined {
    return this.state.modelTests()[this.testKey(model)];
  }

  protected toggle(index: number, checked: unknown): void {
    const enabled = textOf(checked) === "true";
    if (enabled === (this.models()[index]?.enabled !== false)) return;
    this.write(this.models().map((model, at) => (at === index ? { ...model, enabled } : model)));
  }

  protected isDefaultModel(id: string): boolean {
    const stored = this.defaultModel();
    return stored?.provider === this.state.selectedId() && stored.model === id;
  }

  /** The server takes as default only a model that the chat offers. */
  protected canBeDefault(model: ProviderModelRecord): boolean {
    const provider = this.state.current();
    return !!provider?.enabled && provider.id !== DRAFT_PROVIDER && model.enabled !== false;
  }

  /** Makes a model the one new conversations start on. */
  protected async setDefault(model: string): Promise<void> {
    const provider = this.state.selectedId();
    if (this.isDefaultModel(model)) return;
    this.notice.set(null);
    try {
      // A model just turned on is on its way: the server has to know it.
      await this.state.settled();
      const stored = await this.transport.setDefault(provider, model);
      this.defaultTurn += 1;
      this.defaultModel.set(stored);
    } catch (error) {
      if (provider === this.state.selectedId())
        this.notice.set({ key: "harness.ai.providers.actionError", reason: reasonOf(error) });
    }
  }

  private async readDefault(): Promise<void> {
    const turn = ++this.defaultTurn;
    // Not answered: no model is shown as the default.
    const stored = await this.transport.getDefault().catch(() => undefined);
    if (turn === this.defaultTurn) this.defaultModel.set(stored);
  }

  /** Opens the window; the advanced fields start open when one has a value. */
  protected edit(index: number): void {
    const record = this.models()[index];
    this.advancedOpen.set(
      record?.vision !== undefined || !!record?.reasoningEfforts || !!record?.reasoningParameters
    );
    this.state.editingModel.set({ index });
  }

  /** Asks, then takes a model out of the list. The focus goes to the same button of the next row. */
  protected async deleteModel(index: number, button = "data-delete"): Promise<void> {
    const provider = this.state.selectedId();
    const id = this.models()[index]?.id;
    // The list may have moved on while the question was open.
    if (!id || !(await this.confirmDeletion(id)) || provider !== this.state.selectedId()) return;
    this.state.editingModel.set(null);
    this.write(this.models().filter((model) => model.id !== id));
    // Else the previous row, else the add button.
    const rows = this.rows();
    const next = rows.find((row) => row.index >= index) ?? rows.at(-1);
    this.focusRow(next ? `[${button}="${next.index}"] button` : '[data-testid="provider-models-add"] button', next?.model.id);
  }

  /** Deletes the model of the window. */
  protected async deleteEdited(): Promise<void> {
    const open = this.window();
    if (open?.record) await this.deleteModel(open.index, "data-edit");
  }

  /** The confirmation of the library: whether the user accepted to delete the model. */
  protected async confirmDeletion(model: string): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.ai.providers.deleteModelTitle"),
        message: this.translate.instant("harness.ai.providers.deleteModelMessage", { model: escapeHtml(model) }),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    return role === "confirm";
  }

  /**
   * Asks the provider for its models with what it holds, and adds the unknown ones, turned off.
   * The ones in the list are not touched. An answer for another provider, address, protocol or key
   * is dropped.
   */
  protected async fetch(): Promise<void> {
    if (!this.state.current() || this.loading()) return;
    if (this.state.program) return this.fetchFromProgram();
    // A draft being created is waited for: its id changes, and the answer is for the new one.
    if (this.state.selectedId() === DRAFT_PROVIDER) {
      this.loading.set(true);
      const stored = await this.state.created();
      this.loading.set(false);
      // The user went to another provider meanwhile: nothing is asked for that one.
      if (this.state.selectedId() !== (stored ?? DRAFT_PROVIDER)) return;
    }
    const provider = this.state.current();
    if (!provider) return;
    const { address } = providerAddress(provider.baseUrl);
    if (!address) return;
    // A key just typed is on its way: the listing uses the stored one.
    await this.state.settled();
    const asked = this.asked();
    this.loading.set(true);
    this.notice.set(null);
    try {
      const result = await this.transport.models({
        baseUrl: address,
        protocol: provider.protocol,
        ...(provider.id === DRAFT_PROVIDER ? {} : { id: provider.id }),
        ...(provider.apiKey ? { apiKey: provider.apiKey } : {}),
      });
      if (asked !== this.asked()) return;
      if (!result.models.length) {
        this.notice.set(
          result.supported
            ? { key: "harness.ai.providers.fetchFailed", reason: result.reason ?? "" }
            : { key: "harness.ai.providers.fetchUnsupported" }
        );
        return;
      }
      const { models, added } = mergeProviderModels(this.models(), result.models);
      if (added) {
        this.write(models);
        this.list()?.restart();
      }
      this.notice.set({ key: "harness.ai.providers.fetched", count: added });
    } catch (error) {
      if (asked === this.asked())
        this.notice.set({ key: "harness.ai.providers.fetchFailed", reason: reasonOf(error) });
    } finally {
      this.loading.set(false);
    }
  }

  /** The program announces its models and the server stores them. */
  private async fetchFromProgram(): Promise<void> {
    const id = this.state.selectedId();
    this.loading.set(true);
    this.notice.set(null);
    try {
      const key = await this.state.program!.fetchModels();
      if (id === this.state.selectedId()) this.notice.set({ key });
    } catch (error) {
      if (id === this.state.selectedId()) this.notice.set({ key: "harness.ai.providers.fetchFailed", reason: reasonOf(error) });
    } finally {
      this.loading.set(false);
    }
  }

  /** Checks what was typed in the window and saves the list with it. */
  protected saveModel(): void {
    const open = this.window();
    if (!open) return;
    const [basic, advanced] = this.forms().map(
      (renderer) =>
        (renderer as unknown as { ownedSession?: { formGroup?: FormGroup } }).ownedSession?.formGroup
    );
    if (!basic || !advanced) return;
    const groupOf = (field: string): FormGroup => (ADVANCED.includes(field) ? advanced : basic);
    const refuse = (field: string, message: string): void => {
      if (ADVANCED.includes(field)) this.advancedOpen.set(true);
      refuseField(groupOf(field).get(field), message);
    };
    const values: Record<string, unknown> = Object.fromEntries(
      [...BASIC, ...ADVANCED].map((field) => [field, groupOf(field).get(field)?.value])
    );
    // What the forms themselves refuse, such as an empty id.
    for (const field of [...BASIC, ...ADVANCED]) {
      const control = groupOf(field).get(field);
      if (control?.invalid && !control.errors?.["server"]) {
        control.markAsTouched();
        if (ADVANCED.includes(field)) this.advancedOpen.set(true);
        return;
      }
    }
    const id = textOf(values["id"]).trim();
    if (!id || /\s/.test(id))
      return refuse("id", this.translate.instant("harness.ai.providers.modelIdInvalid"));
    if (this.models().some((model, at) => model.id === id && at !== open.index))
      return refuse("id", this.translate.instant("harness.ai.providers.duplicateModel"));
    const numbers: Record<string, number> = {};
    for (const field of ["contextWindow", "maxTokens"]) {
      const typed = textOf(values[field]).trim();
      if (!typed) continue;
      numbers[field] = Number(typed);
      if (!Number.isInteger(numbers[field]) || numbers[field] <= 0)
        return refuse(field, this.translate.instant("harness.ai.providers.invalidTokens"));
    }
    const prices: Record<string, number> = {};
    for (const field of ["inputPerMillion", "outputPerMillion"]) {
      const typed = textOf(values[field]).trim();
      if (!typed) continue;
      prices[field] = Number(typed);
      if (!Number.isFinite(prices[field]) || prices[field] < 0)
        return refuse(field, this.translate.instant("harness.ai.providers.invalidPrice"));
    }
    if (Object.keys(prices).length === 1)
      return refuse(
        "inputPerMillion" in prices ? "outputPerMillion" : "inputPerMillion",
        this.translate.instant("harness.ai.providers.bothPrices")
      );
    const currency = textOf(values["currency"]).trim().toUpperCase();
    if (currency && !/^[A-Z]{3}$/.test(currency))
      return refuse("currency", this.translate.instant("harness.ai.providers.invalidCurrency"));
    let efforts: string[] | undefined;
    let parameters: Record<string, Record<string, unknown>> | undefined;
    let field = "reasoningEfforts";
    try {
      efforts = reasoningEffortsFromText(values[field]);
      field = "reasoningParameters";
      parameters = reasoningParametersFromText(values[field]);
    } catch (error) {
      return refuse(field, reasonOf(error));
    }
    const vision = textOf(values["vision"]) === "true";
    const [record] = providerModelRecords([
      {
        id,
        name: textOf(values["name"]).trim(),
        ...numbers,
        ...prices,
        ...(Object.keys(prices).length ? { currency: currency || "USD" } : {}),
        enabled: open.record?.enabled,
        // Never ticked and unknown before: it stays unknown.
        ...(vision || open.record?.vision !== undefined ? { vision } : {}),
        reasoningEfforts: efforts,
        reasoningParameters: parameters,
      },
    ]);
    this.state.editingModel.set(null);
    const added = open.index < 0;
    const addedIndex = this.models().length;
    this.write(
      added
        ? [...this.models(), record]
        : this.models().map((model, at) => (at === open.index ? record : model))
    );
    // A row just added is the last one, and takes the focus.
    if (added) {
      this.list()?.showAll();
      this.focusRow(`[data-edit="${addedIndex}"] button`, record.id);
    }
  }

  private write(models: ProviderModelRecord[]): void {
    this.state.patch({ models });
  }

  /** What a listing depends on. */
  private asked(): string {
    const provider = this.state.current();
    return JSON.stringify([provider?.id, provider?.baseUrl, provider?.protocol, provider?.apiKey]);
  }

  /**
   * Resolves the scroll element of the page `ION-CONTENT` around the list, for the virtual list.
   * The directive resolves its scroller itself, but the list draws projected content only after
   * its first page arrives, so its anchor may be detached when the directive first resolves.
   */
  private resolvePageScroller(): void {
    const content = this.host.nativeElement.closest<
      HTMLElement & { getScrollElement?: () => Promise<HTMLElement> | HTMLElement }
    >("ion-content");
    if (!content) return;
    const inner = (): HTMLElement => content.shadowRoot?.querySelector<HTMLElement>(".inner-scroll") ?? content;
    const get = content.getScrollElement;
    if (typeof get !== "function") {
      this.pageScroller.set(inner());
      return;
    }
    void Promise.resolve(get.call(content))
      .then((element) => this.pageScroller.set(element ?? inner()))
      .catch(() => this.pageScroller.set(inner()));
  }

  /**
   * Moves the focus to a row's control once the list has rendered; a row outside the drawn window
   * is scrolled into view first.
   * @param {string} selector - Selector of the control to focus.
   * @param {string} [key] - Key of the row that holds the control; absent for a control outside the list, such as the add button.
   */
  private focusRow(selector: string, key?: string): void {
    setTimeout(() => {
      const control = this.host.nativeElement.querySelector<HTMLElement>(selector);
      if (control || !key) return control?.focus();
      this.virtual()?.scrollTo(key);
      setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
    });
  }
}
