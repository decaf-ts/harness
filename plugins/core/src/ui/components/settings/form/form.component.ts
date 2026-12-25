/**
 * @module harness-core/ui/components/settings/form
 * @description Form of the settings pages drawn from a decorated model.
 * @summary The library form with another layout: the fields are the rows of a
 * `ngx-decaf-harness-settings-section`. Values, validation, buttons and submit stay those of
 * `DcfCrudFormComponent`; a blank or spaces-only text in a number control becomes no value
 * (`undefined`), so a required number fails and an optional one is never sent or saved as 0.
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
import type { Subscription } from "rxjs";
import {
  DcfButtonComponent,
  DcfCrudFormComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsSectionComponent } from "../section/section.component";
import { harnessSettingsFormTheme } from "./theme";

type FieldDefinition = {
  readonly props?: Record<string, unknown>;
  readonly children?: readonly FieldDefinition[];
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
  /** Subscription to the value changes of {@link watched}. */
  private changes?: Subscription;

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => this.changes?.unsubscribe());
    afterEveryRender({ write: () => this.watchNumbers() });
  }

  /**
   * Watches the form's number controls once the form is mounted. A blank text of a number
   * control becomes no value as soon as it is written, so validation treats it as absent (a
   * required field fails) and submission never turns it into 0.
   */
  private watchNumbers(): void {
    const group = this.resolvedFormGroup;
    if (!(group instanceof FormGroup) || group === this.watched) return;
    this.changes?.unsubscribe();
    this.watched = group;
    this.changes = group.valueChanges.subscribe(() => this.normalizeNumbers());
    this.normalizeNumbers();
  }

  /**
   * Clears a blank text written into a number control: `""` and spaces count as no value.
   * The library parsers read a blank number as 0 otherwise.
   */
  private normalizeNumbers(): void {
    const group = this.resolvedFormGroup;
    if (!(group instanceof FormGroup)) return;
    for (const path of this.numberPaths(this.decoratedChildren())) {
      const control = group.get(path);
      if (!(control instanceof FormControl) || control.disabled) continue;
      const value = control.value;
      if (typeof value === "string" && value.trim() === "")
        control.setValue(undefined, { emitEvent: false });
    }
  }

  /** Control paths of the number fields among the given definitions. */
  private numberPaths(
    definitions: readonly FieldDefinition[],
    prefix = ""
  ): Set<string> {
    const paths = new Set<string>();
    for (const definition of definitions) {
      const props = definition.props ?? {};
      const name = String(props["name"] ?? "");
      if (!name) continue;
      const path = prefix ? `${prefix}.${name}` : name;
      if (String(props["type"] ?? "").toLowerCase() === "number")
        paths.add(path);
      for (const child of this.numberPaths(definition.children ?? [], path))
        paths.add(child);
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
