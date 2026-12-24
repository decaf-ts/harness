/**
 * @module harness-core/ui/components/settings/card
 * @description Card of one group of settings.
 * @summary Owns the card layout of the settings: the title of the group above the card and a content
 * area without inset, so the rows and their dividers reach both card edges. Select panels and
 * menus open past the card. The first card of the page of a plugin starts with the row that turns it on and off. It also draws the wait and the failure of its content. The rows are `ngx-decaf-harness-settings-item`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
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
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCheckboxComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsStateService } from "../../../services/settings-state.service";
import { DcfHarnessSettingsItemComponent } from "../item/item.component";
import type { IHarnessSettingsCardTheme } from "./theme";
import { harnessSettingsCardTheme } from "./theme";

/**
 * @description Settings card (`ngx-decaf-harness-settings-card`)
 * @class DcfHarnessSettingsCardComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-card",
  standalone: true,
  imports: [DcfAlertComponent, DcfButtonComponent, DcfCardComponent, DcfCheckboxComponent, DcfHarnessSettingsItemComponent, DcfSpinnerComponent, DcfTranslatePipe],
  templateUrl: "./card.component.html",
  styleUrl: "./card.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsCardComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsCardTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsCardTheme>(() =>
    mergeTheme<IHarnessSettingsCardTheme>(harnessSettingsCardTheme, this.theme())
  );
  /** The library card without its own inset. */
  protected readonly cardTheme = { bodyWrap: (): string => "", bodyContent: "" };

  /** Title of the group over the card, as text or translation key; none is drawn while it is empty. */
  readonly title = input<string | undefined>();
  /** Whether the content is still being read: a wait takes its place. */
  readonly loading = input(false);
  /** Why the content could not be read, as text or translation key: shown in its place with Retry. A save that failed is over the page. */
  readonly error = input("");
  /** What failed, as a translation key. */
  readonly errorTitle = input("settings.card.failed");
  /** Retry was pressed. */
  readonly retryEvent = output<void>();
  /** Caller-provided classes joined to the card. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-card-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** State of the plugin of the page; none outside the settings of a plugin. */
  protected readonly state = inject(DcfHarnessSettingsStateService, { optional: true });
  /** The row that turns the plugin on and off: in the first card of the page, of a plugin that can be turned off. */
  protected readonly row = computed(() =>
    this.state?.firstCard() === this.host.nativeElement ? this.state.switch() : null
  );
  /** Position of the switch: the one the user chose while the change is on its way, then what became of it. */
  protected readonly shown = linkedSignal<{ on: boolean; busy: boolean }, boolean>({
    source: () => ({ on: !!this.state?.on(), busy: !!this.state?.switch()?.busy }),
    computation: ({ on, busy }, previous) => (busy && previous ? previous.value : on),
  });

  protected readonly titleId = computed(() => `${this.uid()}-title`);

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Once it is in the page: the first card is told by its place there.
    afterNextRender(() => {
      const remove = this.state?.addCard(this.host.nativeElement);
      if (remove) destroyRef.onDestroy(remove);
    });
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
  }

  protected handleToggle(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    this.state?.switch()?.toggle(value === true || String(value) === "true");
  }
}
