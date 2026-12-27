/**
 * @module harness-dummy/ui/components/ping-card
 * @description The card a plugin adds to the settings page of another one.
 * @summary It gets no input from the page: the address and the token come from the application.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, model, signal } from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic, generateRandomValue, mergeTheme } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { ping } from "../../transport/ping.client";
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
  imports: [DcfButtonComponent, DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent, DcfTranslatePipe],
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

  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowsClass = harnessSettingsRowsClass;
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  /** Last answer of the server. */
  protected readonly reply = signal("");
  protected readonly failed = signal(false);

  /** Asks the server and shows its answer; the token is read on each call, as it may change. */
  protected async handlePing(): Promise<void> {
    try {
      this.reply.set(await ping(this.baseUrl, this.token?.()));
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }
}
