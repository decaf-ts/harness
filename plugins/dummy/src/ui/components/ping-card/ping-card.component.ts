/**
 * @module harness-dummy/ui/components/ping-card
 * @description The card a plugin adds to the settings page of another one.
 * @summary It gets no input from the page: the address and the token come from the application.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from "@angular/core";
import { Dynamic, generateRandomValue, mergeTheme } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import { DcfHarnessDummyPingComponent } from "../ping/ping.component";
import type { IDummyPingCardTheme } from "./theme";
import { dummyPingCardTheme } from "./theme";

/**
 * @description Ping card (`ngx-decaf-harness-dummy-ping-card`)
 * @class DcfHarnessDummyPingCardComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-ping-card",
  standalone: true,
  imports: [DcfHarnessDummyPingComponent, DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent],
  templateUrl: "./ping-card.component.html",
  styleUrl: "./ping-card.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyPingCardComponent implements IDecafComponent {
  /** Consumer theme override. */
  readonly theme = input<Partial<IDummyPingCardTheme>>();
  protected readonly resolvedTheme = computed(() => mergeTheme<IDummyPingCardTheme>(dummyPingCardTheme, this.theme()));
  /** Caller-provided classes, on the card. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-dummy-ping-card-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the card inside follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  protected readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true })?.();
}
