/**
 * @module harness-core/ui/components/settings/card
 * @description Card of one group of settings.
 * @summary Owns the card layout of the settings: the title of the group above the card and a content
 * area without inset, so the rows and their dividers reach both card edges. Select panels and
 * menus open past the card. The rows are `ngx-decaf-harness-settings-item`.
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
  AngularEngineKeys,
  DcfCardComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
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
  imports: [DcfCardComponent, DcfTranslatePipe],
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

  protected readonly titleId = computed(() => `${this.uid()}-title`);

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
  }
}
