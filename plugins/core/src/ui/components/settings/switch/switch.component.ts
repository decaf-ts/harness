/**
 * @module harness-core/ui/components/settings/switch
 * @description The row that turns a plugin on and off.
 * @summary Owns the label, the text that says whether the plugin is on, and the switch. It changes nothing by
 * itself: the caller says which card holds the row and what a change does.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfCheckboxComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "../item/item.component";
import type { IHarnessSettingsSwitchTheme } from "./theme";
import { harnessSettingsSwitchTheme } from "./theme";

/**
 * @description Switch row of a plugin (`ngx-decaf-harness-settings-switch`)
 * @class DcfHarnessSettingsSwitchComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-switch",
  standalone: true,
  imports: [DcfCheckboxComponent, DcfHarnessSettingsItemComponent, DcfTranslatePipe],
  templateUrl: "./switch.component.html",
  styleUrl: "./switch.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsSwitchComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsSwitchTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsSwitchTheme>(() =>
    mergeTheme<IHarnessSettingsSwitchTheme>(harnessSettingsSwitchTheme, this.theme())
  );
  /** Whether the plugin is on. */
  readonly on = input(false);
  /** Whether a change is on its way: the switch is locked and keeps the position the user chose. */
  readonly busy = input(false);
  /** The user moved the switch, with the position chosen. */
  readonly toggleEvent = output<boolean>();
  /** Caller-provided classes joined to the row. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-switch-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Position of the switch: the one the user chose while the change is on its way, then what became of it. */
  protected readonly shown = linkedSignal<{ on: boolean; busy: boolean }, boolean>({
    source: () => ({ on: this.on(), busy: this.busy() }),
    computation: ({ on, busy }, previous) => (busy && previous ? previous.value : on),
  });

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
  }

  /** Gives the caller the position the library switch changed to. */
  protected handleToggle(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    this.toggleEvent.emit(value === true || String(value) === "true");
  }
}
