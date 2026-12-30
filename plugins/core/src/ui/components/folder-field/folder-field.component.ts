/**
 * @module harness-core/ui/components/folder-field
 * @description Field that holds the path of a folder of the server: typed, or chosen in the folder browser.
 * @summary An input like the others of the library: a value goes in and out, alone or through a `formControl`.
 * It does not know what the folder is for: the caller gives the texts and decides what the path means.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfFieldErrorComponent,
  DcfFormFieldDirective,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  mergeTheme,
} from "@decaf-ts/for-angular";
import { DcfHarnessFolderBrowserComponent } from "../folder-browser/folder-browser.component";
import { folderFieldTheme } from "./theme";
import type { IFolderFieldTheme } from "./theme";

/**
 * @description Folder field (`ngx-decaf-harness-folder-field`)
 * @summary Label, input, "Choose", helper, error and, below them, the folder browser that "Choose" opens and
 * closes. "Use this folder" fills the input and gives it the focus; Escape closes the browser alone and gives the
 * focus back to "Choose". `browse` off leaves a typed path only. `value`, `label`, `placeholder`, `helperText`,
 * `required`, `disabled`, `readonly`, `error` and `formControl` are the ones of every field of the library.
 * @class DcfHarnessFolderFieldComponent
 * @extends DcfFormFieldDirective
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-folder-field",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfFieldErrorComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    DcfHarnessFolderBrowserComponent,
  ],
  templateUrl: "./folder-field.component.html",
  styleUrl: "./folder-field.component.scss",
})
export class DcfHarnessFolderFieldComponent extends DcfFormFieldDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IFolderFieldTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IFolderFieldTheme>(() =>
    mergeTheme<IFolderFieldTheme>(folderFieldTheme, this.theme())
  );
  /** Test id of the input; the other parts add `-choose`, `-helper` and `-error`. */
  readonly testId = input("folder-field");
  /** Whether "Choose" is offered; off when there is no folder of the server to look at. */
  readonly browse = input(true);
  /** Folder the browser shows first; the value of the field when it is not given. */
  readonly startPath = input<string>();
  /** Error under the field, already translated; it also marks the input. */
  readonly errorText = input("");
  /** Whether the folder browser is open; the host may close it. */
  readonly browserOpen = model(false);

  /** Path shown in the input. */
  protected readonly text = computed(() => (this.value() ?? "").toString());
  /** Whether the input is marked as wrong. */
  protected readonly invalid = computed(() => !!this.errorText() || this.error());
  /** IDs that describe the input: the error while it shows, then the helper. */
  protected readonly describedBy = computed<string | undefined>(() => {
    const ids = [
      this.message() ? this.errorDomId() : "",
      this.helperText() ? this.helperDomId() : "",
    ].filter(Boolean);
    return ids.length ? ids.join(" ") : undefined;
  });

  constructor() {
    super();
    effect((onCleanup) => {
      const control = this.formControl();
      if (!control) return;
      untracked(() => this.value.set(control.value ?? ""));
      const changes = control.valueChanges.subscribe((value) => this.value.set(value ?? ""));
      onCleanup(() => changes.unsubscribe());
    });
  }

  /**
   * @description Text of the error under the field: the one of the caller, or the one of the form control
   * @return {string} the message, or `""`.
   * @method
   */
  protected message(): string {
    if (this.errorText()) return this.errorText();
    return this.error() ? (untracked(() => this.getErrors()) ?? "") : "";
  }

  /**
   * @description Take the path typed in the input
   * @param {unknown} value - raw value of the input `inputEvent`.
   * @return {void}
   * @method
   */
  handleInput(value: unknown): void {
    const path = (value ?? "").toString();
    this.store(path);
    this.inputEvent.emit({ value: path });
  }

  /**
   * @description Take the path committed in the input
   * @param {unknown} value - raw value of the input `changeEvent`.
   * @return {void}
   * @method
   */
  handleChange(value: unknown): void {
    const path = (value ?? "").toString();
    this.store(path);
    this.changeEvent.emit({ value: path });
  }

  /**
   * @description Open or close the folder browser
   * @return {void}
   * @method
   */
  toggleBrowser(): void {
    this.browserOpen.update((open) => !open);
  }

  /**
   * @description Fill the field with the folder of "Use this folder" and close the browser
   * @param {string} path - absolute path of the folder.
   * @return {void}
   * @method
   */
  handleUseFolder(path: string): void {
    if (!path) return;
    this.store(path);
    this.inputEvent.emit({ value: path });
    this.changeEvent.emit({ value: path });
    this.browserOpen.set(false);
    this.focusPart(`ngx-decaf-input[data-testid="${this.testId()}"] input`);
  }

  /**
   * @description Close the folder browser after Escape
   * @return {void}
   * @method
   */
  handleBrowserClose(): void {
    this.browserOpen.set(false);
    this.focusPart(`[data-testid="${this.testId()}-choose"] button`);
  }

  /** Keeps the path in the field and in its form control. */
  private store(path: string): void {
    this.formControl()?.markAsDirty();
    this.setValue(path);
  }

  /** Moves the focus to a part of the field. */
  private focusPart(selector: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
  }
}
