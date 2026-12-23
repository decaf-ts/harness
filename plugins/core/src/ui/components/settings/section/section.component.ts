/**
 * @module harness-core/ui/components/settings/section
 * @description Rows of one settings model.
 * @summary Draws one `ngx-decaf-harness-settings-item` per field definition. A field declared with
 * that component is drawn as it is; around any other one the section puts the row, which takes the
 * label and the helper, and the library control is drawn without them. A nested model
 * (`@uichild(Model.name, "ngx-decaf-harness-settings-section", { label })`) is a section with a
 * title inside the same form. A field with `fullWidth: true` in its `@uielement` props is drawn
 * without a row and keeps its label: its component takes the whole width and draws itself. A template
 * may project rows, which come after the fields.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import type { FormGroup } from "@angular/forms";
import {
  AngularEngineKeys,
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "../item/item.component";
import type { IHarnessSettingsSectionTheme } from "./theme";
import { harnessSettingsSectionTheme } from "./theme";

type RendererInputs = {
  definition: ReturnType<DcfRendererComponent["definition"]>;
  session: ReturnType<DcfRendererComponent["session"]>;
};
type FieldDefinition = NonNullable<RendererInputs["definition"]>;

/** Tag of a field that draws its own row; `fullWidth` marks any other one that does. */
const ITEM = "ngx-decaf-harness-settings-item";

/**
 * @description Settings section (`ngx-decaf-harness-settings-section`)
 * @class DcfHarnessSettingsSectionComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-section",
  standalone: true,
  imports: [
    DcfHarnessSettingsItemComponent,
    DcfRendererComponent,
    DcfTranslatePipe,
    NgTemplateOutlet,
  ],
  templateUrl: "./section.component.html",
  styleUrl: "./section.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsSectionComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsSectionTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsSectionTheme>(
    () =>
      mergeTheme<IHarnessSettingsSectionTheme>(
        harnessSettingsSectionTheme,
        this.theme()
      )
  );

  /** Field definitions of the model, given by the form or by the renderer. */
  readonly children = input<readonly FieldDefinition[]>([]);
  /** Render session that owns the form. */
  readonly session = input<RendererInputs["session"]>();
  /** Operation of the form. */
  readonly operation = input("");
  /** Form group of the whole form; the fields of a nested model reach their own by path. */
  readonly parentForm = input<FormGroup | undefined>();
  /** Property of the parent model that holds this section, when it is a nested model. */
  readonly childOf = input("");
  /** Title of the section, as text or translation key. */
  readonly label = input("");
  /** Switch field that opens the section: while it is off only its row shows. */
  readonly gate = input("");
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-section-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);
  /** Events of the fields. */
  readonly listenEvent = output<unknown>();

  protected readonly titleId = computed(() => `${this.uid()}-title`);
  /** Whether the gate switch is off. */
  protected readonly closed = signal(false);

  /** One row per field: its label and helper, and its definition without them unless it draws them. */
  protected readonly fields = computed(() =>
    this.children().map((definition, index) => {
      const { fullWidth, ...own } = (definition.props ?? {}) as Record<
        string,
        unknown
      >;
      const { label, helperText, ...props } = own;
      const group = !!definition.children?.length;
      const item = definition.tag === ITEM || fullWidth === true;
      return {
        key: String(props["name"] ?? index),
        group,
        item,
        label: String(label ?? ""),
        helperText: helperText ? String(helperText) : undefined,
        required: props["required"] === true,
        definition: (group || item
          ? fullWidth === undefined
            ? definition
            : { ...definition, props: own }
          : { ...definition, props }) as FieldDefinition,
      };
    })
  );

  constructor() {
    effect(() => {
      const isDark =
        this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    effect((onCleanup) => {
      const gate = this.gate();
      const form = this.parentForm();
      const path = [this.childOf(), gate].filter(Boolean);
      const update = () =>
        this.closed.set(!!gate && form?.get(path)?.value === false);
      update();
      const changes = gate ? form?.valueChanges.subscribe(update) : null;
      onCleanup(() => changes?.unsubscribe());
    });
  }
}
