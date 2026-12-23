/**
 * @module harness-core/ui/components/settings/form
 * @description Form of the settings pages drawn from a decorated model.
 * @summary The library form with another layout: the fields are the rows of a
 * `ngx-decaf-harness-settings-section`. Values, validation, buttons and submit stay those of
 * `DcfCrudFormComponent`. The settings page gives it to the renderer as the tag of the model.
 */
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { ReactiveFormsModule } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfCrudFormComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsSectionComponent } from "../section/section.component";
import { harnessSettingsFormTheme } from "./theme";

/**
 * @description Settings form (`ngx-decaf-harness-settings-form`)
 * @class DcfHarnessSettingsFormComponent
 * @extends DcfCrudFormComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-form",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsSectionComponent,
    DcfIconComponent,
    DcfTranslatePipe,
    ReactiveFormsModule,
  ],
  templateUrl: "./form.component.html",
  styleUrl: "./form.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsFormComponent extends DcfCrudFormComponent {
  /** Class slots of this layout; the inherited `theme` input is the one of the library form. */
  protected readonly formTheme = harnessSettingsFormTheme;

  /**
   * Whether each change is saved on its own, with no Update button. The settings page asks for it
   * through the render globals, and the form says when a value is ready with a `commitEvent`.
   */
  readonly autosave = input(false);

  /** Names of the fields to draw; all of them when absent. */
  readonly fields = input<readonly string[] | undefined>();
  /** Title over the rows, as text or translation key. */
  readonly heading = input<string | undefined>();
  /** Switch field that opens the form: while it is off only its row shows. */
  readonly gate = input<string | undefined>();

  /** Definitions of the fields to draw. */
  protected readonly drawnFields = computed(() => {
    const fields = this.fields();
    const definitions = this.decoratedChildren();
    return fields
      ? definitions?.filter(({ props }) => fields.includes(String(props?.["name"])))
      : definitions;
  });

  /** A value is ready to be saved; the renderer reports it by the name of this output. */
  readonly commitEvent = output<void>();

  /** Reports that a value is ready to be saved. */
  protected commit(event?: Event): void {
    event?.preventDefault();
    if (this.autosave()) this.commitEvent.emit();
  }

  /** Text and numbers are ready when the field is left or on Enter, not at each key; a switch, at once. */
  protected commitText(event: Event): void {
    if (event.type === "change" || event.target instanceof HTMLInputElement)
      this.commit();
  }
}
