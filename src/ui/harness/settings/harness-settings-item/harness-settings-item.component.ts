/**
 * @module ui/harness/settings/harness-settings-item
 * @description One row of a settings card.
 * @summary Label and helper on the left, the projected control on the right. The control gets no
 * label and no helper of its own: the row draws both and names the control with them.
 */
import {
  ChangeDetectionStrategy,
  Component,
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
import {
  AngularEngineKeys,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IHarnessSettingsItemTheme } from "./theme";
import { harnessSettingsItemTheme } from "./theme";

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
  imports: [DcfTranslatePipe],
  templateUrl: "./harness-settings-item.component.html",
  styleUrl: "./harness-settings-item.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsItemComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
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
    afterEveryRender({ write: () => this.nameControl() });
  }

  /** Ties the visible label and helper to the projected control. */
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
