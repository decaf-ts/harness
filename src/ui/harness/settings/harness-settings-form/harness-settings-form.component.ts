/**
 * @module ui/harness/settings/harness-settings-form
 * @description Form of the settings pages drawn from a decorated model.
 * @summary The library form with another layout: every field of the model is one
 * `ngx-decaf-harness-settings-item`. The row takes the label and the helper of the field, and the
 * library control is drawn without them. Values, validation, buttons and submit stay those of
 * `DcfCrudFormComponent`. The settings page gives it to the renderer as the tag of the model.
 */
import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { ReactiveFormsModule } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfCrudFormComponent,
  DcfIconComponent,
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "../harness-settings-item/harness-settings-item.component";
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
    DcfHarnessSettingsItemComponent,
    DcfIconComponent,
    DcfRendererComponent,
    DcfTranslatePipe,
    ReactiveFormsModule,
  ],
  templateUrl: "./harness-settings-form.component.html",
  styleUrl: "./harness-settings-form.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsFormComponent extends DcfCrudFormComponent {
  /** Class slots of this layout; the inherited `theme` input is the one of the library form. */
  protected readonly formTheme = harnessSettingsFormTheme;

  /** One row per field: its label and helper, and its definition without them. */
  protected readonly fields = computed(() =>
    this.decoratedChildren().map((definition, index) => {
      const { label, helperText, ...props } = (definition.props ??
        {}) as Record<string, unknown>;
      return {
        key: String(props["name"] ?? index),
        label: String(label ?? ""),
        helperText: helperText ? String(helperText) : undefined,
        required: props["required"] === true,
        definition: { ...definition, props } as typeof definition,
      };
    })
  );
}
