/**
 * @module ui/harness/settings/harness-settings-card
 * @description Card of every settings page.
 * @summary Owns the card layout of the settings: the title inside the card inset and a content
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
  DcfCardTitleComponent,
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
  imports: [DcfCardComponent, DcfCardTitleComponent],
  templateUrl: "./harness-settings-card.component.html",
  styleUrl: "./harness-settings-card.component.scss",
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

  /** Title text or translation key; no title is drawn while it is empty. */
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
