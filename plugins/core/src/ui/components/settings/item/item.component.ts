/**
 * @module harness-core/ui/components/settings/item
 * @description One field of a settings card.
 * @summary Label and helper on the left, the control on the right. A model declares it in
 * `@uielement` and it draws the decaf input of the field; a template may project a control instead.
 * The control gets no label and no helper of its own: the row draws both and names the control with them.
 * While the plugin of the page is off the row looks disabled (muted label, disabled control), unless it is `usableWhileOff`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  type ComponentRef,
  ElementRef,
  afterEveryRender,
  computed,
  effect,
  inject,
  input,
  model,
  untracked,
  viewChild,
} from "@angular/core";
import type { FormControl } from "@angular/forms";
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
import { parseSelectOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import { DcfHarnessSettingsStateService } from "../../../services/settings-state.service";
import type { IHarnessSettingsItemTheme } from "./theme";
import { harnessSettingsItemTheme } from "./theme";

type FieldDefinition = NonNullable<ReturnType<DcfRendererComponent["definition"]>>;

/** Gives every option a text; what is not a list (a model class, a name) stays as it is. */
const parseOptions = (source: unknown): unknown =>
  Array.isArray(source) ? parseSelectOptions(source) : source;

/** The element that takes the focus and the value in every library control. */
const CONTROL = '[role="combobox"], input:not([type="hidden"]), select, textarea';

