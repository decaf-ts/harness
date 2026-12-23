/**
 * @module harness-providers/ui/components/models
 * @description Models section of the provider form.
 * @summary Drawn by the renderer for the `models` field of `CustomProvider`. The library has no
 * control that edits a list of records in place, so this one does: a row per record, its fields taken
 * from the metadata of `CustomProviderModel`, and the list kept in the form control it receives. It
 * asks the provider for its models with what the form holds, before anything is saved.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import type { FormControl, FormGroup, ValidationErrors } from "@angular/forms";
import { Model } from "@decaf-ts/decorator-validation";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsSectionComponent } from "@decaf-ts/harness-settings/ui";
import { TranslateService } from "@ngx-translate/core";
import {
  CustomProviderModel,
  type ProviderModelRecord,
} from "../../../shared/models/CustomProviderModel";
import { providerAddress } from "../../../shared/address";
import { refuseField } from "../../handlers/form.handler";
import { reasonOf, textOf } from "../../helpers/values";
import { PROVIDERS_TRANSPORT } from "../../transport/providers.transport";
import { DcfHarnessProvidersPickerComponent } from "../picker/picker.component";
import {
  harnessProvidersModelsTheme,
  type IHarnessProvidersModelsTheme,
} from "./theme";

type ModelField = keyof ProviderModelRecord;

/** Reader of `@uielement` metadata that the decorators add to `Model` at run time. */
interface UiMetadata {
  uiElementOf(
    model: unknown,
    field: string
  ): { props?: { label?: string; type?: string } } | undefined;
}

/** One row on screen: the text of each field, and a key that survives the edits. */
interface ModelRow extends Partial<Record<ModelField, string>> {
  readonly key: number;
  readonly id: string;
}

const FIELDS: readonly ModelField[] = ["id", "name", "contextWindow", "maxTokens"];
const NUMBERS: readonly ModelField[] = ["contextWindow", "maxTokens"];

let nextKey = 0;

function rowOf(record: ProviderModelRecord): ModelRow {
  return {
    key: nextKey++,
    id: record.id,
    name: record.name ?? "",
    contextWindow: textOf(record.contextWindow),
    maxTokens: textOf(record.maxTokens),
  };
}

function isBlank(row: ModelRow): boolean {
  return FIELDS.every((field) => !row[field]?.trim());
}

/** Records of the filled rows; a text that is not a number stays, for the validation to refuse. */
function recordsOf(rows: readonly ModelRow[]): ProviderModelRecord[] {
  return rows
    .filter((row) => !isBlank(row))
    .map((row) => ({
      id: row.id.trim(),
      ...(row.name?.trim() ? { name: row.name.trim() } : {}),
      ...(row.contextWindow?.trim() ? { contextWindow: Number(row.contextWindow) } : {}),
      ...(row.maxTokens?.trim() ? { maxTokens: Number(row.maxTokens) } : {}),
    }));
}

/** Translation key of what is wrong with a list, or `null`. */
function problemOf(records: readonly ProviderModelRecord[]): string | null {
  const ids = records.map((record) => record.id);
  if (!ids.length || ids.some((id) => !id || /\s/.test(id)))
    return "harness.ai.providers.invalidModels";
  if (new Set(ids).size !== ids.length) return "harness.ai.providers.duplicateModel";
  const tokens = records.flatMap((record) => [record.contextWindow, record.maxTokens]);
  if (tokens.some((value) => value !== undefined && !(Number.isInteger(value) && value > 0)))
    return "harness.ai.providers.invalidTokens";
  return null;
}

