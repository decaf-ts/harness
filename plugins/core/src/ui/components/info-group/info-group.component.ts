/**
 * @module harness-core/ui/components/info-group/info-group.component
 * @description One group of the session info box.
 * @summary Title, then the rows the caller projects, or the failed, waiting or empty state. A group with nothing to say
 * is left out by its caller, so no title or line stays.
 */
import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output, untracked } from "@angular/core";
import { AngularEngineKeys, Dynamic, NgxMediaService } from "@decaf-ts/for-angular";
import { TranslatePipe } from "@ngx-translate/core";
import { harnessInfoGroupTheme } from "./theme";

/**
 * @description Session info group (`ngx-decaf-harness-info-group`)
 * @class DcfHarnessInfoGroupComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-info-group",
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: "./info-group.component.html",
  styleUrl: "./info-group.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessInfoGroupComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  protected readonly theme = harnessInfoGroupTheme;

  /** Translation key of the title. */
  readonly title = input.required<string>();
  /** The data is being read. */
  readonly loading = input(false);
  /** The read failed: the group says so, with "Try again". */
  readonly failed = input(false);
  /** Translation key of the text shown when there is nothing; none when the group has rows. */
  readonly empty = input<string | null>(null);
  /** The person asked to read again. */
  readonly retryEvent = output<void>();
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
  }
}
