/**
 * @module harness-core/ui/components/settings/item
 * @description One field of a settings card.
 * @summary Label and helper on the left, the control on the right. A model declares it in
 * `@uielement` and it draws the decaf input of the field; a template may project a control instead.
 * `kind` `folder` and `file` draw the shared folder field (tree and chooser, or chooser only for a
 * file), with `startPath` and `rootPath`; `kind` `folders` draws a list of folder fields with Add
 * folder and a remove button on each row (comma-separated text in the form control). The model
 * keeps `type: "text"` so the form validation expects a string.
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
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { TranslateService } from "@ngx-translate/core";
import { EMPTY } from "rxjs";
import type { FormControl } from "@angular/forms";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  DcfRendererComponent,
  DcfTooltipDirective,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { parseSelectOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import { DcfHarnessSettingsStateService } from "../../../services/settings-state.service";
import { DcfHarnessFolderFieldComponent } from "../../folder-field/folder-field.component";
import type { IHarnessSettingsItemTheme } from "./theme";
import { harnessSettingsItemTheme, harnessSettingsRowButtonClass } from "./theme";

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
  imports: [
    DcfButtonComponent,
    DcfHarnessFolderFieldComponent,
    DcfIconComponent,
    DcfRendererComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
  ],
  templateUrl: "./item.component.html",
  styleUrl: "./item.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsItemComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly page = inject(DcfHarnessSettingsStateService, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });
  /** The language of the interface; the option texts are translated again when it changes. */
  private readonly language = toSignal(this.translate?.onLangChange ?? EMPTY);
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
  /**
   * Kind of path control of the row: `folder` and `file` draw the shared folder field, `folders` a
   * list of folder fields. Kept apart from `type` (which stays `text`): the settings form uses
   * `type` to validate the control and knows no folder kind.
   */
  readonly kind = input<"folder" | "file" | "folders">();
  readonly value = input<unknown>();
  readonly options = input<unknown>();
  readonly startEmpty = input<boolean>();
  readonly multiple = input<boolean>();
  /** Whether option texts are translated with the language of the page; `false` keeps them as given. */
  readonly translatable = input<boolean>();
  readonly switcher = input<boolean>();
  readonly placeholder = input<string>();
  readonly autocomplete = input<string>();
  readonly readonly = input<boolean>();
  readonly disabled = input<boolean>();
  /** Name of a switch of the same model: while it is off this field is shown disabled, with its value. */
  readonly enabledBy = input<string>();
  readonly min = input<unknown>();
  readonly max = input<unknown>();
  readonly step = input<number>();
  readonly minlength = input<number>();
  readonly maxlength = input<number>();
  readonly pattern = input<string>();
  readonly rows = input<number>();
  /** Default text of the field: a button under the control restores it; absent, no button is drawn. */
  readonly restoreValue = input<string | undefined>();
  /** Folder the folder tree of a `folder` or `file` field shows first. */
  readonly startPath = input<string>();
  /** Folder the folder tree of a `folder` or `file` field starts at and cannot go above; a function gives it when the model renders. */
  readonly rootPath = input<string | (() => string)>();

  /**
   * Options of the input, through `parseSelectOptions`, with their texts in the current language. A
   * function stays one, called when the input loads: its list may be filled later. Apart from `field`,
   * so that another prop does not load again.
   */
  private readonly parsedOptions = computed<unknown>(() => {
    this.language();
    const source = this.options();
    if (typeof source !== "function") return this.translatedOptions(parseOptions(source));
    return () => {
      const found: unknown = source();
      return found instanceof Promise
        ? found.then(parseOptions).then((rows) => this.translatedOptions(rows))
        : this.translatedOptions(parseOptions(found));
    };
  });

  /**
   * Translates the text of each option with the language of the page. The library translates the list
   * once when it loads and would keep that language; the item follows a language change. With
   * `translatable` false the texts stay as given.
   */
  private translatedOptions(source: unknown): unknown {
    if (!Array.isArray(source) || this.translatable() === false || !this.translate) return source;
    return source.map((option) => {
      if (!option || typeof option !== "object") return option;
      const row = option as { text?: unknown };
      return typeof row.text === "string" ? { ...row, text: this.translate!.instant(row.text) } : option;
    });
  }

  /** Effective root folder of a folder or file field: called when given as a function. */
  private readonly resolvedRootPath = computed<string | undefined>(() => {
    const root = this.rootPath();
    const value = typeof root === "function" ? root() : root;
    return value?.trim() || undefined;
  });

  /** Decaf input of a declared field, without label and helper; none when the control is projected. */
  protected readonly field = computed<FieldDefinition | undefined>(() => {
    if (!this.name()) return undefined;
    if (this.kind() === "folders") return undefined;
    if (this.kind() === "folder" || this.kind() === "file") {
      const props = {
        formControl: this.formControl(),
        name: this.name(),
        placeholder: this.placeholder(),
        required: this.required() || undefined,
        disabled: this.disabled(),
        readonly: this.readonly(),
        kind: this.kind(),
        startPath: this.startPath(),
        rootPath: this.resolvedRootPath(),
        testId: "settings-folder-field",
      };
      return {
        tag: "ngx-decaf-harness-folder-field",
        // An undefined prop would replace the default of the input.
        props: Object.fromEntries(
          Object.entries(props).filter(([, value]) => value !== undefined)
        ),
      } as unknown as FieldDefinition;
    }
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
      // The row translates the option texts itself, following a language change: the library would
      // translate the list once and keep the language of that load.
      translatable: false,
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

  /** Whether the field is shown and cannot be changed: the plugin of the page is off, or the switch it depends on. */
  private readonly off = computed(() => this.page?.on() === false || this.held());
  /** Whether the switch named in `enabledBy` is off. */
  private readonly held = signal(false);
  /** Whether the row looks disabled. */
  protected readonly faded = computed(() => this.off() && !this.usableWhileOff());
  /** Whether the field is a list of folders (`kind` `folders`). */
  protected readonly isFolders = computed(() => this.kind() === "folders");
  /** Rows of a `folders` field: the folders of the comma-separated control value, an added row may be blank. */
  protected readonly roots = signal<string[]>([]);
  /** Text last written into the control by this row, so its own change does not drop an added blank row. */
  private writtenRoots: string | null = null;
  /** Class of the remove button of a row of `folders`. */
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  /** What the control was last told. */
  private offNow = false;
  /** Present value of the form control, as text, following its changes. */
  private readonly controlValue = signal("");
  /** Whether the control already holds the default text, after trimming both. */
  protected readonly atDefault = computed(() => {
    const restore = this.restoreValue();
    if (restore === undefined) return true;
    return this.controlValue().trim() === restore.trim();
  });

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
    // Follows the value of the form control so the restore button knows when it is at the default.
    effect((onCleanup) => {
      const control = this.formControl();
      if (!control) return;
      this.controlValue.set(this.asText(control.value));
      const subscription = control.valueChanges.subscribe((value) =>
        this.controlValue.set(this.asText(value))
      );
      onCleanup(() => subscription.unsubscribe());
    });
    // Rows of a `folders` field follow the control when the value changes outside this row.
    effect(() => {
      if (!this.isFolders()) return;
      const value = this.controlValue();
      if (this.writtenRoots !== null && value === this.writtenRoots) return;
      this.writtenRoots = null;
      this.roots.set(this.parseRoots(value));
    });
    // After every render: the control is mounted later than the row, and the library writes its own
    // `aria-describedby` again when the error state changes.
    afterEveryRender({
      write: () => {
        const gate = this.enabledBy();
        // Read after each render: a change of the switch renders the page, and its control may be mounted after this one.
        if (gate) this.held.set(this.formControl()?.parent?.get(gate)?.value !== true);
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
   * Turns the control of a declared field off and on with the plugin of the page, or with `enabledBy`. In place, by the input of the library control: a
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
    if (!inside.length && !this.isFolders()) return;
    this.offNow = off;
    for (const ref of inside) ref.setInput("disabled", off || !!this.disabled());
    const control = this.formControl();
    if (off) control?.disable({ emitEvent: false });
    else control?.enable({ emitEvent: false });
  }

  /** Value of a form control as text; absent and null read as the empty text. */
  private asText(value: unknown): string {
    return value === undefined || value === null ? "" : String(value);
  }

  /** Folders of a `folders` control value: a comma-separated text, or a list, trimmed and without blanks. */
  private parseRoots(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((entry) => String(entry ?? "").trim()).filter(Boolean);
    return this.asText(value).split(",").map((entry) => entry.trim()).filter(Boolean);
  }

  /** Text of the rows of a `folders` field: comma-separated, as the server reads it. */
  private serializeRoots(rows: readonly string[]): string {
    return rows.map((entry) => entry.trim()).filter(Boolean).join(", ");
  }

  /** Keeps the rows in the `folders` field and writes them to the control. */
  private writeRoots(rows: string[]): void {
    this.roots.set(rows);
    const text = this.serializeRoots(rows);
    this.writtenRoots = text;
    this.controlValue.set(text);
    const control = this.formControl();
    if (control && this.asText(control.value) !== text) {
      control.setValue(text);
      control.markAsDirty();
    }
  }

  /**
   * Tells the form that the value of a `folders` field is ready to be saved. The event leaves the
   * row itself, not its folder field: dispatching on the field would re-enter its own change
   * handler and loop.
   */
  private commitRoots(): void {
    this.controlElement().nativeElement.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /** Takes the text typed in a row of a `folders` field, without writing the control yet. */
  protected inputRoot(index: number, detail: { value?: unknown }): void {
    const path = detail?.value == null ? "" : String(detail.value);
    this.roots.update((rows) => rows.map((row, at) => (at === index ? path : row)));
  }

  /** Takes a committed or chosen folder of a row of a `folders` field and saves it. */
  protected changeRoot(index: number, detail: { value?: unknown }): void {
    if (this.faded() || this.disabled() === true) return;
    const path = detail?.value == null ? "" : String(detail.value);
    const next = [...this.roots()];
    next[index] = path;
    this.writeRoots(next);
    this.commitRoots();
  }

  /** Adds a blank row to a `folders` field and focuses its field. */
  protected addRoot(): void {
    if (this.faded() || this.disabled() === true) return;
    this.roots.update((rows) => [...rows, ""]);
    setTimeout(() => {
      const fields = this.controlElement().nativeElement.querySelectorAll<HTMLInputElement>(
        '[data-testid^="settings-folder-root-"] input'
      );
      fields[fields.length - 1]?.focus();
    }, 0);
  }

  /** Drops a row of a `folders` field and saves the list. */
  protected removeRoot(index: number): void {
    if (this.faded() || this.disabled() === true) return;
    this.writeRoots(this.roots().filter((_, at) => at !== index));
    this.commitRoots();
  }

  /**
   * Puts the default text back in the control and tells the form a value is ready: it sets the
   * control and dispatches `change` on the native field, which is how the settings form commits.
   */
  protected restore(): void {
    const value = this.restoreValue();
    const control = this.formControl();
    if (value === undefined || !control || this.faded()) return;
    control.setValue(value);
    const field =
      this.controlElement().nativeElement.querySelector<HTMLElement>(CONTROL);
    field?.dispatchEvent(new Event("change", { bubbles: true }));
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