/**
 * @description Models section of the provider form (`ngx-decaf-harness-providers-models`)
 * @class DcfHarnessProvidersModelsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-models",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessProvidersPickerComponent,
    DcfHarnessSettingsSectionComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./models.component.html",
  styleUrl: "./models.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersModelsComponent {
  /** Theme slots of the section. */
  readonly theme: IHarnessProvidersModelsTheme = harnessProvidersModelsTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly transport = inject(PROVIDERS_TRANSPORT);
  private readonly translate = inject(TranslateService);

  /** Title of the section, as text or translation key. */
  readonly label = input("");
  /** Control that holds the records. */
  readonly formControl = input<FormControl | undefined>();
  /** Group of the whole form, read for the address, the protocol, the id and the key. */
  readonly parentForm = input<FormGroup | undefined>();
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-models-${generateRandomValue()}`);

  /** Fields of a row, as `CustomProviderModel` declares them. */
  protected readonly fields = FIELDS.map((name) => {
    const props = (Model as unknown as UiMetadata).uiElementOf(CustomProviderModel, name)?.props;
    return { name, label: props?.label ?? name, required: name === "id" };
  });
  protected readonly numbers = NUMBERS;
  protected readonly rows = signal<readonly ModelRow[]>([]);
  protected readonly records = computed(() => recordsOf(this.rows()));
  /** Ids in the list, for the dialog to check. */
  protected readonly current = computed(() => this.records().map((record) => record.id));
  protected readonly problem = computed(() => problemOf(this.records()));
  /** Whether the problem shows: after the first attempt to save. */
  protected readonly touched = signal(false);
  /** Whether the form has an address to ask. */
  protected readonly hasAddress = signal(false);
  protected readonly loading = signal(false);
  /** Why the last listing gave no models: a translation key and its text. */
  protected readonly notice = signal<{ key: string; reason?: string } | null>(null);
  /** Models of the last listing, while the dialog is open. */
  protected readonly listed = signal<readonly ProviderModelRecord[]>([]);
  protected readonly picking = signal(false);

  /** Last list this section put in the control. */
  private written = "";

  constructor() {
    effect((onCleanup) => {
      const control = this.formControl();
      if (!control) return;
      // The validator reads the rows: tracked, each edit would run this again and lose them.
      const stop = untracked(() => this.follow(control));
      onCleanup(stop);
    });
    effect((onCleanup) => {
      const form = this.parentForm();
      const update = (): void => this.hasAddress.set(!!this.valueOf("baseUrl"));
      update();
      const changes = form?.valueChanges.subscribe(update);
      onCleanup(() => changes?.unsubscribe());
    });
  }

  /** Adds an empty row and puts the focus in it. */
  protected add(): void {
    this.write([...this.rows(), rowOf({ id: "" })]);
    this.focus("li:last-child input");
  }

  /** Removes a row; the focus goes to the add button, which is always there. */
  protected remove(row: ModelRow): void {
    this.write(this.rows().filter((entry) => entry !== row));
    this.focus('[data-testid="provider-models-add"] button');
  }

  /** Writes one field of a row. */
  protected edit(row: ModelRow, field: ModelField, event: unknown): void {
    this.write(
      this.rows().map((entry) =>
        entry.key === row.key ? { ...entry, [field]: textOf(event) } : entry
      )
    );
  }

  /**
   * Asks the provider for its models, with the address, the protocol and the key of the form. The id
   * lets the server use the key it already has, only for the address it was saved with. An answer
   * that arrives after the form moved to another provider, or after the address, the protocol or the
   * key changed, is dropped.
   */
  protected async fetch(): Promise<void> {
    if (this.loading() || !this.hasAddress()) return;
    const { address, problem } = providerAddress(this.valueOf("baseUrl"));
    if (problem) {
      refuseField(
        this.parentForm()?.get("baseUrl"),
        this.translate.instant(`harness.ai.providers.address.${problem}`)
      );
      return;
    }
    this.loading.set(true);
    this.notice.set(null);
    const [id, apiKey] = [this.valueOf("id"), this.valueOf("apiKey")];
    const asked = this.asked();
    try {
      const result = await this.transport.models({
        baseUrl: address,
        protocol: this.valueOf("protocol"),
        ...(id ? { id } : {}),
        ...(apiKey ? { apiKey } : {}),
      });
      if (asked !== this.asked()) return;
      if (result.models.length) {
        this.listed.set(result.models);
        this.picking.set(true);
      } else {
        this.notice.set(
          result.supported
            ? { key: "harness.ai.providers.fetchFailed", reason: result.reason ?? "" }
            : { key: "harness.ai.providers.fetchUnsupported" }
        );
      }
    } catch (error) {
      if (asked !== this.asked()) return;
      this.notice.set({ key: "harness.ai.providers.fetchFailed", reason: reasonOf(error) });
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * Applies the dialog: the checked models are in the list, the listed ones left unchecked are not,
   * and what the listing does not name stays. A row already there keeps what the user wrote.
   */
  protected pick(checked: readonly string[]): void {
    const listed = new Set(this.listed().map((record) => record.id));
    const kept = this.rows().filter(
      (row) => !isBlank(row) && (!listed.has(row.id.trim()) || checked.includes(row.id.trim()))
    );
    const present = new Set(kept.map((row) => row.id.trim()));
    this.write([
      ...kept,
      ...this.listed()
        .filter(({ id }) => checked.includes(id) && !present.has(id))
        .map(rowOf),
    ]);
  }

  /** Shows the list of the control, validates it, and follows what others put in it. */
  private follow(control: FormControl): () => void {
    this.read(control);
    // The validators of the library compare the value to text, and this one is a list.
    control.setValidators((): ValidationErrors | null => {
      const problem = problemOf(recordsOf(this.rows()));
      return problem ? { models: problem } : null;
    });
    control.updateValueAndValidity();
    const events = control.events.subscribe(() => {
      this.touched.set(control.touched);
      // Another provider was put in the form.
      if (JSON.stringify(control.value ?? []) !== this.written) this.read(control);
    });
    return () => events.unsubscribe();
  }

  private read(control: FormControl): void {
    this.written = JSON.stringify(control.value ?? []);
    this.notice.set(null);
    this.rows.set(((control.value ?? []) as ProviderModelRecord[]).map(rowOf));
  }

  private write(rows: readonly ModelRow[]): void {
    this.rows.set(rows);
    const control = this.formControl();
    const records = recordsOf(rows);
    this.written = JSON.stringify(records);
    control?.setValue(records);
    control?.markAsDirty();
  }

  /** What a listing depends on, as the form holds it now. */
  private asked(): string {
    return JSON.stringify(["id", "baseUrl", "protocol", "apiKey"].map((field) => this.valueOf(field)));
  }

  private valueOf(field: string): string {
    return textOf(this.parentForm()?.get(field)?.value).trim();
  }

  private focus(selector: string): void {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }
}
