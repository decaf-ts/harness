/**
 * @module harness-dummy/ui/components/guest
 * @description The place of the settings page for the card of another plugin.
 * @summary It names no plugin: the card comes from the slot `settings.dummy.card` (`../../slots.ts`), is loaded when the page is
 * drawn and is created in the injector of its plugin. With none, nothing is drawn.
 */
import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, effect, input, model } from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent } from "@decaf-ts/harness-core/ui";
import { componentFailed, componentOf, requestComponent, retryComponent } from "@harness/ui";
import { guestCard } from "./guest.registry";
import type { IDummyGuestTheme } from "./theme";
import { dummyGuestTheme } from "./theme";

/**
 * @description Card of another plugin (`ngx-decaf-harness-dummy-guest`)
 * @class DcfHarnessDummyGuestComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-guest",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
  ],
  templateUrl: "./guest.component.html",
  styleUrl: "./guest.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyGuestComponent implements IDecafComponent {
  /** Consumer theme override. */
  readonly theme = input<Partial<IDummyGuestTheme>>();
  protected readonly resolvedTheme = computed(() => mergeTheme<IDummyGuestTheme>(dummyGuestTheme, this.theme()));
  /** Caller-provided classes, on the card of the loading and failed states. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-dummy-guest-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the card inside follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly card = guestCard;
  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;

  constructor() {
    effect(() => {
      const entry = this.card();
      if (entry) requestComponent(entry);
    });
  }
}
