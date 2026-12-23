/**
 * @module harness-providers/ui/components/picker
 * @description Dialog that picks which models of a listing a provider offers.
 * @summary With an empty list every model starts checked; otherwise only the ones already in it.
 * The caller applies the choice.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsSectionComponent,
} from "@decaf-ts/harness-settings/ui";
import { DcfHarnessModalComponent } from "@harness/ui";
import type { ProviderModelRecord } from "../../../shared/models/CustomProviderModel";
import { textOf } from "../../helpers/values";
import {
  harnessProvidersPickerTheme,
  type IHarnessProvidersPickerTheme,
} from "./theme";

/**
 * @description Model picker of the provider form (`ngx-decaf-harness-providers-picker`)
 * @class DcfHarnessProvidersPickerComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-picker",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsSectionComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./picker.component.html",
  styleUrl: "./picker.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersPickerComponent {
  /** Theme slots of the dialog. */
  readonly theme: IHarnessProvidersPickerTheme = harnessProvidersPickerTheme;

  /** Whether the dialog is open. */
  readonly open = model(false);
  /** Models the provider listed. */
  readonly models = input<readonly ProviderModelRecord[]>([]);
  /** Ids already in the list of the provider. */
  readonly current = input<readonly string[]>([]);
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-picker-${generateRandomValue()}`);
  /** The ids checked when the user confirms. */
  readonly confirmEvent = output<readonly string[]>();

  protected readonly search = signal("");
  protected readonly checked = signal<ReadonlySet<string>>(new Set());
  /** Models that match the search. */
  protected readonly shown = computed(() => {
    const needle = this.search().trim().toLocaleLowerCase();
    return this.models().filter(({ id, name }) =>
      `${id}\n${name ?? ""}`.toLocaleLowerCase().includes(needle)
    );
  });
  /** Whether every model on screen is checked. */
  protected readonly allChecked = computed(
    () => this.shown().length > 0 && this.shown().every(({ id }) => this.checked().has(id))
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const current = new Set(this.current());
        this.search.set("");
        this.checked.set(
          new Set(
            this.models()
              .map(({ id }) => id)
              .filter((id) => !current.size || current.has(id))
          )
        );
      });
    });
  }

  protected find(event: unknown): void {
    this.search.set(textOf(event));
  }

  protected toggle(ids: readonly ProviderModelRecord[], event: unknown): void {
    const on = textOf(event) === "true";
    const checked = new Set(this.checked());
    for (const { id } of ids) {
      if (on) checked.add(id);
      else checked.delete(id);
    }
    this.checked.set(checked);
  }

  protected confirm(): void {
    this.confirmEvent.emit([...this.checked()]);
    this.open.set(false);
  }
}
