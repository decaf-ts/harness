/**
 * @module harness-core/ui/components/settings/failure
 * @description What could not be saved, over the whole settings page.
 * @summary The library alert with Retry. `DcfHarnessSettingsPageComponent` draws it once, as its first element: no section, layout or
 * plugin does. `HarnessSettingsHandler.notify` feeds it.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { DcfAlertComponent, DcfTranslatePipe, Dynamic, generateRandomValue, mergeTheme } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessSettingsStateService } from "../../../services/settings-state.service";
import type { IHarnessSettingsFailureTheme } from "./theme";
import { harnessSettingsFailureTheme } from "./theme";

/**
 * @description Failure over a settings page (`ngx-decaf-harness-settings-failure`)
 * @class DcfHarnessSettingsFailureComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-failure",
  standalone: true,
  imports: [DcfAlertComponent, DcfTranslatePipe],
  templateUrl: "./failure.component.html",
  styleUrl: "./failure.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsFailureComponent implements IDecafComponent {
  private readonly state = inject(DcfHarnessSettingsStateService, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsFailureTheme>>();
  protected readonly resolvedTheme = computed<IHarnessSettingsFailureTheme>(() =>
    mergeTheme<IHarnessSettingsFailureTheme>(harnessSettingsFailureTheme, this.theme())
  );
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-failure-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the alert follows the palette by itself. */
  readonly enableDarkMode = input(true);

  /** The newest failure. */
  protected readonly failure = computed(() => this.state?.failures().at(-1));
  protected readonly buttons = computed(() => {
    this.language();
    return [
      {
        text: this.translate.instant("settings.retry") as string,
        fill: "outline" as const,
        // Everything that failed, as one click is for all of it. `false` keeps the alert until it works.
        handler: (): boolean => {
          for (const { retry } of this.state?.failures() ?? []) retry();
          return false;
        },
      },
    ];
  });
}
