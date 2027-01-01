/**
 * @module harness-core/ui/components/settings/form
 * @description Form of the settings pages drawn from a decorated model.
 * @summary The library form with another layout: the fields are the rows of a
 * `ngx-decaf-harness-settings-section`. Values, validation, buttons and submit stay those of
 * `DcfCrudFormComponent`; a blank or spaces-only text in a number control becomes no value
 * (`undefined`), so a required number fails and an optional one is never sent or saved as 0.
 * A blank written without a `change` event (a cleared field the browser does not change) is also
 * cleared when the field loses focus (`focusout`).
 * The settings page gives it to the renderer as the tag of the model.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterEveryRender,
  computed,
  inject,
  input,
  output,
} from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfCrudFormComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsSectionComponent } from "../section/section.component";
import {
  registerControlForm,
  type ControlUiFieldDescriptor,
} from "../../../control/control-registry";
import { isProtectedSettingKey } from "@decaf-ts/harness/shared";
import { harnessSettingsFormTheme } from "./theme";

let settingsFormSequence = 0;

type FieldDefinition = {
  readonly props?: Record<string, unknown>;
};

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

  /** Form group whose number controls are kept normalized. */
  private watched?: FormGroup;

  constructor() {
    super();
    afterEveryRender({ write: () => this.watchNumbers() });
    const id = `settings.form:${++settingsFormSequence}`;
    const dispose = registerControlForm({
      id,
      title: "Settings form",
      pluginId: "core",
      kind: "settings",
      fields: () => this.controlFields(),
      values: () => this.controlValues(),
      fill: (values) => this.controlFill(values),
      validate: () => this.controlValidate(),
      submit: async () => {
        this.normalizeNumbers();
        if (this.autosave()) {
          this.commit();
          return { committed: true };
        }
        const result = await this.submit();
        return { submitted: result !== false };
      },
    });
    inject(DestroyRef).onDestroy(dispose);
  }

  /** Drawn, non-protected fields keyed by name, with their normalized type. */
  private controlExposedFields(): Map<string, string> {
    const exposed = new Map<string, string>();
    for (const definition of this.drawnFields() ?? []) {
      const props = definition.props ?? {};
      const name = String(props["name"] ?? "");
      if (!name || isProtectedSettingKey(name)) continue;
      exposed.set(name, String(props["type"] ?? "text").toLowerCase());
    }
    return exposed;
  }

  /** Field descriptors of the drawn settings form for the control UI target. */
  private controlFields(): ControlUiFieldDescriptor[] {
    const group = this.resolvedFormGroup;
    const definitions = this.drawnFields() ?? [];
    const fields: ControlUiFieldDescriptor[] = [];
    for (const definition of definitions) {
      const props = definition.props ?? {};
      const name = String(props["name"] ?? "");
      if (!name || isProtectedSettingKey(name)) continue;
      const control = group instanceof FormGroup ? group.get(name) : undefined;
      const type = String(props["type"] ?? "text").toLowerCase();
      const secret = type === "password" || type === "hidden";
      const optionsRaw = props["options"];
      const options = Array.isArray(optionsRaw)
        ? optionsRaw.map((option) => {
            if (option && typeof option === "object") {
              const entry = option as Record<string, unknown>;
              return {
                value: String(entry["value"] ?? ""),
                label:
                  entry["label"] !== undefined
                    ? String(entry["label"])
                    : entry["text"] !== undefined
                      ? String(entry["text"])
                      : undefined,
              };
            }
            return { value: String(option), label: String(option) };
          })
        : undefined;
      fields.push({
        name,
        type,
        ...(props["label"] !== undefined ? { label: String(props["label"]) } : {}),
        ...(props["required"] === true ? { required: true } : {}),
        ...(control?.disabled ? { disabled: true } : {}),
        ...(control?.value !== undefined && !secret ? { value: control.value } : {}),
        ...(options ? { options } : {}),
        schema: {
          type: type === "number" ? "number" : type === "boolean" ? "boolean" : "string",
          ...(props["required"] === true ? { required: true } : {}),
        },
      });
    }
    return fields;
  }

  /** Raw current values of the exposed settings fields for the control UI target. */
  private controlValues(): Record<string, unknown> {
    const group = this.resolvedFormGroup;
    if (!(group instanceof FormGroup)) return {};
    const exposed = this.controlExposedFields();
    const raw = group.getRawValue() as Record<string, unknown>;
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (!exposed.has(key) || isProtectedSettingKey(key)) continue;
      const type = exposed.get(key);
      if (type === "password" || type === "hidden") continue;
      values[key] = value;
    }
    return values;
  }

  /** Write control UI values into exposed form controls, marking changed controls dirty. */
  private controlFill(values: Record<string, unknown>): {
    filled: string[];
    errors: Record<string, string>;
  } {
    const group = this.resolvedFormGroup;
    if (!(group instanceof FormGroup)) {
      return { filled: [], errors: { form: "form is not ready" } };
    }
    const exposed = this.controlExposedFields();
    const filled: string[] = [];
    const errors: Record<string, string> = {};
    for (const [key, value] of Object.entries(values)) {
      if (isProtectedSettingKey(key)) {
        errors[key] = "protected setting field";
        continue;
      }
      if (!exposed.has(key)) {
        errors[key] = "field was not found";
        continue;
      }
      const control = group.get(key);
      if (!control) {
        errors[key] = "field was not found";
        continue;
      }
      control.setValue(value);
      control.markAsDirty();
      control.updateValueAndValidity();
      filled.push(key);
    }
    return { filled, errors };
  }

  /** Invalid exposed controls of the settings form, keyed by field name, or `undefined` when valid. */
  private controlValidate(): Record<string, string> | undefined {
    const group = this.resolvedFormGroup;
    if (!(group instanceof FormGroup)) return undefined;
    const exposed = this.controlExposedFields();
    const errors: Record<string, string> = {};
    for (const [name, control] of Object.entries(group.controls)) {
      if (isProtectedSettingKey(name) || !exposed.has(name)) continue;
      if (control.invalid) {
        errors[name] = control.errors ? JSON.stringify(control.errors) : "invalid value";
      }
    }
    return Object.keys(errors).length > 0 ? errors : undefined;
  }

  /**
   * Clears the blank texts of the form's number controls once the form is mounted, and again
   * before a change is committed and before the form is submitted. A blank text becomes no
   * value (`undefined`), so a required field fails and nothing is saved as 0.
   */
  private watchNumbers(): void {
    const group = this.resolvedFormGroup;
    if (!(group instanceof FormGroup) || group === this.watched) return;
    this.watched = group;
    this.normalizeNumbers();
  }

  /**
   * Clears a blank text written into a number control: `""` and spaces count as no value.
   * The library parsers read a blank number as 0 otherwise. Runs when the form mounts, when a
   * field loses focus (also without a `change` event), before a change is committed and before submit.
   */
  protected normalizeNumbers(): void {
    const group = this.resolvedFormGroup;
    if (!(group instanceof FormGroup)) return;
    for (const path of this.numberPaths(this.decoratedChildren())) {
      const control = group.get(path);
      if (!(control instanceof FormControl) || control.disabled) continue;
      const value = control.value;
      if (typeof value === "string" && value.trim() === "")
        control.setValue(undefined);
    }
  }

  /** Control paths of the number fields among the given definitions. */
  private numberPaths(definitions: readonly FieldDefinition[]): Set<string> {
    const paths = new Set<string>();
    for (const definition of definitions) {
      const props = definition.props ?? {};
      const name = String(props["name"] ?? "");
      if (name && String(props["type"] ?? "").toLowerCase() === "number")
        paths.add(name);
    }
    return paths;
  }

  /** Reports that a value is ready to be saved. */
  protected commit(event?: Event): void {
    event?.preventDefault();
    this.normalizeNumbers();
    if (this.autosave()) this.commitEvent.emit();
  }

  /** Clears blank number controls before the library validates and collects the form. */
  override async submit(
    event?: SubmitEvent,
    eventName?: string,
    componentName?: string
  ): Promise<boolean | void> {
    this.normalizeNumbers();
    return super.submit(event, eventName, componentName);
  }

  /** Text and numbers are ready when the field is left or on Enter, not at each key; a switch, at once. */
  protected commitText(event: Event): void {
    if (event.type === "change" || event.target instanceof HTMLInputElement)
      this.commit();
  }
}
