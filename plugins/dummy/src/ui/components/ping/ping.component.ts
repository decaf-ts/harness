/**
 * @module harness-dummy/ui/components/ping
 * @description Panel with a button that calls the server side of the plugin.
 */
import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { DcfButtonComponent, Dynamic, mergeTheme } from "@decaf-ts/for-angular";
import { TranslatePipe } from "@ngx-translate/core";
import { ping } from "../../transport/ping.client";
import type { IDummyPingTheme } from "./theme";
import { dummyPingTheme } from "./theme";

/**
 * @description Ping panel (`ngx-decaf-harness-dummy-ping`)
 * @class DcfHarnessDummyPingComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-ping",
  standalone: true,
  imports: [DcfButtonComponent, TranslatePipe],
  templateUrl: "./ping.component.html",
  styleUrl: "./ping.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyPingComponent {
  /** Consumer theme override. */
  readonly theme = input<Partial<IDummyPingTheme>>();
  protected readonly resolvedTheme = computed(() => mergeTheme<IDummyPingTheme>(dummyPingTheme, this.theme()));
  /** Address of the server, given by the right panel. */
  readonly apiBaseUrl = input("");
  /** Bearer token, when configured. */
  readonly apiToken = input<string>();

  /** Last answer of the server. */
  protected readonly reply = signal("");
  protected readonly failed = signal(false);

  /** Asks the server and shows its answer. */
  protected async handlePing(): Promise<void> {
    try {
      this.reply.set(await ping(this.apiBaseUrl(), this.apiToken()));
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }
}