/**
 * @description Settings row (`ngx-decaf-harness-settings-item`)
 * @class DcfHarnessSettingsItemComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-item",
  standalone: true,
  imports: [DcfRendererComponent, DcfTranslatePipe],
  templateUrl: "./item.component.html",
  styleUrl: "./item.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsItemComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly page = inject(DcfHarnessSettingsStateService, { optional: true });
  private readonly labelElement =
    viewChild.required<ElementRef<HTMLLabelElement>>("labelElement");
  private readonly controlElement =
    viewChild.required<ElementRef<HTMLElement>>("controlElement");

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsItemTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsItemTheme>(() =>
    mergeTheme<IHarnessSettingsItemTheme>(harnessSettingsItemTheme, this.theme())
  );

  /** Label text or translation key. */
  readonly label = input("");
  /** Helper text or translation key. */
  readonly helperText = input<string | undefined>();
  /** Shows label and helper as given, never as translation keys: for the name and text of a user's item. */
  readonly literal = input(false);
  /** Keeps the row as it is while the plugin of the page is off: the row of the switch of the plugin. */
  readonly usableWhileOff = input(false);
  /** Whether the label carries the required mark. */
  readonly required = input(false);
  /** Caller-provided classes joined to the row. */
  readonly className = input("");
  /** Unique component instance id; the label and helper ids derive from it. */
  readonly uid = input(`dcf-harness-settings-item-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  // Props of a field declared in a model, given by the renderer and handed to the input as they are.
  // A prop missing here never reaches the input: add it when a model needs it.
  /** Render session that owns the form. */
  readonly session = input<ReturnType<DcfRendererComponent["session"]>>();
  /** Control of the field. Declaring it is what tells the engine that this component is a field. */
  readonly formControl = input<FormControl | undefined>();
  readonly name = input<string>();
  readonly path = input<string>();
  readonly childOf = input<string>();
  readonly operation = input<string>();
  /** Kind of input: `checkbox` for a boolean, `select`, `number`, `text`, ... */
  readonly type = input<unknown>();
  readonly value = input<unknown>();
  readonly options = input<unknown>();
  readonly startEmpty = input<boolean>();
  readonly multiple = input<boolean>();
  readonly translatable = input<boolean>();
  readonly switcher = input<boolean>();
  readonly placeholder = input<string>();
  readonly autocomplete = input<string>();
  readonly readonly = input<boolean>();
  readonly disabled = input<boolean>();
  readonly min = input<unknown>();
  readonly max = input<unknown>();
  readonly step = input<number>();
  readonly minlength = input<number>();
  readonly maxlength = input<number>();
  readonly pattern = input<string>();
  readonly rows = input<number>();

  /**
   * Options of the input, through `parseSelectOptions`. A function stays one, called when the input
   * loads: its list may be filled later. Apart from `field`, so that another prop does not load again.
   */
  private readonly parsedOptions = computed<unknown>(() => {
    const source = this.options();
    if (typeof source !== "function") return parseOptions(source);
    return () => {
      const found: unknown = source();
      return found instanceof Promise ? found.then(parseOptions) : parseOptions(found);
    };
  });

  /** Decaf input of a declared field, without label and helper; none when the control is projected. */
  protected readonly field = computed<FieldDefinition | undefined>(() => {
    if (!this.name()) return undefined;
    const props = {
      formControl: this.formControl(),
      name: this.name(),
      path: this.path(),
      childOf: this.childOf(),
      operation: this.operation(),
      type: this.type(),
      value: this.value(),
      options: this.parsedOptions(),
      startEmpty: this.startEmpty(),
      multiple: this.multiple(),
      translatable: this.translatable(),
      switcher: this.switcher(),
      placeholder: this.placeholder(),
      autocomplete: this.autocomplete(),
      readonly: this.readonly(),
      disabled: this.disabled(),
      min: this.min(),
      max: this.max(),
      step: this.step(),
      minlength: this.minlength(),
      maxlength: this.maxlength(),
      pattern: this.pattern(),
      rows: this.rows(),
      required: this.required() || undefined,
    };
    return {
      tag:
        this.type() === "checkbox" && !this.options()
          ? "ngx-decaf-checkbox"
          : "ngx-decaf-crud-field",
      // An undefined prop would replace the default of the input.
      props: Object.fromEntries(
        Object.entries(props).filter(([, value]) => value !== undefined)
      ),
    } as unknown as FieldDefinition;
  });

  /** Whether the plugin of the page is off: its fields are shown and cannot be changed. */
  private readonly off = computed(() => this.page?.on() === false);
  /** Whether the row looks disabled. */
  protected readonly faded = computed(() => this.off() && !this.usableWhileOff());
  /** What the control was last told. */
  private offNow = false;

  protected readonly labelId = computed(() => `${this.uid()}-label`);
  protected readonly helperId = computed(() => `${this.uid()}-helper`);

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
    // After every render: the control is mounted later than the row, and the library writes its own
    // `aria-describedby` again when the error state changes.
    afterEveryRender({
      write: () => {
        this.nameControl();
        this.disableControl();
      },
    });
    // The state of the plugin changes no input of the row: this asks for the render that follows it.
    effect(() => {
      this.off();
      untracked(() => this.disableControl());
    });
  }

  /**
   * Turns the control of a declared field off and on with the plugin of the page. In place, by the input of the library control: a
   * new definition would draw it again and lose what was typed. The form control turns the native element off, which the input alone
   * does not in a form. A control with neither is left as it is.
   */
  private disableControl(): void {
    const off = this.off();
    if (off === this.offNow) return;
    const { componentRefs = [] } = (this.session() ?? {}) as { componentRefs?: readonly ComponentRef<unknown>[] };
    const inside = componentRefs.filter(
      ({ location, instance }) =>
        this.controlElement().nativeElement.contains(location.nativeElement as Node) && "disabled" in (instance as object)
    );
    if (!inside.length) return;
    this.offNow = off;
    for (const ref of inside) ref.setInput("disabled", off || !!this.disabled());
    const control = this.formControl();
    if (off) control?.disable({ emitEvent: false });
    else control?.enable({ emitEvent: false });
  }

  /** Ties the visible label and helper to the control. */
  private nameControl(): void {
    const control =
      this.controlElement().nativeElement.querySelector<HTMLElement>(CONTROL);
    if (!control) return;
    const label = this.labelElement().nativeElement;
    if (control.id && label.htmlFor !== control.id) label.htmlFor = control.id;
    if (control.getAttribute("aria-labelledby") !== label.id)
      control.setAttribute("aria-labelledby", label.id);
    if (!this.helperText()) return;
    const described = (control.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    if (!described.includes(this.helperId()))
      control.setAttribute(
        "aria-describedby",
        [...described, this.helperId()].join(" ")
      );
  }
}
