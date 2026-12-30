/**
 * @module harness-core/ui/components/harness-modal-section/harness-modal-section.component
 * @description Content block of the shared harness modal. See the class JSDoc below.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  input,
  model,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IHarnessModalSectionTheme } from "./theme";
import { harnessModalSectionTheme } from "./theme";

/**
 * @description Content block of the shared harness modal (`ngx-decaf-harness-modal-section`).
 * @summary Wraps long lines (paths, identifiers) and scrolls only vertically, so its content never
 * widens the dialog. The caller limits its height, when needed, through {@link className}. Classes
 * come from {@link harnessModalSectionTheme}; the host palette follows {@link NgxMediaService}.
 * @class DcfHarnessModalSectionComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-modal-section className="max-h-60">...</ngx-decaf-harness-modal-section>
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-modal-section",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  templateUrl: "./harness-modal-section.component.html",
  styleUrl: "./harness-modal-section.component.scss",
})
export class DcfHarnessModalSectionComponent implements IDecafComponent {
  /** Theme slots of the section. */
  readonly theme: IHarnessModalSectionTheme = harnessModalSectionTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Extra classes for the content block. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-modal-section-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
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
